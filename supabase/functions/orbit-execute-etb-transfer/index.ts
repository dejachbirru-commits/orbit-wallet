import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" });
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return reply(401, { error: "authentication_required" });
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return reply(503, { error: "server_configuration_incomplete" });

  const authClient = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !authData.user) return reply(401, { error: "invalid_session" });

  let input: Record<string, unknown>;
  try { input = await req.json(); } catch { return reply(400, { error: "invalid_json" }); }
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (typeof input.authorizationRecordId !== "string" || !uuid.test(input.authorizationRecordId)) {
    return reply(400, { error: "authorization_record_id_required" });
  }

  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authorization, error: lookupError } = await admin
    .from("orbit_x1_transfer_authorizations")
    .select("id,owner_user_id,status")
    .eq("id", input.authorizationRecordId)
    .maybeSingle();
  if (lookupError) return reply(503, { error: "authorization_lookup_unavailable" });
  if (!authorization || authorization.owner_user_id !== authData.user.id) {
    return reply(403, { error: "authorization_not_owned_by_authenticated_sender" });
  }

  const { data: ledgerEntryId, error } = await admin.rpc("orbit_execute_authorized_etb_transfer", {
    p_authorization_id: authorization.id,
  });
  if (error) {
    const message = error.message || "";
    if (message.includes("insufficient_available_etb_balance")) return reply(409, { error: "insufficient_available_etb_balance" });
    if (message.includes("authorization_expired") || message.includes("authorized_quote_missing")) return reply(409, { error: "authorization_expired_or_quote_unavailable" });
    return reply(409, { error: "transfer_not_posted", detail: message.slice(0, 240) });
  }
  return reply(200, {
    status: "posted",
    ledgerEntryId,
    currency: "ETB",
    authorizationRecordId: authorization.id,
    note: "The internal ORBIT ETB ledger transfer was posted atomically. This is not an external bank or mobile-money settlement."
  });
});
