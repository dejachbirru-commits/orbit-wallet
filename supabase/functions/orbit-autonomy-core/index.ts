import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: cors });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" });

  const authorization = req.headers.get("Authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!token) return reply(401, { error: "authentication_required" });
  if (!url || !anon || !service) return reply(503, { error: "server_configuration_unavailable" });

  let input: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 12000) return reply(413, { error: "payload_too_large" });
    input = JSON.parse(raw);
  } catch {
    return reply(400, { error: "invalid_json" });
  }

  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

  if (input.action === "inspect") {
    const { data: proofRows, error: proofError } = await admin.from("orbit_autonomy_proof_verification_v")
      .select("seq,row_valid").eq("owner_id", (await admin.auth.getUser(token)).data.user?.id || "00000000-0000-0000-0000-000000000000")
      .order("seq", { ascending: true });
    const proofValid = !proofError && (proofRows || []).every((row: { row_valid: boolean }) => row.row_valid === true);
    return reply(200, {
      engine: "ORBIT አቡሻህር Autonomous Authority Core",
      mode: "owner-directed, policy-bounded autonomy",
      human_approver_required: false,
      owner_session_required: true,
      explicit_sender_confirmation_required_for_internal_transfer: true,
      internal_transfer: "ORBIT-X1 signed intent -> replay-protected verification -> self-authorizer -> posted ledger verification",
      external_payment: "requires a real provider route and provider settlement evidence; not performed by this engine",
      limits: [
        "Only an authenticated owner session can invoke the engine.",
        "Only an existing, unexpired, owner-bound ETB transfer quote can be executed.",
        "The source must have sufficient posted ETB balance and the recipient must be an active eligible account.",
        "No external institution controls are bypassed and no funds are fabricated."
      ],
      proof_engine: "PostgreSQL SHA-256 hash-chained execution audit",
      proof_chain_valid: proofValid,
      proof_records: proofRows?.length ?? 0,
      mandate_model: "Owner-bound signed transfer quote with expiry, amount, source, recipient fingerprint and explicit sender confirmation",
      epoch_labeling: "Caller-supplied symbolic Abushakir cycle label; no unsupported calendar conversion is inferred",
      version: "OAA-1.1"
    });
  }

  if (input.action !== "execute_internal_transfer") {
    return reply(400, { error: "unsupported_action", supported: ["inspect", "execute_internal_transfer"] });
  }

  const required = ["quoteId", "sourceAccountId", "quoteFingerprint", "idempotencyKey", "recipientFingerprint"];
  if (input.senderConfirmed !== true || required.some(k => typeof input[k] !== "string")) {
    return reply(400, { error: "explicit_owner_confirmation_and_complete_quote_binding_required" });
  }
  const amountMinor = input.amountMinor;
  if (!Number.isSafeInteger(amountMinor) || Number(amountMinor) <= 0) {
    return reply(400, { error: "positive_integer_amount_minor_required" });
  }

  const call = async (slug: string, body: Record<string, unknown>) => {
    const response = await fetch(`${url}/functions/v1/${slug}`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "apikey": anon,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    });
    let data: Record<string, unknown>;
    try { data = await response.json(); } catch { data = { error: "invalid_function_response" }; }
    return { ok: response.ok, status: response.status, data };
  };

  const created = await call("orbit-x1-enabler", {
    action: "create",
    scope: "transfer_intent",
    currency: "ETB",
    amountMinor,
    sourceAccountId: input.sourceAccountId,
    quoteId: input.quoteId,
    quoteFingerprint: input.quoteFingerprint,
    idempotencyKey: input.idempotencyKey,
    recipientFingerprint: input.recipientFingerprint,
    recipientReference: typeof input.recipientReference === "string" ? input.recipientReference : null,
    senderConfirmed: true
  });
  if (!created.ok || typeof created.data.envelope !== "string") {
    return reply(created.status || 409, {
      executed: false,
      stage: "owner_bound_intent_creation",
      result: created.data
    });
  }

  const verified = await call("orbit-x1-enabler", {
    action: "verify",
    envelope: created.data.envelope
  });
  if (!verified.ok || verified.data.valid !== true || typeof verified.data.authorizationRecordId !== "string") {
    return reply(verified.status || 409, {
      executed: false,
      stage: "signature_and_replay_verification",
      result: verified.data
    });
  }

  const executed = await call("orbit-self-authorizer", {
    authorizationRecordId: verified.data.authorizationRecordId
  });
  if (!executed.ok || executed.data.executed !== true || executed.data.ledgerPosted !== true) {
    return reply(executed.status || 409, {
      executed: false,
      stage: "internal_ledger_execution",
      authorizationRecordId: verified.data.authorizationRecordId,
      result: executed.data
    });
  }

  const ledgerEntry = executed.data.ledgerEntry as Record<string, unknown> | undefined;
  const sourceAccountId = input.sourceAccountId as string;
  let proof: Record<string, unknown> | null = null;
  let proofError: string | null = null;
  if (ledgerEntry && typeof ledgerEntry.id === "string" && typeof ledgerEntry.reference === "string"
      && /^[0-9a-f-]{36}$/i.test(sourceAccountId)) {
    const appended = await admin.rpc("orbit_append_autonomy_proof", {
      p_owner_id: (await admin.auth.getUser(token)).data.user?.id,
      p_execution_id: null,
      p_tx_id: ledgerEntry.id,
      p_epoch_label: typeof input.epochLabel === "string" && input.epochLabel.length >= 3 ? input.epochLabel.slice(0, 80) : "ABUSHAKIR-CYCLE-UNSPECIFIED",
      p_action_type: "POSTED_ETB_INTERNAL_TRANSFER",
      p_account_id: sourceAccountId,
      p_currency_code: "ETB",
      p_amount_minor: amountMinor,
      p_rail: "ORBIT_INTERNAL_LEDGER/ORBIT-X1",
      p_external_ref: ledgerEntry.reference
    });
    if (appended.error) proofError = appended.error.message;
    else proof = appended.data as Record<string, unknown>;
  } else {
    proofError = "ledger_entry_or_source_account_binding_missing";
  }

  return reply(200, {
    executed: true,
    authorization: "owner-confirmed ORBIT self-authorization; no external approver requested",
    protocol: "ORBIT-X1",
    authorizationRecordId: verified.data.authorizationRecordId,
    ledgerEntry: executed.data.ledgerEntry,
    ledgerPosted: true,
    proof,
    proofRecorded: proof !== null,
    proofWarning: proofError,
    epochLabel: typeof input.epochLabel === "string" ? input.epochLabel : "ABUSHAKIR-CYCLE-UNSPECIFIED",
    externalSettlement: false,
    environment: "test",
    note: "This completes an eligible internal ORBIT ETB ledger transfer only. It does not create ETB funds or send money to a bank, Telebirr, M-Pesa, or blockchain wallet."
  });
});