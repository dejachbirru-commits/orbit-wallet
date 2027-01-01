import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";
import { createChapaPayout, verifyChapaPayout, getChapaEtbBalance, getChapaPayoutBanks } from "./chapa-v2.ts";
import { santimPayConfig, fetchSantimPayStatus, createSantimPayPayout } from "./santimpay-v1.ts";

const ORIGIN = "https://dejachbirru-commits.github.io";
const cors = (origin: string) => ({
  "Access-Control-Allow-Origin": origin === ORIGIN ? origin : ORIGIN,
  "Vary": "Origin",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, idempotency-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
});
const reply = (status: number, body: Record<string, unknown>, origin: string) =>
  new Response(JSON.stringify(body), { status, headers: cors(origin) });
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{15,127}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const INT = /^(0|[1-9][0-9]*)$/;

function productionSecretsReady() {
  const key = Deno.env.get("CHAPA_PRIVATE_KEY") || "";
  return key.startsWith("CHAPA_LIVE_") && Boolean(Deno.env.get("CHAPA_WEBHOOK_SECRET"));
}
function routeReady(r: Record<string, unknown>) {
  return r.environment === "production" && r.route_status === "enabled" &&
    r.contract_status === "executed" && r.regulatory_status === "approved" &&
    r.compliance_status === "approved" && r.settlement_status === "verified" &&
    r.security_status === "passed";
}
async function digest(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash)).map(x => x.toString(16).padStart(2, "0")).join("");
}
async function syncChapaBalance(admin: ReturnType<typeof createClient>, ownerId: string, balance: { availableMinor: number; ledgerMinor: number }) {
  const evidence = await digest({ provider: "chapa", currency: "ETB", availableMinor: balance.availableMinor,
    ledgerMinor: balance.ledgerMinor, observedAt: new Date().toISOString() });
  const { data, error } = await admin.rpc("orbit_oupp_record_chapa_balance", {
    p_owner_id: ownerId, p_available_minor: balance.availableMinor,
    p_ledger_minor: balance.ledgerMinor, p_evidence_digest: evidence,
  });
  if (error) throw new Error("chapa_balance_reconciliation_failed");
  return data;
}
function normalizeRail(method: unknown) {
  return method === "mobile_wallet" ? "mobile_wallet" : "bank_account";
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin") || "";
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" }, origin);

  const url = Deno.env.get("SUPABASE_URL") || "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !anon || !service) return reply(503, { error: "gateway_configuration_incomplete" }, origin);

  const bearer = req.headers.get("Authorization") || "";
  if (!bearer.startsWith("Bearer ")) return reply(401, { error: "authenticated_session_required" }, origin);
  const auth = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: ud, error: ue } = await auth.auth.getUser(bearer.slice(7));
  if (ue || !ud.user) return reply(401, { error: "invalid_session" }, origin);
  const ownerId = ud.user.id;
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 16000) return reply(413, { error: "payload_too_large" }, origin);
    body = JSON.parse(raw);
    if (!body || Array.isArray(body) || typeof body !== "object") throw new Error();
  } catch { return reply(400, { error: "invalid_json" }, origin); }

  if (body.action === "capabilities") {
    // Auto-activate only Chapa production routes whose external approval evidence
    // is already recorded. This touches route metadata only, never customer ETB
    // wallets, balances, reservations, or posted journals.
    let autoActivation = { checked: true, enabled_route_ids: [] as string[], reason: "no_fully_verified_route" };
    if (productionSecretsReady()) {
      const { data: eligible, error: eligibilityError } = await admin.from("orbit_payout_provider_routes")
        .select("id")
        .eq("provider_code", "chapa").eq("environment", "production")
        .eq("contract_status", "executed").eq("regulatory_status", "approved")
        .eq("compliance_status", "approved").eq("security_status", "passed")
        .eq("settlement_status", "verified").neq("route_status", "enabled");
      if (!eligibilityError && eligible?.length) {
        const ids = eligible.map((r: { id: string }) => r.id);
        const { data: enabled, error: enableError } = await admin.from("orbit_payout_provider_routes")
          .update({ route_status: "enabled", updated_at: new Date().toISOString() })
          .in("id", ids).select("id");
        if (!enableError) autoActivation = { checked: true, enabled_route_ids: (enabled || []).map((r: { id: string }) => r.id), reason: "all_external_approval_evidence_and_live_credentials_verified" };
        else autoActivation = { checked: true, enabled_route_ids: [], reason: "route_metadata_update_failed" };
      } else if (eligibilityError) {
        autoActivation = { checked: true, enabled_route_ids: [], reason: "route_registry_check_failed" };
      } else if (!productionSecretsReady()) {
        autoActivation = { checked: true, enabled_route_ids: [], reason: "live_credentials_not_configured" };
      }
    } else {
      autoActivation = { checked: true, enabled_route_ids: [], reason: "live_credentials_not_configured" };
    }
    const { data, error } = await admin.from("orbit_payout_provider_routes")
      .select("id,provider_code,environment,source_country,destination_country,source_currency,destination_currency,payout_method,route_status,contract_status,regulatory_status,compliance_status,settlement_status,security_status,min_amount_minor,max_amount_minor")
      .limit(200);
    if (error) return reply(503, { error: "capability_registry_unavailable" }, origin);
    const routes = (data || []).map((r: Record<string, unknown>) => ({ ...r, production_ready: routeReady(r) }));
    const { data: liquidity } = await admin.rpc("orbit_oupp_chapa_readiness", { p_owner_id: ownerId });
    const chapaRouteReady = routes.some((r: Record<string, unknown>) => r.provider_code === "chapa" && r.production_ready);
    const credentialsReady = productionSecretsReady();
    const executionEnabled = chapaRouteReady && credentialsReady && liquidity?.cash_backed_payout_ready === true;
    // Autonomous adapter supervision uses provider read APIs only.
    // It never changes route approvals or customer ETB wallet balances.
    const adapterHealth: Record<string, unknown> = {};
    if (credentialsReady) {
      try {
        const [liveBalance, destinations] = await Promise.all([
          getChapaEtbBalance(), getChapaPayoutBanks("ET"),
        ]);
        adapterHealth.chapa = {
          adapter: "chapa-v2", connectivity: "verified",
          balance_read: "verified", destination_discovery: "verified",
          destination_count: destinations.length,
          available_float_minor: liveBalance.availableMinor,
          ledger_float_minor: liveBalance.ledgerMinor,
          settlement_execution: "requires_route_approval_and_funded_orbit_clearing",
        };
      } catch (e) {
        adapterHealth.chapa = { adapter: "chapa-v2", connectivity: "unverified",
          reason: e instanceof Error ? e.message : "provider_probe_failed" };
      }
    } else {
      adapterHealth.chapa = { adapter: "chapa-v2", connectivity: "not_configured" };
    }
    const santim = santimPayConfig();
    adapterHealth.santimpay = { adapter: "santimpay-merchant-api-v1", connectivity: santim.credentialsReady ? "credentials_configured_unprobed" : "not_configured",
      merchant_id_ready: santim.merchantIdReady, private_key_ready: santim.privateKeyReady,
      payout_api: "requires_santimpay_merchant_enablement",
      status_lookup: santim.credentialsReady ? "available_after_transaction_id" : "not_configured",
      note: "Payout execution remains disabled until SantimPay enables merchant payouts and ORBIT's provider float, callback verification and settlement ledger are verified." };
    adapterHealth.afropay = { adapter: "not_installed", connectivity: "unavailable",
      reason: "No authenticated production adapter configured" };
    const supervisedRoutes = routes.map((r: Record<string, unknown>) => ({
      ...r,
      adapter_health: adapterHealth[String(r.provider_code)] || { connectivity: "no_adapter" },
      activation_eligible: r.production_ready === true &&
        (String(r.provider_code) === "chapa" ? executionEnabled : false),
    }));
    return reply(200, { protocol: "OUPP/1.0", gateway: "ORBIT Universal Payment Gateway", owner: ownerId,
      route_count: routes.length, production_ready_count: routes.filter((r: Record<string, unknown>) => r.production_ready).length,
      routes: supervisedRoutes, adapter_health: adapterHealth, liquidity_readiness: liquidity || null, chapa_route_ready: chapaRouteReady,
      provider_credentials_ready: credentialsReady, execution_enabled: executionEnabled, auto_activation: autoActivation,
    }, origin);
  }

  if (body.action === "santimpay_status") {
    const transferId = String(body.transferId || "");
    if (!UUID.test(transferId)) return reply(422, { error: "invalid_transfer_id" }, origin);
    const santim = santimPayConfig();
    if (!santim.credentialsReady) return reply(503, { error: "santimpay_credentials_not_configured" }, origin);
    const { data: order, error: orderError } = await admin.from("orbit_external_transfer_orders")
      .select("id,owner_id,provider_transaction_id,provider_reference,status,source_amount_minor,merchant_reference,payout_method")
      .eq("id", transferId).eq("owner_id", ownerId).eq("provider_code", "santimpay").maybeSingle();
    if (orderError || !order || !order.provider_transaction_id) return reply(404, { error: "santimpay_payout_not_found" }, origin);
    try {
      const result = await fetchSantimPayStatus({ id: order.provider_transaction_id, sandbox: false });
      const data = (result.data && typeof result.data === "object" ? result.data : result) as Record<string, unknown>;
      const status = String(data.Status || data.status || "UNKNOWN").toUpperCase();
      if (String(data.id || "") !== order.provider_transaction_id ||
          String(data.merId || Deno.env.get("SANTIMPAY_MERCHANT_ID") || "") !== Deno.env.get("SANTIMPAY_MERCHANT_ID")) {
        return reply(409, { error: "santimpay_status_identity_mismatch", transfer_id: transferId }, origin);
      }
      if (data.amount != null && Math.abs(Number(data.amount) - Number(order.source_amount_minor) / 100) > 0.000001) {
        return reply(409, { error: "santimpay_status_amount_mismatch", transfer_id: transferId }, origin);
      }
      if (!["SUCCESS","COMPLETED","FAILED","CANCELLED","PENDING","PENDING_APPROVAL","MERCHANT_APPROVAL_REQUIRED"].includes(status)) {
        return reply(202, { ok: true, transfer_id: transferId, provider_status: status, status: "needs_review" }, origin);
      }
      const { data: finalState, error: finalError } = await admin.rpc("orbit_oupp_finalize_santimpay_payout", {
        p_owner_id: ownerId, p_transfer_id: transferId,
        p_provider_reference: String(data.santimPayTxnId || data.txnId || order.provider_reference || ""),
        p_provider_status: status, p_evidence_digest: await digest(data),
      });
      if (finalError) return reply(202, { ok: true, transfer_id: transferId, status: "needs_review", reconciliation_required: true }, origin);
      if (finalState?.status === "paid") {
        const proofDigest = await digest({
          provider: "santimpay", transferId, providerTransactionId: order.provider_transaction_id,
          payoutMethod: order.payout_method, status, settlementJournalId: finalState.journal_id || null,
        });
        const now = Date.now();
        for (const item of [
          { evidence_type: "provider_capability", ttl: 24 * 60 * 60_000 },
          { evidence_type: "status_polling", ttl: 30 * 24 * 60 * 60_000 },
          { evidence_type: "conformance", ttl: 30 * 24 * 60 * 60_000 },
          { evidence_type: "settlement_proof", ttl: 30 * 24 * 60 * 60_000 },
        ]) {
          const { error: evidenceError } = await admin.from("orbit_oaee_route_evidence").upsert({
            provider_code: "santimpay", payout_method: order.payout_method,
            evidence_type: item.evidence_type, verified: true,
            source: "independently_verified_paid_payout_status",
            evidence_digest: proofDigest,
            observed_at: new Date().toISOString(),
            expires_at: new Date(now + item.ttl).toISOString(),
            metadata: { transfer_id: transferId, settlement_journal_id: finalState.journal_id || null },
          }, { onConflict: "provider_code,payout_method,evidence_type" });
          if (evidenceError) return reply(503, { error: "settlement_verified_but_route_evidence_write_pending" }, origin);
        }
      }
      return reply(status === "SUCCESS" || status === "COMPLETED" ? 200 : 202, {
        ok: true, provider_code: "santimpay", transfer_id: transferId, provider_status: status, status: finalState.status,
        settlement_journal_id: finalState.journal_id || null,
      }, origin);
    } catch (e) {
      return reply(502, { error: "santimpay_status_lookup_failed", message: e instanceof Error ? e.message : "provider_error" }, origin);
    }
  }

  if (body.action === "chapa_balance" || body.action === "payout_banks") {
    if (!productionSecretsReady()) return reply(503, { error: "chapa_live_credentials_not_configured" }, origin);
    try {
      if (body.action === "chapa_balance") {
        const balance = await getChapaEtbBalance();
        const reconciliation = await syncChapaBalance(admin, ownerId, balance);
        return reply(200, { provider: "chapa", currency: "ETB", available_minor: balance.availableMinor,
          ledger_minor: balance.ledgerMinor, reconciliation, environment: "production", as_of: new Date().toISOString() }, origin);
      }
      const banks = await getChapaPayoutBanks("ET");
      return reply(200, { provider: "chapa", country: "ET", banks }, origin);
    } catch (e) {
      return reply(502, { error: "chapa_discovery_failed", message: e instanceof Error ? e.message : "provider_error" }, origin);
    }
  }

  if (body.action === "validate_instruction") {
    const i = body.instruction as Record<string, unknown> | undefined;
    if (!i || typeof i !== "object") return reply(400, { error: "instruction_required" }, origin);
    const errors: string[] = [];
    if (i.protocol !== "1.0") errors.push("unsupported_protocol_version");
    if (typeof i.instructionId !== "string" || !ID.test(i.instructionId)) errors.push("invalid_instruction_id");
    const key = req.headers.get("Idempotency-Key") || i.idempotencyKey;
    if (typeof key !== "string" || !ID.test(key)) errors.push("invalid_idempotency_key");
    if (typeof i.amountMinor !== "string" || !INT.test(i.amountMinor) || BigInt(typeof i.amountMinor === "string" && INT.test(i.amountMinor) ? i.amountMinor : "0") < 100n) errors.push("invalid_amount_minor_min_100");
    if (i.currency !== "ETB") errors.push("only_etb_is_enabled");
    if (!["bank_transfer", "mobile_money"].includes(String(i.rail))) errors.push("unsupported_payment_rail");
    const b = i.beneficiary as Record<string, unknown> | undefined;
    if (!b || typeof b.name !== "string" || !b.name.trim() || typeof b.accountOrWalletRef !== "string" || !b.accountOrWalletRef.trim() || b.country !== "ET" || typeof b.bankSlug !== "string" || !b.bankSlug.trim()) errors.push("invalid_beneficiary");
    const ex = Date.parse(String(i.expiresAt || "")), cr = Date.parse(String(i.createdAt || ""));
    if (!Number.isFinite(ex) || !Number.isFinite(cr) || ex <= cr || ex <= Date.now()) errors.push("invalid_or_expired_time_window");
    return reply(errors.length ? 422 : 200, { protocol: "OUPP/1.0", valid: errors.length === 0, errors, owner: ownerId, execution: "NOT_SUBMITTED" }, origin);
  }

  if (body.action === "route_instruction") {
    const i = body.instruction as Record<string, unknown> | undefined;
    const b = i?.beneficiary as Record<string, unknown> | undefined;
    const idempotencyKey = req.headers.get("Idempotency-Key") || String(i?.idempotencyKey || "");
    const amountMinor = Number(i?.amountMinor);
    const sourceAccountId = String(body.sourceAccountId || "");
    const payoutMethod = normalizeRail(body.payoutMethod || (i?.rail === "mobile_money" ? "mobile_wallet" : "bank_account"));
    if (!i || !b || body.confirmExecution !== true) return reply(400, { error: "explicit_payment_confirmation_required" }, origin);
    if (!ID.test(idempotencyKey) || !UUID.test(sourceAccountId) || !Number.isSafeInteger(amountMinor) || amountMinor < 100) return reply(422, { error: "invalid_payment_instruction" }, origin);
    if (i.currency !== "ETB" || b.country !== "ET" || typeof b.name !== "string" || typeof b.accountOrWalletRef !== "string" || typeof b.bankSlug !== "string") return reply(422, { error: "unsupported_or_incomplete_beneficiary" }, origin);
    const providerCode = String(body.providerCode || "chapa").toLowerCase();
    if (providerCode === "santimpay") {
      const santim = santimPayConfig();
      if (!santim.credentialsReady) return reply(503, { error: "santimpay_credentials_not_configured", execution: "NOT_SUBMITTED" }, origin);
      const { data: routeRows, error: routeLookupError } = await admin.from("orbit_payout_provider_routes")
        .select("*").eq("provider_code", "santimpay").eq("environment", "production")
        .eq("source_country", "ET").eq("destination_country", "ET").eq("source_currency", "ETB")
        .eq("destination_currency", "ETB").eq("payout_method", payoutMethod).limit(1);
      const route = routeRows?.[0] as Record<string, unknown> | undefined;
      if (routeLookupError || !route || !routeReady(route)) return reply(409, {
        error: "santimpay_production_route_not_approved", execution: "NOT_SUBMITTED",
        message: "SantimPay merchant payout activation, route approval, compliance, security and settlement verification are required."
      }, origin);
      const { data: aal, error: aalError } = await auth.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aalError || aal?.currentLevel !== "aal2") return reply(403, { error: "aal2_transaction_authentication_required", execution: "NOT_SUBMITTED" }, origin);
      const methodRaw = String(b.bankSlug || "").toLowerCase();
      const paymentMethod = payoutMethod === "bank_account" ? "bank" :
        methodRaw.includes("mpesa") ? "M-Pesa" : methodRaw.includes("cbe") ? "CBE Birr" : "Telebirr";
      const receiver = String(b.accountOrWalletRef);
      const callbackUrl = (Deno.env.get("SUPABASE_URL") || "").replace(/\/$/, "") + "/functions/v1/orbit-santimpay-webhook";
      try {
        const { data: reserved, error: reserveError } = await admin.rpc("orbit_oupp_reserve_santimpay_payout", {
          p_owner_id: ownerId, p_source_account_id: sourceAccountId, p_idempotency_key: idempotencyKey,
          p_amount_minor: amountMinor, p_bank_slug: String(b.bankSlug),
          p_beneficiary_mask: receiver.slice(-4).padStart(Math.min(8, receiver.length), "*"),
          p_payout_method: payoutMethod, p_reason: String(i.purpose || "ORBIT ETB payout").slice(0,160),
        });
        if (reserveError) return reply(409, { error: "santimpay_wallet_or_provider_float_unavailable", detail: reserveError.message, execution: "NOT_SUBMITTED" }, origin);
        const transferId = String(reserved.transfer_id);
        if (reserved.status === "paid") return reply(200, { ok: true, transfer_id: transferId, status: "paid", replay: true }, origin);
        if (["processing","submitted","needs_review"].includes(String(reserved.status))) {
          return reply(202, { ok: true, transfer_id: transferId, status: reserved.status, replay: true, reconcile_with_status_action: true }, origin);
        }
        const providerId = String(reserved.merchant_reference);
        const clientReference = String(Deno.env.get("SANTIMPAY_MERCHANT_ID")) + "-" + providerId;
        const { error: preSubmitError } = await admin.from("orbit_external_transfer_orders").update({
          provider_transaction_id: providerId, status: "submitted", submitted_at: new Date().toISOString(), updated_at: new Date().toISOString()
        }).eq("id", transferId).eq("owner_id", ownerId).eq("provider_code", "santimpay");
        if (preSubmitError) return reply(202, { ok: true, transfer_id: transferId, status: "needs_review",
          message: "Reservation exists; provider call withheld because submission reference could not be persisted." }, origin);
        const submitted = await createSantimPayPayout({
          id: providerId, clientReference, amountMinor, reason: String(i.purpose || "ORBIT ETB payout"),
          receiverAccountNumber: receiver, paymentMethod,
          bank: payoutMethod === "bank_account" ? String(b.bankSlug) : undefined,
          receiverPhoneNumber: payoutMethod === "bank_account" ? undefined : receiver,
          receiverName: String(b.name), notifyUrl: callbackUrl, sandbox: false,
        });
        const providerData = (submitted.data && typeof submitted.data === "object" ? submitted.data : submitted) as Record<string, unknown>;
        const providerReference = String(providerData.txnId || providerData.santimPayTxnId || providerData.id || "");
        await admin.from("orbit_external_transfer_orders").update({
          provider_reference: providerReference || null, status: "processing", updated_at: new Date().toISOString()
        }).eq("id", transferId).eq("owner_id", ownerId);
        return reply(202, { ok: true, provider_code: "santimpay", transfer_id: transferId, provider_reference: providerReference || null,
          status: "processing", message: "Request submitted; final status is confirmed by signed callback or status polling." }, origin);
      } catch (e) {
        await admin.from("orbit_external_transfer_orders").update({ status: "needs_review", failure_code: "SANTIMPAY_SUBMISSION_UNCERTAIN",
          failure_message: "Provider submission result uncertain; query status before any retry.", updated_at: new Date().toISOString() })
          .eq("owner_id", ownerId).eq("provider_code", "santimpay").eq("idempotency_key", idempotencyKey);
        return reply(202, { error: "santimpay_submission_uncertain", message: e instanceof Error ? e.message : "provider_error",
          execution: "RESERVED_OR_UNKNOWN", retry_with_same_idempotency_key: true }, origin);
      }
    }
    if (providerCode !== "chapa") return reply(422, { error: "unsupported_provider_code" }, origin);
    if (!productionSecretsReady()) return reply(503, { error: "chapa_live_credentials_not_configured", execution: "NOT_SUBMITTED" }, origin);

    const { data: aal, error: aalError } = await auth.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aalError || aal?.currentLevel !== "aal2") return reply(403, { error: "aal2_transaction_authentication_required", execution: "NOT_SUBMITTED" }, origin);

    const { data: routes, error: routeError } = await admin.from("orbit_payout_provider_routes")
      .select("*").eq("provider_code", "chapa").eq("environment", "production")
      .eq("source_country", "ET").eq("destination_country", "ET")
      .eq("source_currency", "ETB").eq("destination_currency", "ETB")
      .eq("payout_method", payoutMethod).limit(1);
    const route = routes?.[0] as Record<string, unknown> | undefined;
    if (routeError || !route || !routeReady(route)) return reply(409, {
      error: "chapa_production_route_not_approved", execution: "NOT_SUBMITTED",
      message: "The Chapa production route is disabled until contract, regulatory, compliance, security and settlement checks are approved."
    }, origin);
    if (route.min_amount_minor && amountMinor < Number(route.min_amount_minor)) return reply(422, { error: "below_route_minimum" }, origin);
    if (route.max_amount_minor && amountMinor > Number(route.max_amount_minor)) return reply(422, { error: "above_route_maximum" }, origin);

    try {
      const [balance, banks] = await Promise.all([getChapaEtbBalance(), getChapaPayoutBanks("ET")]);
      await syncChapaBalance(admin, ownerId, balance);
      if (balance.availableMinor < amountMinor) return reply(409, { error: "insufficient_chapa_available_balance",
        provider_available_minor: balance.availableMinor, requested_minor: amountMinor, execution: "NOT_SUBMITTED" }, origin);
      const bank = banks.find((x) => String(x.bank_slug || x.slug || "").toLowerCase() === String(b.bankSlug).toLowerCase());
      if (!bank || bank.is_active === false || bank.status === "disabled") return reply(422, { error: "unsupported_or_disabled_chapa_destination" }, origin);

      const { data: reserved, error: reserveError } = await admin.rpc("orbit_oupp_reserve_chapa_payout", {
        p_owner_id: ownerId, p_source_account_id: sourceAccountId, p_idempotency_key: idempotencyKey,
        p_amount_minor: amountMinor, p_bank_slug: String(b.bankSlug), p_beneficiary_name: String(b.name),
        p_beneficiary_mask: String(b.accountOrWalletRef).slice(-4).padStart(Math.min(8, String(b.accountOrWalletRef).length), "*"),
        p_payout_method: payoutMethod, p_reason: String(i.purpose || "ORBIT ETB payout").slice(0,255),
      });
      if (reserveError) {
        const msg = reserveError.message || "reservation_failed";
        return reply(409, { error: "wallet_or_verified_provider_float_unavailable", detail: msg, execution: "NOT_SUBMITTED" }, origin);
      }
      const transferId = String(reserved.transfer_id);
      if (reserved.status === "paid") return reply(200, { ok: true, transfer_id: transferId, status: "paid", replay: true }, origin);
      if (reserved.provider_reference && reserved.status === "processing") return reply(202, {
        ok: true, transfer_id: transferId, provider_reference: reserved.provider_reference, status: "processing", replay: true
      }, origin);

      const created = await createChapaPayout({
        amountMinor, currency: "ETB", merchantReference: String(reserved.merchant_reference),
        idempotencyKey, account: { accountNumber: String(b.accountOrWalletRef), accountName: String(b.name),
          bankSlug: String(b.bankSlug), bankName: typeof bank.bank_name === "string" ? bank.bank_name : undefined },
        reason: String(i.purpose || "ORBIT ETB payout").slice(0,255),
      });
      if (!created.accepted || !created.providerReference) {
        await admin.rpc("orbit_oupp_mark_chapa_submitted", { p_owner_id: ownerId, p_transfer_id: transferId,
          p_provider_reference: created.providerReference, p_provider_status: "UNKNOWN", p_provider_message: created.message });
        return reply(202, { ok: true, transfer_id: transferId, status: "needs_review", message: "Provider acceptance was not confirmed; reconciliation is required." }, origin);
      }
      await admin.rpc("orbit_oupp_mark_chapa_submitted", { p_owner_id: ownerId, p_transfer_id: transferId,
        p_provider_reference: created.providerReference, p_provider_status: created.status, p_provider_message: created.message });

      let verified;
      try { verified = await verifyChapaPayout(created.providerReference); }
      catch {
        return reply(202, { ok: true, transfer_id: transferId, provider_reference: created.providerReference,
          status: "processing", message: "Payout submitted; final status verification is pending." }, origin);
      }
      if (verified.status === "UNKNOWN") return reply(202, { ok: true, transfer_id: transferId,
        provider_reference: created.providerReference, status: "needs_review" }, origin);
      const evidence = await digest(verified.raw);
      const { data: finalState, error: finalError } = await admin.rpc("orbit_oupp_finalize_chapa_payout", {
        p_owner_id: ownerId, p_transfer_id: transferId, p_provider_reference: created.providerReference,
        p_provider_status: verified.status, p_evidence_digest: evidence,
      });
      if (finalError) return reply(202, { ok: true, transfer_id: transferId, provider_reference: created.providerReference,
        status: "needs_review", reconciliation_required: true }, origin);
      return reply(verified.status === "SUCCESS" ? 200 : 202, {
        ok: true, transfer_id: transferId, provider_reference: created.providerReference,
        status: finalState.status, settlement_journal_id: finalState.journal_id || null,
      }, origin);
    } catch (e) {
      return reply(202, { error: "payout_submission_or_verification_uncertain", message: e instanceof Error ? e.message : "provider_error",
        execution: "RESERVED_OR_UNKNOWN", retry_with_same_idempotency_key: true }, origin);
    }
  }

  if (body.action === "verify_payout") {
    const transferId = String(body.transferId || "");
    if (!UUID.test(transferId)) return reply(422, { error: "invalid_transfer_id" }, origin);
    if (!productionSecretsReady()) return reply(503, { error: "chapa_live_credentials_not_configured" }, origin);
    const { data: order, error: orderError } = await admin.from("orbit_external_transfer_orders")
      .select("id,owner_id,provider_reference,status,source_amount_minor,source_currency,merchant_reference")
      .eq("id", transferId).eq("owner_id", ownerId).eq("provider_code", "chapa").maybeSingle();
    if (orderError || !order || !order.provider_reference) return reply(404, { error: "payout_reference_not_found" }, origin);
    const verified = await verifyChapaPayout(order.provider_reference);
    if (verified.status === "UNKNOWN") return reply(202, { ok: true, transfer_id: transferId, status: "needs_review" }, origin);
    const { data: finalState, error: finalError } = await admin.rpc("orbit_oupp_finalize_chapa_payout", {
      p_owner_id: ownerId, p_transfer_id: transferId, p_provider_reference: order.provider_reference,
      p_provider_status: verified.status, p_evidence_digest: await digest(verified.raw),
    });
    if (finalError) return reply(202, { ok: true, transfer_id: transferId, status: "needs_review", reconciliation_required: true }, origin);
    return reply(verified.status === "SUCCESS" ? 200 : 202, { ok: true, transfer_id: transferId, status: finalState.status,
      settlement_journal_id: finalState.journal_id || null }, origin);
  }

  return reply(400, { error: "unsupported_action",
    supported_actions: ["capabilities", "validate_instruction", "chapa_balance", "payout_banks", "route_instruction", "verify_payout", "santimpay_status"] }, origin);
});
