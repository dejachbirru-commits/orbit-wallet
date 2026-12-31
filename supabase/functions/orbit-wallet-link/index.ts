import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const ALLOWED = new Set([
  "https://dejachbirru-commits.github.io",
  "capacitor://localhost",
  "http://localhost",
  "http://localhost:5173",
]);
const responseHeaders = (origin: string) => ({
  "Access-Control-Allow-Origin": ALLOWED.has(origin) ? origin : "https://dejachbirru-commits.github.io",
  "Vary": "Origin",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
});
const reply = (status: number, body: Record<string, unknown>, origin: string) =>
  new Response(JSON.stringify(body), { status, headers: responseHeaders(origin) });

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin") || "";
  if (origin && !ALLOWED.has(origin)) return reply(403, { error: "origin_not_allowed" }, origin);
  if (req.method === "OPTIONS") return new Response("ok", { headers: responseHeaders(origin) });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" }, origin);

  const authorization = req.headers.get("Authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!token || !url || !anon || !service) return reply(401, { error: "authenticated_session_required" }, origin);

  const authClient = createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: authData, error: authError } = await authClient.auth.getUser();
  if (authError || !authData.user) return reply(401, { error: "invalid_session" }, origin);

  let input: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 8000) return reply(413, { error: "payload_too_large" }, origin);
    input = JSON.parse(raw);
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("invalid");
  } catch {
    return reply(400, { error: "invalid_json" }, origin);
  }

  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  if (input.action === "inspect") {
    const { data, error } = await admin.from("orbit_wallet_links")
      .select("id,account_id,phone_e164,telegram_user_id,telegram_username,status,direction_policy,phone_verified_at,telegram_verified_at,verified_at,created_at")
      .eq("owner_id", authData.user.id).order("created_at", { ascending: false });
    if (error) return reply(500, { error: "link_status_unavailable" }, origin);
    return reply(200, {
      links: data ?? [],
      policy: "ORBIT_DEBIT_ONLY",
      outsider_credits: "DENIED",
      debit_execution: "NOT_PERFORMED",
      external_payment_created: false,
    }, origin);
  }

  if (input.action !== "authorize_debit") {
    return reply(400, { error: "unsupported_action", supported: ["inspect", "authorize_debit"] }, origin);
  }

  const accountId = input.accountId;
  const source = input.sourceType;
  const amount = input.amountMinor;
  const currency = input.currencyCode;
  const key = input.idempotencyKey;
  if (typeof accountId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(accountId) ||
      typeof source !== "string" || !/^ORBIT_[A-Z0-9_]{1,48}$/.test(source) ||
      typeof amount !== "number" || !Number.isSafeInteger(amount) || amount <= 0 ||
      typeof currency !== "string" || !/^[A-Z]{3,8}$/i.test(currency) ||
      typeof key !== "string" || key.length < 16 || key.length > 128) {
    return reply(400, { error: "invalid_debit_authorization_input" }, origin);
  }

  // Identity attributes are read from the owner's verified server-side link.
  // The caller cannot supply or override a phone number or Telegram user ID.
  const { data: link, error: linkError } = await admin.from("orbit_wallet_links")
    .select("phone_e164,telegram_user_id,status,direction_policy")
    .eq("owner_id", authData.user.id)
    .eq("account_id", accountId)
    .maybeSingle();

  if (linkError) return reply(500, { error: "verified_link_lookup_failed" }, origin);
  if (!link || link.status !== "VERIFIED" || link.direction_policy !== "ORBIT_DEBIT_ONLY" ||
      !link.phone_e164 || !Number.isSafeInteger(Number(link.telegram_user_id)) || Number(link.telegram_user_id) <= 0) {
    return reply(403, {
      error: "verified_phone_and_telegram_link_required",
      debit_executed: false,
      ledger_posted: false,
      external_settlement: false,
    }, origin);
  }

  const { data, error } = await admin.rpc("orbit_check_linked_wallet_debit", {
    p_owner_id: authData.user.id,
    p_account_id: accountId,
    p_phone_e164: link.phone_e164,
    p_telegram_user_id: Number(link.telegram_user_id),
    p_source_type: source,
    p_amount_minor: amount,
    p_currency_code: currency.toUpperCase(),
    p_idempotency_key: key,
  });
  if (error) return reply(403, { error: "debit_authorization_denied", reason: error.message }, origin);

  return reply(200, {
    ...data,
    debit_executed: false,
    ledger_posted: false,
    external_settlement: false,
    note: "Authorization decision only. No wallet balance was changed and no external payment was sent.",
  }, origin);
});