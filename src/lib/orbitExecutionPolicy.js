/**
 * ORBIT Financial Execution Policy Kernel (OFEPK)
 *
 * Deterministic, fail-closed policy evaluation for cross-provider execution.
 * This kernel never authenticates to a provider, changes another wallet, or
 * declares funds settled. It produces a policy decision for an authorized
 * execution service to enforce.
 */

const ALLOWED_DECISIONS = new Set(["allow_quote", "allow_submit", "deny"]);
const REQUIRED_ROUTE_GATES = [
  "contract_status", "regulatory_status", "compliance_status",
  "settlement_status", "security_status"
];
const ACCEPTED = new Set(["verified", "approved", "active"]);

function deny(reason, details = {}) {
  return Object.freeze({ decision: "deny", reason, details: Object.freeze(details) });
}

function isSafeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i += 1) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

/**
 * Evaluate a request against a normalized route and current account snapshot.
 * Inputs must be fetched server-side; never trust client-supplied balances,
 * beneficiary verification, policy versions or route gate values.
 */
export function evaluateExecutionPolicy({
  phase,
  intent,
  route,
  account,
  beneficiary,
  capabilities = [],
  now = Date.now(),
  policyVersion = "1"
}) {
  if (!["quote", "submit"].includes(phase)) return deny("unsupported_execution_phase");
  if (!intent || !route || !account || !beneficiary) return deny("execution_context_incomplete");
  if (route.route_status !== "enabled" || route.environment !== "production") return deny("route_not_production_enabled");

  for (const gate of REQUIRED_ROUTE_GATES) {
    if (!ACCEPTED.has(String(route[gate] || "").toLowerCase())) return deny("route_gate_failed", { gate });
  }

  if (!Array.isArray(capabilities) || !capabilities.includes(phase)) {
    return deny("provider_capability_missing", { phase });
  }
  if (intent.sourceCurrency !== route.source_currency ||
      intent.destinationCurrency !== route.destination_currency ||
      intent.payoutMethod !== route.payout_method) return deny("route_corridor_mismatch");

  if (!Number.isSafeInteger(intent.amountMinor) || intent.amountMinor <= 0 ||
      !isSafeInteger(route.min_amount_minor) || !isSafeInteger(route.max_amount_minor) ||
      route.max_amount_minor < route.min_amount_minor ||
      intent.amountMinor < route.min_amount_minor || intent.amountMinor > route.max_amount_minor) {
    return deny("amount_outside_verified_route_limits");
  }

  if (!account.active || account.currency !== intent.sourceCurrency ||
      !Number.isSafeInteger(account.availableMinor) || account.availableMinor < intent.amountMinor) {
    return deny("insufficient_or_unavailable_source_funds");
  }
  if (!account.ledgerSnapshotId || account.balanceVerified !== true) {
    return deny("source_balance_not_independently_verified");
  }

  if (beneficiary.verified !== true || beneficiary.status !== "active" ||
      !beneficiary.providerToken || !constantTimeEqual(beneficiary.ownerUserId, intent.ownerUserId)) {
    return deny("beneficiary_not_verified_for_account_owner");
  }

  if (typeof intent.idempotencyKey !== "string" || intent.idempotencyKey.length < 20 ||
      intent.idempotencyKey.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(intent.idempotencyKey)) {
    return deny("idempotency_key_invalid");
  }

  if (phase === "submit") {
    const auth = intent.authorization;
    if (!auth || auth.confirmed !== true || auth.quoteId !== intent.quoteId ||
        auth.policyVersion !== policyVersion || auth.expiresAt <= now ||
        auth.ownerUserId !== intent.ownerUserId) {
      return deny("fresh_explicit_authorization_required");
    }
    if (!intent.quoteId || !intent.quoteFingerprint ||
        intent.quoteSourceAmountMinor !== intent.amountMinor ||
        intent.quoteSourceCurrency !== intent.sourceCurrency ||
        intent.quoteDestinationCurrency !== intent.destinationCurrency ||
        !Number.isSafeInteger(intent.quoteExpiresAt) || intent.quoteExpiresAt <= now) {
      return deny("quote_binding_invalid_or_expired");
    }
    if (intent.authorization.idempotencyKey !== intent.idempotencyKey) {
      return deny("authorization_idempotency_mismatch");
    }
    return Object.freeze({
      decision: "allow_submit",
      reason: "policy_checks_passed",
      policyVersion,
      requiresAtomicIdempotencyClaim: true,
      requiresPostProviderReconciliation: true,
      mayMarkSettled: false
    });
  }

  return Object.freeze({
    decision: "allow_quote",
    reason: "policy_checks_passed",
    policyVersion,
    requiresFreshAuthorizationBeforeSubmit: true,
    mayMarkSettled: false
  });
}

export function assertPolicyDecision(decision, expected) {
  if (!decision || !ALLOWED_DECISIONS.has(decision.decision) ||
      decision.decision !== expected || decision.mayMarkSettled === true) {
    throw new Error("execution_policy_decision_invalid");
  }
  return true;
}
