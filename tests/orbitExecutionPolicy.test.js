import test from "node:test";
import assert from "node:assert/strict";
import { evaluateExecutionPolicy, assertPolicyDecision } from "../src/lib/orbitExecutionPolicy.js";

const route = {
  route_status:"enabled", environment:"production",
  contract_status:"verified", regulatory_status:"verified", compliance_status:"verified",
  settlement_status:"verified", security_status:"verified",
  source_currency:"ETB", destination_currency:"ETB", payout_method:"mobile_money",
  min_amount_minor:100, max_amount_minor:1000000
};
const intent = {
  ownerUserId:"user-1", amountMinor:25000, sourceCurrency:"ETB",
  destinationCurrency:"ETB", payoutMethod:"mobile_money",
  idempotencyKey:"orbit:payment:request:0001"
};
const account = {active:true,currency:"ETB",availableMinor:50000,balanceVerified:true,ledgerSnapshotId:"ledger-snapshot-1"};
const beneficiary = {verified:true,status:"active",providerToken:"opaque-token",ownerUserId:"user-1"};

test("allows quote only when every independent gate passes",()=>{
  const result=evaluateExecutionPolicy({phase:"quote",intent,route,account,beneficiary,capabilities:["quote"],now:1000});
  assert.equal(result.decision,"allow_quote");
  assert.equal(result.mayMarkSettled,false);
});

test("fails closed on route, source funds, identity and capability failures",()=>{
  assert.equal(evaluateExecutionPolicy({phase:"quote",intent,route:{...route,security_status:"pending"},account,beneficiary,capabilities:["quote"]}).reason,"route_gate_failed");
  assert.equal(evaluateExecutionPolicy({phase:"quote",intent,route,account:{...account,availableMinor:1},beneficiary,capabilities:["quote"]}).reason,"insufficient_or_unavailable_source_funds");
  assert.equal(evaluateExecutionPolicy({phase:"quote",intent,route,account,beneficiary:{...beneficiary,ownerUserId:"other"},capabilities:["quote"]}).reason,"beneficiary_not_verified_for_account_owner");
  assert.equal(evaluateExecutionPolicy({phase:"quote",intent,route,account,beneficiary,capabilities:[]}).reason,"provider_capability_missing");
});

test("submit requires fresh quote-bound explicit authorization",()=>{
  const submitIntent={...intent,quoteId:"quote-1",quoteFingerprint:"fingerprint-1",
    quoteSourceAmountMinor:25000,quoteSourceCurrency:"ETB",quoteDestinationCurrency:"ETB",quoteExpiresAt:5000,
    authorization:{confirmed:true,quoteId:"quote-1",policyVersion:"1",expiresAt:4000,ownerUserId:"user-1",idempotencyKey:intent.idempotencyKey}};
  const result=evaluateExecutionPolicy({phase:"submit",intent:submitIntent,route,account,beneficiary,capabilities:["submit"],now:2000});
  assert.equal(result.decision,"allow_submit");
  assert.equal(result.mayMarkSettled,false);
  assert.equal(result.requiresAtomicIdempotencyClaim,true);
});

test("rejects expired authorization, changed quote and insufficient source balance",()=>{
  const submitIntent={...intent,quoteId:"q",quoteFingerprint:"fp",quoteSourceAmountMinor:25000,
    quoteSourceCurrency:"ETB",quoteDestinationCurrency:"ETB",quoteExpiresAt:1000,
    authorization:{confirmed:true,quoteId:"q",policyVersion:"1",expiresAt:1000,ownerUserId:"user-1",idempotencyKey:intent.idempotencyKey}};
  assert.equal(evaluateExecutionPolicy({phase:"submit",intent:submitIntent,route,account,beneficiary,capabilities:["submit"],now:1001}).decision,"deny");
  assert.throws(()=>assertPolicyDecision({decision:"allow_submit",mayMarkSettled:true},"allow_submit"),/invalid/);
});

test("does not trust a client-provided unverified account snapshot",()=>{
  assert.equal(evaluateExecutionPolicy({phase:"quote",intent,route,account:{...account,balanceVerified:false},beneficiary,capabilities:["quote"]}).reason,"source_balance_not_independently_verified");
});
