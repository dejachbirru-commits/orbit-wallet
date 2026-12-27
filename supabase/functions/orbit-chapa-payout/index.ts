import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST required" }, 405);
  const expected = Deno.env.get("ORBIT_TREASURY_EXECUTION_SECRET");
  const supplied = req.headers.get("x-orbit-treasury-key");
  const suppliedBytes = new TextEncoder().encode(supplied || "");
  const expectedBytes = new TextEncoder().encode(expected || "");
  let mismatch = suppliedBytes.length ^ expectedBytes.length;
  for (let i = 0; i < Math.max(suppliedBytes.length, expectedBytes.length); i++) {
    mismatch |= (suppliedBytes[i] || 0) ^ (expectedBytes[i] || 0);
  }
  if (!expected || !supplied || mismatch !== 0) {
    return json({ error: "Treasury execution authentication failed." }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const chapaKey = Deno.env.get("CHAPA_SECRET_KEY");
  if (!supabaseUrl || !serviceKey || !chapaKey) return json({ error: "Treasury or Chapa server configuration is incomplete." }, 503);

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const body = await req.json();
    const action = body?.action;
    const requestId = body?.redemption_request_id;
    if (typeof requestId !== "string" || !/^[0-9a-f-]{36}$/i.test(requestId)) return json({ error: "Valid redemption_request_id required." }, 400);

    if (action === "submit") {
      const { data: redemption, error: readError } = await admin.from("orbit_redemption_requests")
        .select("id,amount_minor,currency_code,destination_country,payout_method,beneficiary_reference,status,provider_route_id")
        .eq("id", requestId).single();
      if (readError || !redemption) return json({ error: "Redemption request not found." }, 404);
      if (redemption.status !== "approved_for_settlement") return json({ error: "Only treasury-approved requests can be submitted." }, 409);
      if (redemption.currency_code !== "ETB" || redemption.destination_country !== "ET" ||
          !["mobile_money","bank_transfer"].includes(redemption.payout_method)) {
        return json({ error: "This adapter currently supports ETB payouts to Ethiopian bank or mobile-money destinations only." }, 422);
      }
      const amountMinor = Number(redemption.amount_minor);
      if (!Number.isSafeInteger(amountMinor) || amountMinor < 100) return json({ error: "Payout amount must be at least 100 minor units and safely representable." }, 422);

      const { data: route, error: routeError } = await admin.from("orbit_payout_provider_routes")
        .select("id,provider_code,environment,route_status,contract_status,regulatory_status,compliance_status,settlement_status,security_status,source_country,destination_country,source_currency,payout_method")
        .eq("id", redemption.provider_route_id).single();
      if (routeError || !route || route.provider_code !== "chapa" || route.environment !== "production" ||
          route.route_status !== "enabled" || route.contract_status !== "active" || route.regulatory_status !== "approved" ||
          route.compliance_status !== "approved" || route.settlement_status !== "verified" || route.security_status !== "approved" ||
          route.source_country !== "ET" || route.destination_country !== "ET" || route.source_currency !== "ETB" ||
          route.payout_method !== redemption.payout_method) {
        return json({ error: "No fully verified production Chapa route is configured for this request." }, 409);
      }

      const idempotencyKey = "orbit-redemption-" + requestId;
      const merchantReference = "OR" + requestId.replaceAll("-", "").slice(0, 18);
      const { data: existing } = await admin.from("orbit_payout_execution_attempts")
        .select("id,status,provider_reference").eq("redemption_request_id", requestId).maybeSingle();
      if (existing) return json({ error: "A payout attempt already exists; verify its existing provider reference instead of resubmitting.", attempt: existing }, 409);

      const payload = {
        amount: amountMinor,
        currency: "ETB",
        merchant_reference: merchantReference,
        account_reference: redemption.beneficiary_reference,
        reason: "ORBIT member redemption",
        meta: { orbit_redemption_request_id: requestId }
      };
      const { data: attempt, error: insertError } = await admin.from("orbit_payout_execution_attempts").insert({
        redemption_request_id: requestId, provider_code: "chapa", idempotency_key: idempotencyKey,
        merchant_reference: merchantReference, amount_minor: amountMinor, currency_code: "ETB",
        status: "created", request_payload: { ...payload, account_reference: "[stored provider reference]" }
      }).select("id").single();
      if (insertError || !attempt) return json({ error: "Could not reserve the unique payout attempt.", detail: insertError?.message }, 409);

      const response = await fetch("https://api.chapa.global/v2/payouts", {
        method: "POST",
        headers: { Authorization: "Bearer " + chapaKey, "Idempotency-Key": idempotencyKey, "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const result = await response.json().catch(() => ({}));
      const providerRef = result?.data?.chapa_reference;
      const status = String(result?.data?.status || "").toUpperCase();
      if (!response.ok || result?.status !== "success" || typeof providerRef !== "string") {
        await admin.from("orbit_payout_execution_attempts").update({
          status: "failed", provider_message: String(result?.message || "Chapa payout creation failed").slice(0, 500),
          response_payload: result, updated_at: new Date().toISOString()
        }).eq("id", attempt.id);
        return json({ error: "Chapa did not accept the payout.", provider: result }, 502);
      }
      await admin.from("orbit_payout_execution_attempts").update({
        status: status === "SUCCESS" ? "provider_success" : "pending",
        provider_reference: providerRef, provider_message: String(result?.message || "").slice(0, 500),
        response_payload: result, submitted_at: new Date().toISOString(), updated_at: new Date().toISOString()
      }).eq("id", attempt.id);
      return json({ attempt_id: attempt.id, provider_reference: providerRef, status: status || "PENDING",
        message: "Payout request accepted. This is not proof of settlement; verify the provider status before reconciliation." }, 202);
    }

    if (action === "verify") {
      const { data: attempt, error } = await admin.from("orbit_payout_execution_attempts")
        .select("id,status,provider_reference,redemption_request_id").eq("redemption_request_id", requestId).single();
      if (error || !attempt || !attempt.provider_reference) return json({ error: "Submitted payout attempt not found." }, 404);
      const response = await fetch("https://api.chapa.global/v2/payouts/" + encodeURIComponent(attempt.provider_reference) + "/verify", {
        headers: { Authorization: "Bearer " + chapaKey }
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result?.status !== "success") return json({ error: "Provider verification did not complete.", provider: result }, 502);
      const providerStatus = String(result?.data?.status || "").toUpperCase();
      const mapping: Record<string,string> = {
        SUCCESS: "provider_success", FAILED: "failed", REVERSED: "reversed", BLOCKED: "blocked",
        AUTH_NEEDED: "auth_needed", OTP_NEEDED: "otp_needed", PENDING: "pending"
      };
      const nextStatus = mapping[providerStatus] || "pending";
      const { error: updateError } = await admin.from("orbit_payout_execution_attempts").update({
        status: nextStatus, provider_message: String(result?.message || "").slice(0, 500),
        response_payload: result, verified_at: new Date().toISOString(), updated_at: new Date().toISOString()
      }).eq("id", attempt.id);
      if (updateError) throw updateError;
      return json({ provider_reference: attempt.provider_reference, status: providerStatus || "PENDING",
        orbit_status: nextStatus,
        message: nextStatus === "provider_success"
          ? "Provider reports success. ORBIT redemption remains unsettled until treasury reconciliation posts the corresponding ledger entry."
          : "Provider status recorded. No wallet ledger entry was posted." });
    }
    return json({ error: "action must be submit or verify" }, 400);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Payout operation failed." }, 500);
  }
});
