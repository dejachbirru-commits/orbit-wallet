import test from "node:test";
import assert from "node:assert/strict";
import { createSenderAuthorization, verifyAndConsumeSenderAuthorization } from "../src/lib/orbitSenderAuthorization.js";

const intent = {
  ownerUserId:"user-001", sourceAccountId:"account-001",
  recipientFingerprint:"beneficiary-fp-001", amountMinor:25000,
  sourceCurrency:"ETB", destinationCurrency:"ETB", payoutMethod:"mobile_money",
  idempotencyKey:"orbit:send:request:00000001"
};
const quote = {
  quoteId:"quote-00000001", quoteFingerprint:"quote-fp-00000001",
  sourceAmountMinor:25000, sourceCurrency:"ETB", destinationCurrency:"ETB",
  expiresAt:90000
};
const expected = {
  ownerUserId:intent.ownerUserId, sourceAccountId:intent.sourceAccountId,
  recipientFingerprint:intent.recipientFingerprint, amountMinor:intent.amountMinor,
  sourceCurrency:intent.sourceCurrency, destinationCurrency:intent.destinationCurrency,
  payoutMethod:intent.payoutMethod, quoteId:quote.quoteId,
  quoteFingerprint:quote.quoteFingerprint, quoteExpiresAt:quote.expiresAt,
  idempotencyKey:intent.idempotencyKey, policyVersion:"1"
};

test("creates sender authorization only after explicit owner confirmation", async () => {
  await assert.rejects(() => createSenderAuthorization({
    senderConfirmed:false, authenticatedUserId:intent.ownerUserId,
    accountOwnerUserId:intent.ownerUserId, intent, quote,
    signer:async()=> "signature-001", createNonce:async()=> "nonce-00000001", now:1000
  }), /explicit_sender_confirmation_required/);
});

test("creates and verifies a short-lived quote-bound sender signature", async () => {
  const auth = await createSenderAuthorization({
    senderConfirmed:true, authenticatedUserId:intent.ownerUserId,
    accountOwnerUserId:intent.ownerUserId, intent, quote,
    signer:async message => "sig:" + message.length,
    createNonce:async()=> "nonce-00000001", now:1000
  });
  let claimed = false;
  const result = await verifyAndConsumeSenderAuthorization({
    authorization:auth, expected, publicKey:"public-key",
    verifySignature:async ({message,signature}) => signature === "sig:" + message.length,
    claimNonce:async ({nonce}) => { assert.equal(nonce,"nonce-00000001"); if (claimed) return false; claimed=true; return true; },
    now:2000
  });
  assert.equal(result.authorized,true);
  assert.equal(result.mayMarkSettled,false);
});

test("rejects mismatched quote, invalid signature, and replay", async () => {
  const auth = await createSenderAuthorization({
    senderConfirmed:true, authenticatedUserId:intent.ownerUserId,
    accountOwnerUserId:intent.ownerUserId, intent, quote,
    signer:async()=> "signature-valid", createNonce:async()=> "nonce-00000002", now:1000
  });
  const mismatch = await verifyAndConsumeSenderAuthorization({
    authorization:auth, expected:{...expected,amountMinor:26000},
    verifySignature:async()=>true, claimNonce:async()=>true, now:2000
  });
  assert.equal(mismatch.reason,"authorization_intent_mismatch");
  const invalid = await verifyAndConsumeSenderAuthorization({
    authorization:auth, expected, verifySignature:async()=>false,
    claimNonce:async()=>true, now:2000
  });
  assert.equal(invalid.reason,"sender_signature_invalid");
  const replay = await verifyAndConsumeSenderAuthorization({
    authorization:auth, expected, verifySignature:async()=>true,
    claimNonce:async()=>false, now:2000
  });
  assert.equal(replay.reason,"authorization_replayed_or_nonce_store_unavailable");
});

test("rejects a sender identity that does not own the source account", async () => {
  await assert.rejects(() => createSenderAuthorization({
    senderConfirmed:true, authenticatedUserId:"user-001",
    accountOwnerUserId:"different-user", intent, quote,
    signer:async()=> "signature", createNonce:async()=> "nonce-00000003", now:1000
  }), /sender_account_ownership_mismatch/);
});
