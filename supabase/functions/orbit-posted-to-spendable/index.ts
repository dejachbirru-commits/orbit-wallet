import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-orbit-idempotency-key", "Access-Control-Allow-Methods": "POST, OPTIONS", "Content-Type": "application/json", "Cache-Control": "no-store" };
const reply = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers: cors });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" });
  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) return reply(401, { error: "authentication_required" });
  const url = Deno.env.get("SUPABASE_URL"), anon = Deno.env.get("SUPABASE_ANON_KEY"), service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return reply(503, { error: "server_configuration_unavailable" });
  const auth = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: userError } = await auth.auth.getUser(token);
  if (userError || !userData.user) return reply(401, { error: "invalid_session" });
  let body: Record<string, unknown>;
  try { const raw = await req.text(); if (raw.length > 8000) return reply(413, { error: "payload_too_large" }); body = JSON.parse(raw); }
  catch { return reply(400, { error: "invalid_json" }); }
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

  if (body.action === "inspect") {
    const { data, error } = await admin.from("orbit_wallet_bucket_reconciliation_v")
      .select("account_id,owner_id,currency_code,account_status,posted_ledger_balance_minor,spendable_verified_minor,posted_settled_remaining_minor,bucket_version,reserved_spendable_minor,available_spendable_minor")
      .eq("owner_id", userData.user.id).order("account_id", { ascending: true });
    if (error) return reply(503, { error: "reconciliation_unavailable" });

    const { data: creditLines, error: creditError } = await admin.from("orbit_ledger_lines")
      .select("entry_id,account_id,credit_minor,orbit_journal_entries!inner(reference,description,currency_code,status,posted_at,created_at,owner_id)")
      .eq("orbit_journal_entries.owner_id", userData.user.id)
      .eq("orbit_journal_entries.status", "posted")
      .gt("credit_minor", 0)
      .order("created_at", { referencedTable: "orbit_journal_entries", ascending: false });
    if (creditError) return reply(503, { error: "posted_receipts_unavailable" });

    const { data: promotions, error: promotionError } = await admin.from("orbit_posted_spendable_promotions")
      .select("journal_entry_id,account_id,amount_minor")
      .eq("owner_id", userData.user.id);
    if (promotionError) return reply(503, { error: "promotion_history_unavailable" });

    const promotedByReceipt = new Map<string, number>();
    for (const promotion of promotions ?? []) {
      const key = String(promotion.journal_entry_id) + ":" + String(promotion.account_id);
      promotedByReceipt.set(key, (promotedByReceipt.get(key) ?? 0) + Number(promotion.amount_minor ?? 0));
    }
    const receiptCredits = (creditLines ?? []).flatMap((line: any) => {
      const journal = line.orbit_journal_entries;
      if (!journal?.reference || journal.status !== "posted") return [];
      const creditMinor = Number(line.credit_minor ?? 0);
      const key = String(line.entry_id) + ":" + String(line.account_id);
      const alreadyPromotedMinor = promotedByReceipt.get(key) ?? 0;
      const remainingCreditMinor = creditMinor - alreadyPromotedMinor;
      if (!Number.isSafeInteger(creditMinor) || !Number.isSafeInteger(remainingCreditMinor) || remainingCreditMinor <= 0) return [];
      return [{
        account_id: line.account_id,
        currency_code: journal.currency_code,
        receipt_reference: journal.reference,
        description: journal.description,
        posted_at: journal.posted_at ?? journal.created_at,
        credit_minor: creditMinor,
        already_promoted_minor: alreadyPromotedMinor,
        remaining_credit_minor: remainingCreditMinor
      }];
    });

    return reply(200, {
      engine: "ORBIT Posted-to-Spendable ULTRA",
      account_buckets: data ?? [],
      receipt_credits: receiptCredits,
      pending_posting_policy: "never_promoted",
      promotion_policy: "posted owner-bound journal credit with matching receipt and available unpromoted balance required",
      concurrency: "database row lock plus expected bucket version",
      idempotency: "owner-scoped unique key bound to account, currency, amount and receipt",
      verification: "authenticated owner session, active account, posted journal receipt and matching credit line",
      external_settlement: false,
      note: "Internal ledger reconciliation only; no independent bank or mobile-money rail verification."
    });
  }
  if (body.action !== "promote") return reply(400, { error: "unsupported_action", supported: ["inspect", "promote"] });
  const accountId = body.accountId, amountMinor = body.amountMinor, receiptRef = body.externalReceiptRef;
  const idempotencyKey = req.headers.get("x-orbit-idempotency-key") || body.idempotencyKey;
  const expectedVersion = body.expectedVersion ?? null;
  if (typeof accountId !== "string" || !/^[0-9a-f-]{36}$/i.test(accountId)) return reply(400, { error: "valid_account_id_required" });
  if (!Number.isSafeInteger(amountMinor) || Number(amountMinor) <= 0) return reply(400, { error: "positive_integer_amount_minor_required" });
  if (typeof receiptRef !== "string" || receiptRef.trim().length < 4 || receiptRef.length > 180) return reply(400, { error: "posted_receipt_reference_required" });
  if (typeof idempotencyKey !== "string" || idempotencyKey.length < 16 || idempotencyKey.length > 128) return reply(400, { error: "idempotency_key_16_to_128_chars_required" });
  if (expectedVersion !== null && (!Number.isSafeInteger(expectedVersion) || Number(expectedVersion) < 0)) return reply(400, { error: "expected_version_must_be_nonnegative_integer" });
  const { data, error } = await admin.rpc("orbit_promote_posted_to_spendable", {
    p_owner_id: userData.user.id, p_account_id: accountId, p_amount_minor: amountMinor,
    p_idempotency_key: idempotencyKey, p_external_receipt_ref: receiptRef.trim(), p_expected_version: expectedVersion
  });
  if (error) {
    const known: Record<string, number> = { insufficient_unpromoted_posted_balance: 409, posted_receipt_journal_not_found: 409, receipt_does_not_have_sufficient_credit: 409, receipt_credit_already_promoted: 409, receipt_does_not_credit_target_account: 409, bucket_version_conflict: 409, idempotency_key_conflict: 409, active_owned_wallet_required: 403 };
    const key = Object.keys(known).find(k => error.message?.includes(k));
    return reply(key ? known[key] : 409, { promoted: false, error: key || "promotion_rejected", detail: error.message });
  }
  return reply(200, { ...data, engine: "ORBIT Posted-to-Spendable ULTRA", external_settlement: false, ledger_entry_unchanged: true });
});
