import test from "node:test";
import assert from "node:assert/strict";
import { createProviderRegistry } from "../src/lib/orbitTransferEngine.js";
import { collectProviderQuotes, reconcileProviderExecution, verifySettlementForLedger } from "../src/lib/orbitMultiProviderOrchestrator.js";

const route = (provider_code) => ({
  id: provider_code, provider_code, route_status: "enabled", environment: "production",
  contract_status: "verified", regulatory_status: "verified", compliance_status: "verified",
  settlement_status: "verified", security_status: "verified", source_currency: "ETB",
  destination_currency: "ETB", payout_method: "mobile_money", min_amount_minor: 1, max_amount_minor: 100000
});
const intent = { amountMinor: 1000, sourceCurrency: "ETB", destinationCurrency: "ETB",
  payoutMethod: "mobile_money", beneficiary: { token: "opaque", verified: true }, idempotencyKey: "orbit-idempotency-key-0001" };

test("fans out quotes and ranks only valid provider responses", async () => {
  const registry = createProviderRegistry([
    { providerCode: "p1", quote: async () => ({ quoteId:"q1", destinationAmountMinor:990, feeAmountMinor:10, sourceAmountMinor:1000, sourceCurrency:"ETB", destinationCurrency:"ETB", expiresAt:5000 }), submit: async()=>({providerReference:"r1",status:"accepted"}), verify: async()=>({status:"pending"}) },
    { providerCode: "p2", quote: async () => ({ quoteId:"q2", destinationAmountMinor:995, feeAmountMinor:5, sourceAmountMinor:1000, sourceCurrency:"ETB", destinationCurrency:"ETB", expiresAt:5000 }), submit: async()=>({providerReference:"r2",status:"accepted"}), verify: async()=>({status:"pending"}) }
  ]);
  const result = await collectProviderQuotes({ registry, routes:[route("p1"),route("p2")], intent, now:1000 });
  assert.deepEqual(result.quotes.map(q=>q.quoteId), ["q1","q2"]);
  assert.equal(result.failures.length, 0);
});

test("settlement-like provider success remains unposted pending independent proof", async () => {
  const registry = createProviderRegistry([{ providerCode:"p1", quote:async()=>({}), submit:async()=>({}), verify:async()=>({status:"succeeded"}) }]);
  const result = await reconcileProviderExecution({ registry, providerCode:"p1", providerReference:"provider-ref-1" });
  assert.equal(result.status, "succeeded");
  assert.equal(result.settlementProofRequired, true);
  assert.equal(result.ledgerPostingAllowed, false);
});

test("only independent settlement quorum makes a transfer eligible for ledger posting", async () => {
  const transfer = { id:"transfer-0001", providerReference:"provider-ref-01", amountMinor:1000, currency:"ETB" };
  const evidence = ["bank-authority","switch-authority"].map((authorityId,i)=>({
    evidenceId:`proof-record-00${i+1}`, authorityId, transferId:transfer.id,
    providerReference:transfer.providerReference, amountMinor:1000, currency:"ETB",
    status:"settled", observedAt:900, signature:"signed"
  }));
  const result = await verifySettlementForLedger({
    transfer, evidence, trustedAuthorities:["bank-authority","switch-authority"],
    verifyEvidenceSignature:async()=>true, now:1000
  });
  assert.equal(result.ledgerPostingEligible,true);
  assert.equal(result.ledgerPostingPerformed,false);
});
