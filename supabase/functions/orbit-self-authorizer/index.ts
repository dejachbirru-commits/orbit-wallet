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
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return reply(503, { error: "server_configuration_unavailable" });

  const header = req.headers.get("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : header;
  if (!token) return reply(401, { error: "authentication_required" });
  const authClient = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: userError } = await authClient.auth.getUser(token);
  if (userError || !userData.user) return reply(401, { error: "invalid_session" });

  let input: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 4000) return reply(413, { error: "payload_too_large" });
    input = JSON.parse(raw);
  } catch { return reply(400, { error: "invalid_json" }); }
  const authorizationId = input.authorizationRecordId;
  if (typeof authorizationId !== "string" || !/^[0-9a-f-]{36}$/i.test(authorizationId)) {
    return reply(400, { error: "authorization_record_id_required" });
  }

  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: record, error: lookupError } = await admin.from("orbit_x1_transfer_authorizations")
    .select("id,owner_user_id,status,expires_at,currency_code,amount_minor,ledger_entry_id")
    .eq("id", authorizationId).maybeSingle();
  if (lookupError) return reply(503, { error: "authorization_lookup_unavailable" });
  if (!record || record.owner_user_id !== userData.user.id) return reply(404, { error: "authorization_not_found" });
  if (record.status === "consumed" && record.ledger_entry_id) {
    return reply(200, { executed: true, idempotent: true, ledgerEntryId: record.ledger_entry_id,
      authorization: "already_consumed", externalSettlement: false });
  }
  if (record.status !== "authorized" || new Date(record.expires_at).getTime() <= Date.now()) {
    return reply(409, { error: "authorization_expired_or_not_executable" });
  }
  if (record.currency_code !== "ETB" || !Number.isSafeInteger(Number(record.amount_minor)) || Number(record.amount_minor) <= 0) {
    return reply(409, { error: "unsupported_or_invalid_transfer_policy" });
  }

  const { data: entryId, error: executeError } = await admin.rpc("orbit_execute_authorized_etb_transfer", {
    p_authorization_id: authorizationId,
  });
  if (executeError) {
    const known = ["insufficient_available_etb_balance", "authorized_quote_missing_or_mismatched",
      "authorization_expired_or_already_used", "active_owned_etb_source_required",
      "active_external_etb_recipient_required", "fee_account_not_configured"];
    const reason = known.find((item) => executeError.message.includes(item));
    return reply(reason ? 409 : 503, { executed: false, error: reason || "internal_execution_rejected" });
  }
  if (typeof entryId !== "string") return reply(503, { executed: false, error: "ledger_entry_confirmation_missing" });
  const { data: journal, error: journalError } = await admin.from("orbit_journal_entries")
    .select("id,reference,currency_code,status,posted_at").eq("id", entryId)
    .eq("owner_id", userData.user.id).maybeSingle();
  if (journalError || !journal || journal.status !== "posted" || journal.currency_code !== "ETB") {
    return reply(503, { executed: false, error: "posted_ledger_verification_failed", ledgerEntryId: entryId });
  }
  const { data: audit } = await admin.from("orbit_self_authorization_events")
    .select("decision,policy_version,checks,executed_at").eq("authorization_id", authorizationId).maybeSingle();
  return reply(200, { executed: true, idempotent: false, authorization: "self_authorized",
    policyVersion: audit?.policy_version ?? "ORBIT-SELF-AUTH-1", checks: audit?.checks ?? {},
    ledgerEntry: journal, ledgerPosted: true, externalSettlement: false });
});
