import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "content-type": "application/json",
  "cache-control": "no-store",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: cors });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);

  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return reply({ error: "authentication_required" }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return reply({ error: "server_configuration_incomplete" }, 503);

  const auth = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: authError } = await auth.auth.getUser(token);
  if (authError || !userData.user) return reply({ error: "invalid_session" }, 401);
  const userId = userData.user.id;

  let body: any;
  try { body = await req.json(); } catch { return reply({ error: "invalid_json" }, 400); }
  if (body?.action !== "inspect" && body?.action !== "execute") {
    return reply({ error: "action_must_be_inspect_or_execute" }, 400);
  }

  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: capacity, error: capacityError } = await admin
    .from("orbit_rolling_redemption_capacity_v").select("*").eq("currency_code", "ORB").maybeSingle();
  if (capacityError || !capacity) return reply({ error: "live_capacity_unavailable" }, 503);

  const readiness = {
    registered_orb_liabilities: capacity.orb_liabilities,
    verified_etb: capacity.verified_etb,
    max_fundable_orb_units: capacity.max_fundable_orb_units,
    qualified_live_routes: capacity.qualified_live_routes,
    independent_signers: capacity.independent_signers,
    partial_redemption_enabled: capacity.partial_redemption_enabled,
    primary_blocker: capacity.primary_blocker,
    reference_rate: capacity.redemption_reference_rate,
    reference_rate_status: capacity.redemption_reference_status,
  };
  if (body.action === "inspect") return reply({ readiness, executable: capacity.partial_redemption_enabled === true });

  const requestId = body.redemption_request_id;
  if (typeof requestId !== "string" || !/^[0-9a-f-]{36}$/i.test(requestId)) {
    return reply({ error: "valid_redemption_request_id_required", readiness }, 400);
  }
  const { data: redemption, error: requestError } = await admin
    .from("orbit_redemption_requests")
    .select("id,owner_id,currency_code,amount_minor,status,provider_route_id")
    .eq("id", requestId).maybeSingle();
  if (requestError || !redemption) return reply({ error: "redemption_request_not_found" }, 404);
  if (redemption.owner_id !== userId) return reply({ error: "redemption_request_owner_mismatch" }, 403);
  if (redemption.status !== "approved_for_settlement") {
    return reply({ error: "request_not_approved_for_settlement", current_status: redemption.status, readiness }, 409);
  }
  if (redemption.currency_code !== "ORB" || capacity.partial_redemption_enabled !== true) {
    return reply({ error: "live_redemption_capacity_unavailable", readiness }, 409);
  }
  const amountMinor = Number(redemption.amount_minor);
  const fundable = Number(capacity.max_fundable_orb_units);
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0 || !Number.isFinite(fundable) || amountMinor / 100 > fundable) {
    return reply({ error: "request_exceeds_verified_fundable_capacity", readiness }, 409);
  }

  const treasurySecret = Deno.env.get("ORBIT_TREASURY_EXECUTION_SECRET");
  if (!treasurySecret) return reply({ error: "treasury_execution_secret_not_configured", readiness }, 503);

  const adapterUrl = url + "/functions/v1/orbit-chapa-payout";
  const providerResponse = await fetch(adapterUrl, {
    method: "POST",
    headers: { "content-type": "application/json", "x-orbit-treasury-key": treasurySecret },
    body: JSON.stringify({ action: "submit", redemption_request_id: requestId }),
  });
  const providerResult = await providerResponse.json().catch(() => ({ error: "invalid_provider_response" }));
  if (!providerResponse.ok && providerResponse.status !== 202) {
    return reply({ error: "provider_execution_not_accepted", provider_http_status: providerResponse.status, provider_result: providerResult, readiness }, providerResponse.status);
  }
  return reply({
    execution: providerResult,
    status: "submitted_pending_independent_settlement_proof",
    ledger_posted: false,
    external_settlement_proven: false,
    message: "Provider submission is not settlement. ORBIT will not credit or mark redemption complete until independent settlement proof is accepted.",
  }, 202);
});
