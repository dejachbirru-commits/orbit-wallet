/**
 * ORBIT Adaptive Enablement Engine (OAEE)
 *
 * Continuously aligns ORBIT payment routes with each provider's real,
 * currently observable capabilities. It can self-configure ORBIT-owned
 * adapters and automatically activate a route once all machine-verifiable
 * prerequisites are satisfied. It never fabricates provider authority,
 * credentials, liquidity, compliance status, or settlement evidence.
 */

export const OAEE_VERSION = "1.0.0" as const;

export type EnablementState =
  | "SELF_CONFIGURE"
  | "RUN_CONFORMANCE"
  | "WAIT_PROVIDER_CAPABILITY"
  | "WAIT_CREDENTIALS"
  | "WAIT_LIQUIDITY"
  | "WAIT_SETTLEMENT_PROOF"
  | "READY_TO_ENABLE"
  | "ENABLED"
  | "SUSPEND_AND_RECHECK";

export type PaymentRail = "bank_account" | "mobile_wallet" | "card_payout" | "cross_border";

export interface RouteEvidence {
  providerCode: string;
  rail: PaymentRail;
  environment: "sandbox" | "production";
  providerApiReachable: boolean;
  providerPayoutCapabilityActive: boolean;
  credentialsValid: boolean;
  callbackSignatureVerified: boolean;
  statusPollingVerified: boolean;
  conformancePassed: boolean;
  contractVerified: boolean;
  regulatoryVerified: boolean;
  complianceVerified: boolean;
  securityVerified: boolean;
  staticEgressVerified: boolean;
  providerAvailableMinor: string;
  clearingLedgerAvailableMinor: string;
  pendingReservationsMinor: string;
  liquidityObservedAt: string;
  settlementProofVerified: boolean;
  evidenceObservedAt: string;
  routeCurrentlyEnabled: boolean;
}

export interface EnablementDecision {
  providerCode: string;
  rail: PaymentRail;
  state: EnablementState;
  mayEnableAutomatically: boolean;
  reasons: string[];
  actions: string[];
  checkedAt: string;
}

const nonNegativeInteger = (v: string): bigint | null =>
  /^(0|[1-9][0-9]*)$/.test(v) ? BigInt(v) : null;

const fresh = (value: string, now: number, maxAgeMs: number): boolean => {
  const t = Date.parse(value);
  return Number.isFinite(t) && t <= now + 30_000 && now - t <= maxAgeMs;
};

/**
 * Evaluate one production route. Missing evidence is treated as false.
 * Liquidity must cover pending reservations and be present in both provider
 * available balance and ORBIT's reconciled clearing ledger.
 */
export function evaluateRouteEnablement(
  e: RouteEvidence,
  now = Date.now(),
): EnablementDecision {
  const reasons: string[] = [];
  const actions: string[] = [];
  const provider = e.providerCode.toLowerCase();

  if (e.environment !== "production") reasons.push("production_environment_required");
  if (!e.providerApiReachable) actions.push("probe_provider_api_and_refresh_capabilities");
  if (!e.credentialsValid) actions.push("validate_provider_credentials_in_secret_store");
  if (!e.providerPayoutCapabilityActive) reasons.push("provider_payout_capability_not_active");
  if (!e.contractVerified) reasons.push("provider_contract_not_verified");
  if (!e.regulatoryVerified) reasons.push("regulatory_evidence_not_verified");
  if (!e.complianceVerified) reasons.push("compliance_evidence_not_verified");
  if (!e.securityVerified) actions.push("run_security_and_callback_signature_conformance");
  if (!e.staticEgressVerified) actions.push("verify_registered_static_egress_when_provider_requires_allowlisting");
  if (!e.callbackSignatureVerified) actions.push("register_callback_and_verify_signed_callback");
  if (!e.statusPollingVerified) actions.push("run_status_polling_and_recovery_conformance");
  if (!e.conformancePassed) actions.push("run_adapter_conformance_suite");
  if (!fresh(e.evidenceObservedAt, now, 15 * 60_000)) reasons.push("route_evidence_stale");
  if (!fresh(e.liquidityObservedAt, now, 5 * 60_000)) reasons.push("provider_liquidity_snapshot_stale");
  if (!e.settlementProofVerified) reasons.push("independent_settlement_proof_not_verified");

  const providerAvailable = nonNegativeInteger(e.providerAvailableMinor);
  const clearingAvailable = nonNegativeInteger(e.clearingLedgerAvailableMinor);
  const pending = nonNegativeInteger(e.pendingReservationsMinor);
  if (providerAvailable === null || clearingAvailable === null || pending === null) {
    reasons.push("invalid_liquidity_amount_format");
  } else {
    if (providerAvailable < pending) reasons.push("provider_float_below_pending_reservations");
    if (clearingAvailable < pending) reasons.push("clearing_float_below_pending_reservations");
    if (providerAvailable - pending <= 0n || clearingAvailable - pending <= 0n) {
      reasons.push("no_reconciled_spendable_provider_float");
    }
  }

  const capabilityMissing = reasons.includes("provider_payout_capability_not_active");
  const credentialsMissing = actions.includes("validate_provider_credentials_in_secret_store");
  const liquidityMissing = reasons.some(x => x.includes("liquidity") || x.includes("float"));
  const settlementMissing = reasons.includes("independent_settlement_proof_not_verified");

  let state: EnablementState;
  if (e.routeCurrentlyEnabled && reasons.length > 0) {
    state = "SUSPEND_AND_RECHECK";
    actions.unshift("disable_new_submissions_and_reconcile_in_flight_orders");
  } else if (e.routeCurrentlyEnabled) {
    state = "ENABLED";
  } else if (capabilityMissing) {
    state = "WAIT_PROVIDER_CAPABILITY";
  } else if (credentialsMissing) {
    state = "WAIT_CREDENTIALS";
  } else if (liquidityMissing) {
    state = "WAIT_LIQUIDITY";
  } else if (settlementMissing) {
    state = "WAIT_SETTLEMENT_PROOF";
  } else if (reasons.length === 0 && actions.length === 0) {
    state = "READY_TO_ENABLE";
  } else {
    state = "RUN_CONFORMANCE";
  }

  if (actions.length === 0 && state === "READY_TO_ENABLE") {
    actions.push("atomically_enable_route_after_persisting_evidence_digest");
  }
  if (provider === "santimpay" && !e.staticEgressVerified) {
    actions.push("do_not_submit_payout_without_registered_static_egress");
  }

  return {
    providerCode: e.providerCode,
    rail: e.rail,
    state,
    mayEnableAutomatically: state === "READY_TO_ENABLE",
    reasons,
    actions: [...new Set(actions)],
    checkedAt: new Date(now).toISOString(),
  };
}

/** Selects only routes already eligible; no fallback can bypass route policy. */
export function rankEligibleRoutes(
  decisions: EnablementDecision[],
): EnablementDecision[] {
  return decisions
    .filter(d => d.state === "READY_TO_ENABLE" || d.state === "ENABLED")
    .sort((a, b) => a.providerCode.localeCompare(b.providerCode));
}

/**
 * Fail-closed execution gate. Call immediately before reserving funds and
 * again before provider submission. A stale or changed capability snapshot
 * invalidates the earlier decision.
 */
export function assertRouteMayExecute(
  decision: EnablementDecision,
): void {
  if (decision.state !== "ENABLED" && decision.state !== "READY_TO_ENABLE") {
    throw new Error(`oaee_route_not_execution_ready:${decision.providerCode}:${decision.state}`);
  }
}
