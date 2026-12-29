import test from "node:test";
import assert from "node:assert/strict";
import { assertEligibleRoute, validateTransferIntent, createProviderRegistry, createTransferQuote, submitQuotedTransfer, verifyProviderTransfer } from "../src/lib/orbitTransferEngine.js";

const route = {
  id: "route-1", provider_code: "mock", environment: "production", route_status: "enabled",
  contract_status: "verified", regulatory_status: "verified", compliance_status: "verified",
  settlement_status: "verified", security_status: "verified", source_currency: "ETB",
  destination_currency: "ETB", payout_method: "mobile_money", min_amount_minor: 100, max_amount_minor: 1000000
};
const intent = {
  amountMinor: 25000, sourceCurrency: "ETB", destinationCurrency: "ETB", payoutMethod: "mobile_money",
  beneficiary: { token: "provider-token", verified: true }, idempotencyKey: "orbit-test-key-0001"
};
const adapter = {
  providerCode: "mock",
  async quote() { return { quoteId: "q-1", sourceAmountMinor: 25000, destinationAmountMinor: 24500, feeAmountMinor: 500, sourceCurrency: "ETB", destinationCurrency: "ETB", expiresAt: 9999999999999 }; },
  async submit() { return { providerReference: "provider-ref-1", status: "accepted" }; },
  async verify() { return { status: "succeeded" }; }
};

test("rejects a route with an incomplete compliance gate", () => {
  assert.throws(() => assertEligibleRoute({ ...route, compliance_status: "pending" }), /route_gate_failed/);
});
test("rejects an unverified beneficiary", () => {
  assert.throws(() => validateTransferIntent({ ...intent, beneficiary: { token: "x", verified: false } }, route), /verified_beneficiary_required/);
});
test("quote, submit and verify use one provider-neutral contract", async () => {
  const registry = createProviderRegistry([adapter]);
  const quote = await createTransferQuote({ registry, route, intent, now: 1000 });
  const submitted = await submitQuotedTransfer({
    registry, route, intent, quote,
    authorization: { confirmed: true, quoteId: quote.quoteId, idempotencyKey: intent.idempotencyKey },
    now: 1001
  });
  assert.equal(submitted.status, "submitted_pending_verification");
  assert.equal(submitted.settled, false);
  const verified = await verifyProviderTransfer({ registry, providerCode: "mock", providerReference: submitted.providerReference });
  assert.equal(verified.status, "succeeded");
  assert.equal(verified.requiresReconciliation, true);
  assert.equal(verified.settled, false);
});
test("rejects submission without exact user quote authorization", async () => {
  const registry = createProviderRegistry([adapter]);
  const quote = await createTransferQuote({ registry, route, intent, now: 1000 });
  await assert.rejects(() => submitQuotedTransfer({ registry, route, intent, quote, authorization: { confirmed: false }, now: 1001 }), /explicit_quote_authorization_required/);
});
test("does not silently accept expired quotes", async () => {
  const registry = createProviderRegistry([adapter]);
  const quote = await createTransferQuote({ registry, route, intent, now: 1000 });
  await assert.rejects(() => submitQuotedTransfer({
    registry, route, intent, quote,
    authorization: { confirmed: true, quoteId: quote.quoteId, idempotencyKey: intent.idempotencyKey },
    now: quote.expiresAt + 1
  }), /quote_expired_or_mismatched/);
});
