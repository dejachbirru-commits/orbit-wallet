import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-orbit-idempotency-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "content-type": "application/json",
  "cache-control": "no-store",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);

  const bearer = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!bearer) return reply({ error: "authentication_required" }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return reply({ error: "server_configuration_incomplete" }, 503);

  const auth = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await auth.auth.getUser(bearer);
  if (authError || !authData.user) return reply({ error: "invalid_session" }, 401);
  const ownerId = authData.user.id;

  let body: any;
  try { body = await req.json(); } catch { return reply({ error: "invalid_json" }, 400); }
  const action = body?.action;
  if (action !== "inspect" && action !== "open_intent") {
    return reply({ error: "unsupported_action", supported: ["inspect", "open_intent"] }, 400);
  }

  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const [capacityResult, integrityResult] = await Promise.all([
    admin.from("orbit_rolling_redemption_capacity_v").select("*").eq("currency_code", "ORB").maybeSingle(),
    admin.from("orbit_execution_integrity_v").select("*").limit(1).maybeSingle(),
  ]);
  if (capacityResult.error || !capacityResult.data) {
    return reply({ error: "orb_capacity_snapshot_unavailable" }, 503);
  }
  const c = capacityResult.data;
  const supply = {
    currency: "ORB",
    registered_liabilities: c.orb_liabilities,
    reference_currency: c.redemption_reference_currency,
    reference_rate: c.redemption_reference_rate,
    reference_rate_status: c.redemption_reference_status,
    verified_etb: c.verified_etb,
    max_fundable_orb_units: c.max_fundable_orb_units,
    qualified_live_routes: c.qualified_live_routes,
    independent_signers: c.independent_signers,
    partial_redemption_enabled: c.partial_redemption_enabled,
    primary_blocker: c.primary_blocker,
  };
  if (action === "inspect") {
    return reply({
      network: "ORBIT",
      engine: "OUEA universal execution coordinator",
      supply,
      integrity: integrityResult.data ?? null,
      capabilities: {
        intent_tracking: true,
        idempotency: true,
        fenced_execution_ledger: true,
        internal_ledger_execution: "available through existing authorized modules",
        external_settlement: c.partial_redemption_enabled === true && Number(c.qualified_live_routes) > 0,
      },
      note: "Inspection reports live database state; it does not convert registered supply into cash or an external token.",
      generated_at: new Date().toISOString(),
    });
  }

  const kind = body?.intent_type;
  if (!["internal_transfer", "external_transfer", "redemption"].includes(kind)) {
    return reply({ error: "intent_type_invalid" }, 400);
  }
  const amountMinor = Number(body?.amount_minor);
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    return reply({ error: "positive_integer_amount_minor_required" }, 400);
  }
  const idempotencyKey = String(req.headers.get("x-orbit-idempotency-key") || body?.idempotency_key || "");
  if (idempotencyKey.length < 16 || idempotencyKey.length > 128) {
    return reply({ error: "idempotency_key_16_to_128_chars_required" }, 400);
  }

  const capability = kind === "redemption"
    ? (c.partial_redemption_enabled === true && amountMinor / 100 <= Number(c.max_fundable_orb_units)
        ? "redemption_capacity_available_for_separate_authorized_redemption_flow"
        : "redemption_capacity_unavailable")
    : kind === "external_transfer"
      ? "external_connector_and_settlement_proof_required"
      : "internal_transfer_module_required";

  const { data: createdRows, error: createError } = await admin.rpc("orbit_create_execution", {
    p_owner_id: ownerId,
    p_idempotency_key: idempotencyKey,
  });
  if (createError || !createdRows?.[0]) {
    return reply({ error: "execution_record_creation_failed", detail: createError?.message }, 503);
  }
  const execution = createdRows[0];
  if (!execution.created) {
    return reply({
      execution_id: execution.execution_id,
      state: execution.state,
      duplicate_request: true,
      message: "Existing idempotent execution returned; no second execution was created.",
    }, 200);
  }

  const workerId = "oue-coordinator-v1";
  const { data: leaseRows, error: leaseError } = await admin.rpc("orbit_claim_execution_lease", {
    p_execution_id: execution.execution_id,
    p_worker_id: workerId,
    p_lease_ms: 30000,
  });
  const lease = leaseRows?.[0];
  if (leaseError || !lease?.acquired) {
    return reply({ error: "execution_lease_unavailable", execution_id: execution.execution_id }, 503);
  }

  const payload = {
    intent_type: kind,
    currency: kind === "redemption" ? "ORB" : String(body?.currency || "ORB").slice(0, 12),
    amount_minor: amountMinor,
    capability,
    execution_mode: "intent_registered_not_funds_moved",
    supply_snapshot: supply,
  };
  const { data: eventRows, error: eventError } = await admin.rpc("orbit_append_execution_event", {
    p_execution_id: execution.execution_id,
    p_worker_id: workerId,
    p_fencing_token: lease.fencing_token,
    p_expected_state: "created",
    p_next_state: "quoted",
    p_event_id: crypto.randomUUID(),
    p_payload: payload,
  });
  await admin.rpc("orbit_release_execution_lease", {
    p_execution_id: execution.execution_id,
    p_worker_id: workerId,
    p_fencing_token: lease.fencing_token,
  });
  const event = eventRows?.[0];
  if (eventError || !event?.committed) {
    return reply({ error: "intent_event_not_committed", execution_id: execution.execution_id, reason: event?.reason }, 409);
  }

  return reply({
    execution_id: execution.execution_id,
    state: "quoted",
    event_sequence: event.event_sequence,
    duplicate_request: false,
    capability,
    funds_moved: false,
    external_settlement_proven: false,
    next_step: "Use the relevant authenticated internal-transfer or redemption execution module; this coordinator records and governs the intent but does not bypass its authorization or settlement checks.",
  }, 201);
});