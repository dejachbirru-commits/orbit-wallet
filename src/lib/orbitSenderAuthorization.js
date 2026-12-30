/**
 * ORBIT Sender Authorization Engine (OSAE).
 *
 * Creates short-lived, sender-controlled, quote-bound authorization evidence.
 * Cryptographic signing, key custody, authenticated identity and atomic nonce
 * consumption are injected server-side capabilities (e.g. HSM/KMS + database).
 * This module never grants external permissions or marks a transfer settled.
 */

const ID = /^[A-Za-z0-9._:-]{8,160}$/;
const CURRENCIES = /^[A-Z]{3,8}$/;

function fail(reason) {
  return Object.freeze({ authorized: false, reason });
}

function requiredString(value, pattern = null) {
  return typeof value === "string" && value.length > 0 && value.length <= 160 &&
    (!pattern || pattern.test(value));
}

function authorizationPayload({ ownerUserId, sourceAccountId, recipientFingerprint,
  amountMinor, sourceCurrency, destinationCurrency, payoutMethod, quoteId,
  quoteFingerprint, quoteExpiresAt, idempotencyKey, issuedAt, expiresAt, nonce,
  policyVersion }) {
  return Object.freeze({
    domain: "ORBIT-SENDER-AUTHORIZATION-V1",
    ownerUserId, sourceAccountId, recipientFingerprint, amountMinor,
    sourceCurrency, destinationCurrency, payoutMethod, quoteId,
    quoteFingerprint, quoteExpiresAt, idempotencyKey, issuedAt, expiresAt,
    nonce, policyVersion
  });
}

function canonicalize(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalize).join(",") + "]";
  return "{" + Object.keys(value).sort().map(key =>
    JSON.stringify(key) + ":" + canonicalize(value[key])
  ).join(",") + "}";
}

/**
 * Call only after an authenticated sender explicitly confirms the exact quote.
 * signer must use a protected private key and return a detached signature.
 */
export async function createSenderAuthorization({
  senderConfirmed, authenticatedUserId, accountOwnerUserId, intent, quote,
  signer, createNonce, now = Date.now(), authorizationTtlMs = 120000,
  policyVersion = "1"
}) {
  if (senderConfirmed !== true) throw new Error("explicit_sender_confirmation_required");
  if (!intent || !quote || typeof signer !== "function" || typeof createNonce !== "function") {
    throw new Error("sender_authorization_dependencies_missing");
  }
  if (!requiredString(authenticatedUserId) || authenticatedUserId !== intent.ownerUserId ||
      accountOwnerUserId !== authenticatedUserId) throw new Error("sender_account_ownership_mismatch");
  if (!requiredString(intent.sourceAccountId) || !requiredString(intent.recipientFingerprint) ||
      !requiredString(intent.idempotencyKey, ID) || !requiredString(intent.payoutMethod) ||
      !Number.isSafeInteger(intent.amountMinor) || intent.amountMinor <= 0 ||
      !CURRENCIES.test(intent.sourceCurrency || "") || !CURRENCIES.test(intent.destinationCurrency || "")) {
    throw new Error("sender_intent_invalid");
  }
  if (!requiredString(quote.quoteId, ID) || !requiredString(quote.quoteFingerprint, ID) ||
      quote.sourceAmountMinor !== intent.amountMinor ||
      quote.sourceCurrency !== intent.sourceCurrency ||
      quote.destinationCurrency !== intent.destinationCurrency ||
      !Number.isSafeInteger(quote.expiresAt) || quote.expiresAt <= now ||
      !Number.isSafeInteger(now) || !Number.isSafeInteger(authorizationTtlMs) ||
      authorizationTtlMs < 1000 || authorizationTtlMs > 300000 ||
      !requiredString(policyVersion)) throw new Error("sender_quote_binding_invalid");

  const nonce = await createNonce();
  if (!requiredString(nonce, ID)) throw new Error("secure_nonce_generation_failed");
  const payload = authorizationPayload({
    ownerUserId: authenticatedUserId,
    sourceAccountId: intent.sourceAccountId,
    recipientFingerprint: intent.recipientFingerprint,
    amountMinor: intent.amountMinor,
    sourceCurrency: intent.sourceCurrency,
    destinationCurrency: intent.destinationCurrency,
    payoutMethod: intent.payoutMethod,
    quoteId: quote.quoteId,
    quoteFingerprint: quote.quoteFingerprint,
    quoteExpiresAt: quote.expiresAt,
    idempotencyKey: intent.idempotencyKey,
    issuedAt: now,
    expiresAt: Math.min(now + authorizationTtlMs, quote.expiresAt),
    nonce,
    policyVersion
  });
  const signature = await signer(canonicalize(payload));
  if (!requiredString(signature)) throw new Error("sender_signature_generation_failed");
  return Object.freeze({
    scheme: "ORBIT-ED25519-SENDER-AUTH-V1",
    payload,
    signature
  });
}

/**
 * Verify signature and consume nonce atomically before submission.
 * claimNonce must be a durable, single-use database operation; returning false
 * means the authorization was already used or the nonce could not be claimed.
 */
export async function verifyAndConsumeSenderAuthorization({
  authorization, expected, publicKey, verifySignature, claimNonce, now = Date.now()
}) {
  if (!authorization?.payload || !requiredString(authorization.signature) ||
      typeof verifySignature !== "function" || typeof claimNonce !== "function" ||
      !Number.isSafeInteger(now)) return fail("authorization_verifier_configuration_invalid");
  const p = authorization.payload;
  const fields = ["ownerUserId", "sourceAccountId", "recipientFingerprint", "amountMinor",
    "sourceCurrency", "destinationCurrency", "payoutMethod", "quoteId", "quoteFingerprint",
    "quoteExpiresAt", "idempotencyKey", "policyVersion"];
  if (!expected || fields.some(key => p[key] !== expected[key])) return fail("authorization_intent_mismatch");
  if (p.domain !== "ORBIT-SENDER-AUTHORIZATION-V1" || !requiredString(p.nonce, ID) ||
      !Number.isSafeInteger(p.issuedAt) || !Number.isSafeInteger(p.expiresAt) ||
      p.issuedAt > now || p.expiresAt <= now || p.quoteExpiresAt <= now ||
      p.expiresAt > p.quoteExpiresAt) return fail("authorization_expired_or_invalid");
  let valid = false;
  try { valid = await verifySignature({ publicKey, message: canonicalize(p), signature: authorization.signature }); }
  catch { valid = false; }
  if (valid !== true) return fail("sender_signature_invalid");
  let consumed = false;
  try { consumed = await claimNonce({ nonce: p.nonce, ownerUserId: p.ownerUserId, expiresAt: p.expiresAt }); }
  catch { consumed = false; }
  if (consumed !== true) return fail("authorization_replayed_or_nonce_store_unavailable");
  return Object.freeze({
    authorized: true,
    ownerUserId: p.ownerUserId,
    sourceAccountId: p.sourceAccountId,
    quoteId: p.quoteId,
    idempotencyKey: p.idempotencyKey,
    policyVersion: p.policyVersion,
    consumedNonce: true,
    mayMarkSettled: false
  });
}
