import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";
import { getChapaPayoutBanks, getChapaEtbBalance } from "./chapa-v2.ts";

const cors = {
  "Access-Control-Allow-Origin": "https://dejachbirru-commits.github.io",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: cors });

function chapaCredentialsReady() {
  const key = Deno.env.get("CHAPA_PRIVATE_KEY") || "";
  return key.startsWith("CHAPA_LIVE_") && Boolean(Deno.env.get("CHAPA_WEBHOOK_SECRET"));
}
function externalEvidenceReady(r: Record<string, unknown>) {
  return r.environment === "production" &&
    r.contract_status === "executed" &&
    r.regulatory_status === "approved" &&
    r.compliance_status === "approved" &&
    r.settlement_status === "verified" &&
    r.security_status === "passed";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" });

  const url = Deno.env.get("SUPABASE_URL") || "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !anon || !service) return reply(503, { error: "supervisor_configuration_incomplete" });

  const bearer = req.headers.get("Authorization") || "";
  if (!bearer.startsWith("Bearer ")) return reply(401, { error: "authenticated_session_required" });
  const auth = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: userError } = await auth.auth.getUser(bearer.slice(7));
  if (userError || !userData.user) return reply(401, { error: "invalid_session" });
  const ownerId = userData.user.id;
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: routes, error } = await admin.from("orbit_payout_provider_routes")
    .select("id,provider_code,environment,source_country,destination_country,source_currency,destination_currency,payout_method,route_status,contract_status,regulatory_status,compliance_status,settlement_status,security_status,min_amount_minor,max_amount_minor")
    .eq("environment", "production").limit(200);
  if (error) return reply(503, { error: "route_registry_unavailable" });

  const { data: run, error: runError } = await admin.from("orbit_oaee_supervisor_runs")
    .insert({ trigger_source: "authenticated_ui" }).select("id").single();
  if (runError || !run) return reply(503, { error: "supervisor_audit_store_unavailable" });

  const decisions: Record<string, unknown>[] = [];
  let chapaProbe: Record<string, unknown> = { state: "not_configured" };

  // Read-only capability discovery. Never reconcile provider float into the ledger here.
  if (chapaCredentialsReady()) {
    try {
      const [banks, balance] = await Promise.all([
        getChapaPayoutBanks("ET"),
        getChapaEtbBalance(),
      ]);
      const observedAt = new Date();
      const evidencePayload = {
        provider: "chapa", destination_count: banks.length,
        available_minor: balance.availableMinor, ledger_minor: balance.ledgerMinor,
        observed_at: observedAt.toISOString(),
      };
      const evidenceDigest = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(JSON.stringify(evidencePayload)),
      );
      const digestHex = Array.from(new Uint8Array(evidenceDigest)).map(x => x.toString(16).padStart(2, "0")).join("");
      const { data: recorded, error: recordError } = await admin.rpc("orbit_oupp_record_chapa_balance", {
        p_owner_id: ownerId,
        p_available_minor: balance.availableMinor,
        p_ledger_minor: balance.ledgerMinor,
        p_evidence_digest: digestHex,
      });
      if (recordError || !recorded?.ok) throw new Error("verified_chapa_balance_reconciliation_failed");
      const { data: readiness, error: readinessError } = await admin.rpc("orbit_oupp_chapa_readiness", {
        p_owner_id: ownerId,
      });
      if (readinessError) throw new Error("chapa_cash_backed_readiness_check_failed");
      const snapshotFresh = readiness?.snapshot_fresh === true;
      const cashBacked = readiness?.cash_backed_payout_ready === true;
      await admin.from("orbit_oaee_route_evidence").upsert({
        provider_code: "chapa", payout_method: "bank_account",
        evidence_type: "provider_api", verified: true, source: "read_only_live_chapa_probe",
        evidence_digest: digestHex, observed_at: observedAt.toISOString(),
        expires_at: new Date(observedAt.getTime() + 5 * 60_000).toISOString(),
        metadata: { destination_count: banks.length },
      }, { onConflict: "provider_code,payout_method,evidence_type" });
      await admin.from("orbit_oaee_route_evidence").upsert({
        provider_code: "chapa", payout_method: "bank_account",
        evidence_type: "destination_discovery", verified: banks.length > 0,
        source: "read_only_live_chapa_probe", evidence_digest: digestHex,
        observed_at: observedAt.toISOString(),
        expires_at: new Date(observedAt.getTime() + 30 * 60_000).toISOString(),
        metadata: { destination_count: banks.length },
      }, { onConflict: "provider_code,payout_method,evidence_type" });
      await admin.from("orbit_oaee_route_evidence").upsert({
        provider_code: "chapa", payout_method: "bank_account",
        evidence_type: "liquidity_snapshot", verified: snapshotFresh && cashBacked,
        source: "chapa_live_balance_api_and_ledger_reconciliation",
        evidence_digest: digestHex, observed_at: observedAt.toISOString(),
        expires_at: new Date(observedAt.getTime() + 2 * 60_000).toISOString(),
        metadata: {
          available_minor: balance.availableMinor,
          ledger_minor: balance.ledgerMinor,
          verified_float_minor: readiness?.available_verified_float_minor ?? 0,
        },
      }, { onConflict: "provider_code,payout_method,evidence_type" });
      chapaProbe = {
        state: "live_balance_and_destination_probe_complete",
        payout_destinations_discovered: banks.length,
        snapshot_fresh: snapshotFresh,
        cash_backed_payout_ready: cashBacked,
        verified_float_minor: readiness?.available_verified_float_minor ?? 0,
        capability_activation_still_requires_provider_evidence: true,
      };
    } catch (e) {
      chapaProbe = { state: "provider_probe_failed", reason: e instanceof Error ? e.message : "provider_error" };
    }
  }
  // Capability discovery is not proof of payout permission, cash-backed float, or settlement.
  for (const route of routes || []) {
    const r = route as Record<string, unknown>;
    const provider = String(r.provider_code);
    const reasons: string[] = [];
    const evidence = externalEvidenceReady(r);
    if (!evidence) reasons.push("provider_contract_regulatory_compliance_security_or_settlement_evidence_incomplete");

    let providerReady = false;
    if (provider === "chapa") {
      if (!chapaCredentialsReady()) {
        reasons.push("live_provider_credentials_missing");
      } else if (chapaProbe.state !== "live_balance_and_destination_probe_complete" ||
                 chapaProbe.cash_backed_payout_ready !== true) {
        reasons.push("fresh_cash_backed_provider_float_not_verified");
      }
      // Bank-list and balance endpoints do not prove that payout execution is enabled.
      // A separately verified provider_capability record is still mandatory.
      providerReady = chapaProbe.state === "live_balance_and_destination_probe_complete" &&
        chapaProbe.cash_backed_payout_ready === true;
    } else if (provider === "santimpay") {
      const merchant = Boolean(Deno.env.get("SANTIMPAY_MERCHANT_ID")?.trim());
      const key = Boolean(Deno.env.get("SANTIMPAY_PRIVATE_KEY_PEM")?.trim());
      const proxy = Boolean(Deno.env.get("SANTIMPAY_EGRESS_PROXY_URL")?.trim());
      if (!merchant || !key) reasons.push("santimpay_live_credentials_missing");
      if (!proxy) reasons.push("santimpay_registered_static_egress_not_configured");
      reasons.push("santimpay_live_payout_capability_and_cash_backed_float_not_verified");
    } else {
      reasons.push("provider_adapter_and_live_capability_probe_not_available");
    }

    const { data: proofRows } = await admin.from("orbit_oaee_route_evidence")
      .select("evidence_type,verified,expires_at")
      .eq("provider_code", provider).eq("payout_method", String(r.payout_method))
      .gt("expires_at", new Date().toISOString());
    const proofTypes = new Set((proofRows || []).filter(x => x.verified === true).map(x => x.evidence_type));
    const requiredProofs = ["provider_api", "destination_discovery", "liquidity_snapshot", "provider_capability", "callback_signature", "status_polling", "conformance", "settlement_proof"];
    const missingProofs = requiredProofs.filter(x => !proofTypes.has(x));
    if (missingProofs.length) reasons.push(...missingProofs.map(x => `verified_${x}_evidence_missing`));
    const mayEnable = evidence && providerReady && missingProofs.length === 0 && reasons.length === 0;
    let changed = false;
    let suspended = false;
    if (mayEnable && r.route_status !== "enabled") {
      const { data: updated, error: updateError } = await admin.from("orbit_payout_provider_routes")
        .update({ route_status: "enabled", updated_at: new Date().toISOString() })
        .eq("id", r.id).neq("route_status", "enabled").select("id").maybeSingle();
      changed = !updateError && Boolean(updated);
      if (updateError) reasons.push("route_enablement_write_failed");
    } else if (!mayEnable && r.route_status === "enabled") {
      const { data: updated, error: updateError } = await admin.from("orbit_payout_provider_routes")
        .update({ route_status: "disabled", updated_at: new Date().toISOString() })
        .eq("id", r.id).eq("route_status", "enabled").select("id").maybeSingle();
      suspended = !updateError && Boolean(updated);
      if (updateError) reasons.push("route_suspension_write_failed");
    }
    decisions.push({
      route_id: r.id, provider_code: provider, payout_method: r.payout_method,
      previous_state: r.route_status, state: changed ? "ENABLED" : suspended ? "SUSPENDED" : mayEnable ? "READY" : "WAIT_FOR_VERIFIED_EVIDENCE",
      automatically_enabled: changed, automatically_suspended: suspended, reasons,
    });
  }

  const enabledCount = decisions.filter(x => x.automatically_enabled === true).length;
  const disabledCount = decisions.filter(x => x.automatically_suspended === true).length;
  const { error: auditError } = await admin.from("orbit_oaee_supervisor_runs").update({
    completed_at: new Date().toISOString(),
    route_count: decisions.length,
    enabled_count: enabledCount,
    disabled_count: disabledCount,
    result: { decisions, chapa_probe: chapaProbe },
  }).eq("id", run.id);
  if (auditError) return reply(503, { error: "supervisor_audit_finalize_failed" });

  return reply(200, {
    engine: "ORBIT Adaptive Enablement Engine",
    version: "1.4.0",
    run_id: run.id,
    mode: "evidence_driven_self_supervision",
    checked_at: new Date().toISOString(),
    route_count: decisions.length,
    enabled_count: enabledCount,
    disabled_count: disabledCount,
    decisions,
    provider_probes: { chapa: chapaProbe },
    invariants: [
      "Never invent provider approval, credentials, liquidity, or settlement proof.",
      "Never alter customer wallet balances or posted journals.",
      "Provider discovery is read-only and never posts provider float into the ledger.",
      "Never submit a payout from the supervisor.",
      "Enable only routes with recorded external evidence and fresh cash-backed provider liquidity.",
    ],
  });
});
