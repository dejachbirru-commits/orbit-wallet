import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";
const ALLOWED = new Set(["https://dejachbirru-commits.github.io","capacitor://localhost","http://localhost","http://localhost:5173"]);
const headers = (origin: string) => ({
  "Access-Control-Allow-Origin": ALLOWED.has(origin) ? origin : "https://dejachbirru-commits.github.io",
  "Vary": "Origin",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
});
const reply = (status: number, body: Record<string, unknown>, origin: string) =>
  new Response(JSON.stringify(body), { status, headers: headers(origin) });

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin") || "";
  if (origin && !ALLOWED.has(origin)) return reply(403, { error: "origin_not_allowed" }, origin);
  if (req.method === "OPTIONS") return new Response("ok", { headers: headers(origin) });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" }, origin);
  const authorization = req.headers.get("Authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!token || !url || !anon || !service) return reply(401, { error: "authenticated_session_required" }, origin);
  const authClient = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: \`Bearer \${token}\` } } });
  const { data: authData, error: authError } = await authClient.auth.getUser();
  if (authError || !authData.user) return reply(401, { error: "invalid_session" }, origin);
  let input: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 8000) return reply(413, { error: "payload_too_large" }, origin);
    input = JSON.parse(raw);
  } catch { return reply(400, { error: "invalid_json" }, origin); }
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  if (input.action === "inspect") {
    const { data, error } = await admin.from("orbit_wallet_links")
      .select("id,account_id,phone_e164,telegram_user_id,telegram_username,status,direction_policy,phone_verified_at,telegram_verified_at,verified_at,created_at")
      .eq("owner_id", authData.user.id).order("created_at", { ascending: false });
    if (error) return reply(500, { error: "link_status_unavailable" }, origin);
    return reply(200, { links: data ?? [], policy: "ORBIT_DEBIT_ONLY", outsider_credits: "DENIED", external_payment_created: false }, origin);
  }
  if (input.action !== "authorize_debit") return reply(400, { error: "unsupported_action", supported: ["inspect", "authorize_debit"] }, origin);
  const accountId = input.accountId, phone = input.phoneE164, telegramId = input.telegramUserId;
  const source = input.sourceType, amount = input.amountMinor, currency = input.currencyCode, key = input.idempotencyKey;
  if (typeof accountId !== "string" || typeof phone !== "string" || !/^\+[1-9][0-9]{7,14}$/.test(phone) ||
      !Number.isSafeInteger(telegramId) || Number(telegramId) <= 0 ||
      typeof source !== "string" || typeof amount !== "number" || !Number.isSafeInteger(amount) || amount <= 0 ||
      typeof currency !== "string" || !/^[A-Z]{3,8}$/.test(currency.toUpperCase()) ||
      typeof key !== "string" || key.length < 16 || key.length > 128) {
    return reply(400, { error: "invalid_debit_authorization_input" }, origin);
  }
  const { data, error } = await admin.rpc("orbit_check_linked_wallet_debit", {
    p_owner_id: authData.user.id, p_account_id: accountId, p_phone_e164: phone,
    p_telegram_user_id: telegramId, p_source_type: source, p_amount_minor: amount,
    p_currency_code: currency.toUpperCase(), p_idempotency_key: key,
  });
  if (error) return reply(403, { error: "debit_authorization_denied", reason: error.message }, origin);
  return reply(200, { ...data, debit_executed: false, ledger_posted: false, external_settlement: false }, origin);
});
