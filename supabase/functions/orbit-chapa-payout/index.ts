import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });


async function appendExecutionEvent(admin: any, input: {
  executionId: string; workerId: string; fencingToken: number;
  expectedState: string; nextState: string; eventId: string; payload?: Record<string, unknown>;
}) {
  const { data, error } = await admin.rpc("orbit_append_execution_event", {
    p_execution_id: input.executionId,
    p_worker_id: input.workerId,
    p_fencing_token: input.fencingToken,
    p_expected_state: input.expectedState,
    p_next_state: input.nextState,
    p_event_id: input.eventId,
    p_payload: input.payload || {}
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (row?.committed !== true) throw new Error("execution_transition_rejected:" + String(row?.reason || "unknown"));
  return row;
}

async function releaseExecutionLease(admin: any, executionId: string, workerId: string, fencingToken: number) {
  const { data, error } = await admin.rpc("orbit_release_execution_lease", {
    p_execution_id: executionId,
    p_worker_id: workerId,
    p_fencing_token: fencingToken
  });
  if (error) throw error;
  if (data !== true) throw new Error("execution_lease_release_rejected");
}

async function beginExecution(admin: any, ownerId: string, requestId: string) {
  const idempotencyKey = "orbit-redemption-" + requestId;
  const { data, error } = await admin.rpc("orbit_create_execution", {
    p_owner_id: ownerId,
    p_idempotency_key: idempotencyKey
  });
  if (error) throw error;
  const execution = Array.isArray(data) ? data[0] : data;
  if (!execution?.execution_id || execution.created !== true || execution.state !== "created") {
    return { conflict: true, executionId: execution?.execution_id || null, state: execution?.state || "unknown" };
  }

  const workerId = "chapa-payout:" + requestId;
  const { data: leaseData, error: leaseError } = await admin.rpc("orbit_claim_execution_lease", {
    p_execution_id: execution.execution_id,
    p_worker_id: workerId,
    p_lease_ms: 60000
  });
  if (leaseError) throw leaseError;
  const lease = Array.isArray(leaseData) ? leaseData[0] : leaseData;
  if (lease?.acquired !== true || lease?.fencing_token == null) {
    throw new Error("execution_lease_unavailable");
  }
  const fencingToken = Number(lease.fencing_token);
  await appendExecutionEvent(admin, {
    executionId: execution.execution_id, workerId, fencingToken,
    expectedState: "created", nextState: "quoted",
    eventId: requestId + ":quote",
    payload: { provider: "chapa", currency: "ETB" }
  });
  await appendExecutionEvent(admin, {
    executionId: execution.execution_id, workerId, fencingToken,
    expectedState: "quoted", nextState: "authorized",
    eventId: requestId + ":authorize",
    payload: { authorization: "treasury-approved-redemption" }
  });
  await appendExecutionEvent(admin, {
    executionId: execution.execution_id, workerId, fencingToken,
    expectedState: "authorized", nextState: "submitting",
    eventId: requestId + ":submit",
    payload: { provider: "chapa" }
  });
  return { conflict: false, executionId: execution.execution_id, workerId, fencingToken };
}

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
        .select("id,owner_id,amount_minor,currency_code,destination_country,payout_method,beneficiary_reference,status,provider_route_id")
        .eq("id", requestId).single();
      if (readError || !redemption) return json({ error: "Redemption request not found." }, 404);
      if (redemption.status !== "approved_for_settlement") return json({ error: "Only treasury-approved requests can be submitted." }, 409);
      if (!["ETB","ORB"].includes(redemption.currency_code) || redemption.destination_country !== "ET" ||
          !["mobile_money","bank_transfer"].includes(redemption.payout_method)) {
        return json({ error: "This adapter supports ETB-funded payouts to Ethiopian bank or mobile-money destinations only." }, 422);
      }
      let amountMinor = Number(redemption.amount_minor);
      if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) return json({ error: "Payout amount must be positive and safely representable." }, 422);
      if (redemption.currency_code === "ORB") {
        const { data: capacity, error: capacityError } = await admin.from("orbit_rolling_redemption_capacity_v")
          .select("verified_etb,max_fundable_orb_units,partial_redemption_enabled,redemption_reference_rate,redemption_reference_status")
          .eq("currency_code","ORB").maybeSingle();
        if (capacityError || !capacity || capacity.partial_redemption_enabled !== true ||
            capacity.redemption_reference_status !== "verified") {
          return json({ error: "ORB redemption is not executable: verified reserves, a verified rate, qualified route and independent signer are required." }, 409);
        }
        const orbUnits = amountMinor / 100;
        const fundableOrb = Number(capacity.max_fundable_orb_units);
        const rate = Number(capacity.redemption_reference_rate);
        if (!Number.isFinite(fundableOrb) || orbUnits > fundableOrb || !Number.isFinite(rate) || rate <= 0) {
          return json({ error: "ORB request exceeds verified fundable capacity or has no executable rate." }, 409);
        }
        amountMinor = Math.round(amountMinor * rate);
      }
      if (!Number.isSafeInteger(amountMinor) || amountMinor < 100) return json({ error: "Converted ETB payout must be at least 100 minor units and safely representable." }, 422);

      let routeQuery = admin.from("orbit_payout_provider_routes")
        .select("id,provider_code,environment,route_status,contract_status,regulatory_status,compliance_status,settlement_status,security_status,source_country,destination_country,source_currency,payout_method");
      if (redemption.provider_route_id) {
        routeQuery = routeQuery.eq("id", redemption.provider_route_id);
      } else {
        routeQuery = routeQuery.eq("provider_code","chapa").eq("environment","production")
          .eq("source_currency","ETB").eq("destination_country",redemption.destination_country)
          .eq("payout_method",redemption.payout_method);
      }
      const { data: route, error: routeError } = await routeQuery.maybeSingle();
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
      const execution = await beginExecution(admin, redemption.owner_id, requestId);
      if (execution.conflict) {
        return json({ error: "This redemption already has a durable execution record; inspect its existing state rather than creating another payout.", execution_id: execution.executionId, execution_state: execution.state }, 409);
      }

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
      if (insertError || !attempt) {
        await appendExecutionEvent(admin, {
          executionId: execution.executionId, workerId: execution.workerId, fencingToken: execution.fencingToken,
          expectedState: "submitting", nextState: "failed",
          eventId: requestId + ":attempt-reservation-failed",
          payload: { provider: "chapa", reason: "attempt_reservation_failed" }
        });
        await releaseExecutionLease(admin, execution.executionId, execution.workerId, execution.fencingToken);
        return json({ error: "Could not reserve the unique payout attempt.", detail: insertError?.message }, 409);
      }

      let response: Response;
      let result: any;
      try {
        response = await fetch("https://api.chapa.global/v2/payouts", {
          method: "POST",
          headers: { Authorization: "Bearer " + chapaKey, "Idempotency-Key": idempotencyKey, "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        result = await response.json().catch(() => ({}));
      } catch (_networkError) {
        await appendExecutionEvent(admin, {
          executionId: execution.executionId, workerId: execution.workerId, fencingToken: execution.fencingToken,
          expectedState: "submitting", nextState: "unknown",
          eventId: requestId + ":unknown",
          payload: { provider: "chapa", reason: "network_outcome_ambiguous" }
        });
        await releaseExecutionLease(admin, execution.executionId, execution.workerId, execution.fencingToken);
        return json({ error: "Payout submission outcome is unknown. The existing provider request must be reconciled; ORBIT will not submit it again.", execution_id: execution.executionId }, 202);
      }
      const providerRef = result?.data?.chapa_reference;
      const status = String(result?.data?.status || "").toUpperCase();
      if (!response.ok || result?.status !== "success" || typeof providerRef !== "string") {
        await admin.from("orbit_payout_execution_attempts").update({
          status: "failed", provider_message: String(result?.message || "Chapa payout creation failed").slice(0, 500),
          response_payload: result, updated_at: new Date().toISOString()
        }).eq("id", attempt.id);
        await appendExecutionEvent(admin, {
          executionId: execution.executionId, workerId: execution.workerId, fencingToken: execution.fencingToken,
          expectedState: "submitting", nextState: "failed",
          eventId: requestId + ":failed",
          payload: { provider: "chapa", provider_status: status || "REJECTED" }
        });
        await releaseExecutionLease(admin, execution.executionId, execution.workerId, execution.fencingToken);
        return json({ error: "Chapa did not accept the payout.", provider: result }, 502);
      }
      const { error: attemptUpdateError } = await admin.from("orbit_payout_execution_attempts").update({
        status: status === "SUCCESS" ? "provider_success" : "pending",
        provider_reference: providerRef, provider_message: String(result?.message || "").slice(0, 500),
        response_payload: result, submitted_at: new Date().toISOString(), updated_at: new Date().toISOString()
      }).eq("id", attempt.id);
      if (attemptUpdateError) {
        await appendExecutionEvent(admin, {
          executionId: execution.executionId, workerId: execution.workerId, fencingToken: execution.fencingToken,
          expectedState: "submitting", nextState: "unknown",
          eventId: requestId + ":attempt-update-unknown",
          payload: { provider: "chapa", provider_reference: providerRef, reason: "local_attempt_update_failed" }
        });
        await releaseExecutionLease(admin, execution.executionId, execution.workerId, execution.fencingToken);
        return json({ error: "Provider accepted the request but local recording failed. Reconcile this exact provider reference; do not resubmit.", provider_reference: providerRef, execution_id: execution.executionId }, 202);
      }
      await appendExecutionEvent(admin, {
        executionId: execution.executionId, workerId: execution.workerId, fencingToken: execution.fencingToken,
        expectedState: "submitting", nextState: "submitted_pending_verification",
        eventId: requestId + ":submitted",
        payload: { provider: "chapa", provider_reference: providerRef, provider_status: status || "PENDING" }
      });
      await releaseExecutionLease(admin, execution.executionId, execution.workerId, execution.fencingToken);
      return json({ attempt_id: attempt.id, execution_id: execution.executionId, provider_reference: providerRef, status: status || "PENDING",
        message: "Payout request accepted. This is not proof of settlement; independent settlement evidence is still required." }, 202);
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
      const { data: executionRow, error: executionReadError } = await admin.from("orbit_execution_coordinations")
        .select("execution_id,state").eq("idempotency_key", "orbit-redemption-" + requestId).maybeSingle();
      if (executionReadError || !executionRow) return json({ error: "Durable execution record unavailable; provider result requires manual reconciliation." }, 503);
      const workerId = "chapa-verify:" + requestId;
      const { data: leaseData, error: leaseError } = await admin.rpc("orbit_claim_execution_lease", {
        p_execution_id: executionRow.execution_id, p_worker_id: workerId, p_lease_ms: 30000
      });
      if (leaseError) throw leaseError;
      const lease = Array.isArray(leaseData) ? leaseData[0] : leaseData;
      if (lease?.acquired !== true || lease?.fencing_token == null) {
        return json({ error: "Execution is currently being processed; retry verification later.", execution_id: executionRow.execution_id }, 409);
      }
      const fencingToken = Number(lease.fencing_token);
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
      let executionState = String(executionRow.state);
      if (nextStatus === "provider_success") {
        if (executionState === "unknown" || executionState === "submitting") {
          const priorState = executionState;
          await appendExecutionEvent(admin, {
            executionId: executionRow.execution_id, workerId, fencingToken,
            expectedState: priorState, nextState: "submitted_pending_verification",
            eventId: requestId + ":verified-submitted:" + crypto.randomUUID(),
            payload: { provider: "chapa", provider_reference: attempt.provider_reference, provider_status: providerStatus }
          });
          executionState = "submitted_pending_verification";
        }
        if (executionState === "submitted_pending_verification") {
          await appendExecutionEvent(admin, {
            executionId: executionRow.execution_id, workerId, fencingToken,
            expectedState: "submitted_pending_verification", nextState: "proof_pending",
            eventId: requestId + ":proof-pending:" + crypto.randomUUID(),
            payload: { provider: "chapa", provider_reference: attempt.provider_reference, provider_status: providerStatus }
          });
          executionState = "proof_pending";
        }
      } else if (nextStatus === "failed" || nextStatus === "reversed") {
        if (executionState === "unknown" || executionState === "submitting" || executionState === "submitted_pending_verification") {
          await appendExecutionEvent(admin, {
            executionId: executionRow.execution_id, workerId, fencingToken,
            expectedState: executionState, nextState: "failed",
            eventId: requestId + ":verified-failed:" + crypto.randomUUID(),
            payload: { provider: "chapa", provider_reference: attempt.provider_reference, provider_status: providerStatus }
          });
          executionState = "failed";
        }
      }
      await releaseExecutionLease(admin, executionRow.execution_id, workerId, fencingToken);
      return json({ provider_reference: attempt.provider_reference, execution_id: executionRow.execution_id,
        status: providerStatus || "PENDING", orbit_status: nextStatus, execution_state: executionState,
        message: executionState === "proof_pending"
          ? "Provider reports success. Independent settlement proof is still required; no ORBIT ledger posting has occurred."
          : "Provider status recorded. No wallet ledger entry was posted." });
    }
    return json({ error: "action must be submit or verify" }, 400);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Payout operation failed." }, 500);
  }
});
