/**
 * ORBIT provider-neutral external transfer core.
 * This module orchestrates adapters; it does not itself move money.
 * A provider adapter must implement quote(), submit(), and verify().
 */
const VERIFIED = new Set(["verified", "approved", "active"]);

export function assertEligibleRoute(route) {
  if (!route || route.route_status !== "enabled") throw new Error("route_not_enabled");
  for (const key of ["contract_status", "regulatory_status", "compliance_status", "settlement_status", "security_status"]) {
    if (!VERIFIED.has(String(route[key] || "").toLowerCase())) throw new Error(`route_gate_failed:${key}`);
  }
  if (route.environment !== "production") throw new Error("production_route_required");
  if (!route.provider_code || !route.source_currency || !route.destination_currency) throw new Error("route_definition_incomplete");
  return true;
}

export function validateTransferIntent(intent, route) {
  assertEligibleRoute(route);
  if (!Number.isSafeInteger(intent?.amountMinor) || intent.amountMinor <= 0) throw new Error("invalid_amount_minor");
  if (intent.sourceCurrency !== route.source_currency || intent.destinationCurrency !== route.destination_currency) throw new Error("currency_corridor_mismatch");
  if (intent.payoutMethod !== route.payout_method) throw new Error("payout_method_mismatch");
  if (intent.amountMinor < Number(route.min_amount_minor) || intent.amountMinor > Number(route.max_amount_minor)) throw new Error("amount_outside_route_limits");
  if (!intent.beneficiary?.token || intent.beneficiary.verified !== true) throw new Error("verified_beneficiary_required");
  if (!intent.idempotencyKey || typeof intent.idempotencyKey !== "string" || intent.idempotencyKey.length < 16) throw new Error("strong_idempotency_key_required");
  return true;
}

export function createProviderRegistry(adapters = []) {
  const registry = new Map();
  for (const adapter of adapters) {
    if (!adapter?.providerCode || typeof adapter.quote !== "function" || typeof adapter.submit !== "function" || typeof adapter.verify !== "function") {
      throw new Error("invalid_provider_adapter");
    }
    if (registry.has(adapter.providerCode)) throw new Error("duplicate_provider_adapter");
    registry.set(adapter.providerCode, adapter);
  }
  return Object.freeze({
    get(providerCode) { return registry.get(providerCode) || null; },
    list() { return [...registry.keys()]; }
  });
}

export async function createTransferQuote({ registry, route, intent, now = Date.now() }) {
  validateTransferIntent(intent, route);
  const adapter = registry.get(route.provider_code);
  if (!adapter) throw new Error("provider_adapter_not_installed");
  const quote = await adapter.quote({ route, intent });
  if (!quote || !quote.quoteId || !Number.isSafeInteger(quote.destinationAmountMinor) || quote.destinationAmountMinor <= 0 ||
      !Number.isSafeInteger(quote.feeAmountMinor) || quote.feeAmountMinor < 0 ||
      !Number.isFinite(quote.expiresAt) || quote.expiresAt <= now) throw new Error("provider_quote_invalid");
  if (quote.sourceAmountMinor !== intent.amountMinor || quote.sourceCurrency !== intent.sourceCurrency ||
      quote.destinationCurrency !== intent.destinationCurrency) throw new Error("provider_quote_mismatch");
  return Object.freeze({ ...quote, providerCode: route.provider_code, routeId: route.id, idempotencyKey: intent.idempotencyKey });
}

export async function submitQuotedTransfer({ registry, route, intent, quote, authorization, now = Date.now() }) {
  validateTransferIntent(intent, route);
  if (!authorization || authorization.confirmed !== true || authorization.quoteId !== quote?.quoteId ||
      authorization.idempotencyKey !== intent.idempotencyKey) throw new Error("explicit_quote_authorization_required");
  if (quote.providerCode !== route.provider_code || quote.routeId !== route.id ||
      quote.idempotencyKey !== intent.idempotencyKey || quote.sourceAmountMinor !== intent.amountMinor ||
      quote.sourceCurrency !== intent.sourceCurrency || quote.destinationCurrency !== intent.destinationCurrency ||
      quote.expiresAt <= now) throw new Error("quote_expired_or_mismatched");
  const adapter = registry.get(route.provider_code);
  if (!adapter) throw new Error("provider_adapter_not_installed");
  const result = await adapter.submit({ route, intent, quote, idempotencyKey: intent.idempotencyKey });
  if (!result || typeof result.providerReference !== "string" || !result.providerReference ||
      !["accepted", "pending", "failed"].includes(result.status)) throw new Error("provider_submission_response_invalid");
  return Object.freeze({
    providerCode: route.provider_code,
    providerReference: result.providerReference,
    status: result.status === "failed" ? "failed" : "submitted_pending_verification",
    settled: false
  });
}

export async function verifyProviderTransfer({ registry, providerCode, providerReference }) {
  const adapter = registry.get(providerCode);
  if (!adapter) throw new Error("provider_adapter_not_installed");
  if (!providerReference) throw new Error("provider_reference_required");
  const result = await adapter.verify({ providerReference });
  const allowed = new Set(["pending", "succeeded", "failed", "reversed", "unknown"]);
  const status = allowed.has(result?.status) ? result.status : "unknown";
  return Object.freeze({
    providerCode,
    providerReference,
    status,
    settled: false,
    requiresReconciliation: status === "succeeded"
  });
}
