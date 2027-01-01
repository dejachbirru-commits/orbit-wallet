import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";
import { verifyChapaPayout, verifyChapaWebhook } from "./chapa-v2.ts";

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function digest(value: unknown) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(hash)).map(x => x.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
  const url = Deno.env.get("SUPABASE_URL") || "";
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !service || !(Deno.env.get("CHAPA_PRIVATE_KEY") || "").startsWith("CHAPA_LIVE_")) {
    return json(503, { error: "webhook_configuration_incomplete" });
  }
  const raw = new Uint8Array(await req.arrayBuffer());
  if (raw.length > 65536) return json(413, { error: "payload_too_large" });
  const valid = await verifyChapaWebhook(raw, req.headers.get("x-chapa-signature"));
  if (!valid) return json(401, { error: "invalid_chapa_signature" });

  let event: Record<string, unknown>;
  try {
    event = JSON.parse(new TextDecoder().decode(raw));
    if (!event || Array.isArray(event) || typeof event !== "object") throw new Error();
  } catch { return json(400, { error: "invalid_json" }); }

  if (event.webhook_type !== "payout") return json(200, { received: true, ignored: true });
  const merchantReference = String(event.merchant_reference || "");
  const providerReference = String(event.chapa_reference || "");
  if (!/^[A-Za-z0-9_-]{1,20}$/.test(merchantReference) || !/^CP_[A-Za-z0-9_-]{6,100}$/.test(providerReference)) {
    return json(400, { error: "missing_payout_references" });
  }

  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: order, error } = await admin.from("orbit_external_transfer_orders")
    .select("id,owner_id,provider_reference,merchant_reference,provider_code,payout_method")
    .eq("provider_code", "chapa").eq("merchant_reference", merchantReference).maybeSingle();
  if (error || !order) return json(404, { error: "matching_orbit_payout_not_found" });
  if (order.provider_reference && order.provider_reference !== providerReference) {
    return json(409, { error: "provider_reference_mismatch" });
  }

  // The webhook is a notification only; independently query Chapa before changing ledger state.
  let verified;
  try { verified = await verifyChapaPayout(providerReference); }
  catch { return json(503, { error: "provider_verification_unavailable" }); }
  if (verified.status === "UNKNOWN") return json(202, { received: true, status: "verification_pending" });

  const { data: result, error: finalizeError } = await admin.rpc("orbit_oupp_finalize_chapa_payout", {
    p_owner_id: order.owner_id,
    p_transfer_id: order.id,
    p_provider_reference: providerReference,
    p_provider_status: verified.status,
    p_evidence_digest: await digest(verified.raw),
  });
  if (finalizeError) return json(503, { error: "ledger_reconciliation_pending" });
  if (result?.status === "paid") {
    const proofDigest = await digest({
      provider: "chapa", transferId: order.id, providerReference,
      payoutMethod: order.payout_method, verifiedStatus: verified.status,
      settlementJournalId: result.journal_id || null,
    });
    const now = Date.now();
    const evidence = [
      { evidence_type: "provider_capability", ttl: 24 * 60 * 60_000 },
      { evidence_type: "callback_signature", ttl: 30 * 24 * 60 * 60_000 },
      { evidence_type: "status_polling", ttl: 30 * 24 * 60 * 60_000 },
      { evidence_type: "conformance", ttl: 30 * 24 * 60 * 60_000 },
      { evidence_type: "settlement_proof", ttl: 30 * 24 * 60 * 60_000 },
    ];
    for (const item of evidence) {
      const { error: evidenceError } = await admin.from("orbit_oaee_route_evidence").upsert({
        provider_code: "chapa", payout_method: order.payout_method,
        evidence_type: item.evidence_type, verified: true,
        source: "independently_verified_paid_payout",
        evidence_digest: proofDigest,
        observed_at: new Date().toISOString(),
        expires_at: new Date(now + item.ttl).toISOString(),
        metadata: { transfer_id: order.id, settlement_journal_id: result.journal_id || null },
      }, { onConflict: "provider_code,payout_method,evidence_type" });
      if (evidenceError) return json(503, { error: "settlement_verified_but_route_evidence_write_pending" });
    }
  }
  return json(200, { received: true, transfer_id: order.id, status: result.status });
});
