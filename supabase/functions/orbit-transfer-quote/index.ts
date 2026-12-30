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
  if (typeof input.sourceAccountId !== "string" || !uuid.test(input.sourceAccountId) ||
      typeof input.recipientAccountId !== "string" || !uuid.test(input.recipientAccountId) ||
      !Number.isSafeInteger(input.amountMinor) || Number(input.amountMinor) <= 0 ||
      typeof input.idempotencyKey !== "string" || input.idempotencyKey.length < 16 || input.idempotencyKey.length > 128) {
    return reply(400, { error: "source_recipient_amount_and_idempotency_key_required" });
  }

  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await admin.rpc("orbit_issue_etb_peer_quote", {
    p_owner_id: authData.user.id,
    p_source_account_id: input.sourceAccountId,
    p_recipient_account_id: input.recipientAccountId,
    p_amount_minor: input.amountMinor,
    p_idempotency_key: input.idempotencyKey,
  });
  if (error) {
    const message = error.message || "";
    if (message.includes("insufficient_available_etb_balance")) return reply(409, { error: "insufficient_available_etb_balance" });
    if (message.includes("active_owned_etb_source_required") || message.includes("active_external_etb_recipient_required")) return reply(403, { error: "ineligible_source_or_recipient" });
    if (message.includes("quote_idempotency_conflict_or_expired")) return reply(409, { error: "quote_idempotency_conflict_or_expired" });
    return reply(400, { error: "quote_rejected", detail: message.slice(0, 240) });
  }
  const quote = Array.isArray(data) ? data[0] : data;
  if (!quote) return reply(503, { error: "quote_not_created" });
  return reply(200, {
    quote: {
      id: quote.quote_id,
      fingerprint: quote.quote_fingerprint,
      recipientFingerprint: quote.recipient_fingerprint,
      currency: quote.currency_code,
      amountMinor: quote.amount_minor,
      feeMinor: quote.fee_minor,
      totalDebitMinor: Number(quote.amount_minor) + Number(quote.fee_minor),
      expiresAt: quote.expires_at,
    },
    status: "issued",
    executionAvailable: false,
    note: "Server-issued internal ETB peer-transfer quote. It is not a bank/provider quote and does not move funds."
  });
});
