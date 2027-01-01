// ORBIT OUPP — SantimPay merchant API adapter
// Server-only. Uses SantimPay's documented v2 payout token (ES256).
// Secrets: SANTIMPAY_MERCHANT_ID, SANTIMPAY_PRIVATE_KEY_PEM.
// Never import this module into browser/mobile bundles.

type Json = Record<string, unknown>;
const SANDBOX = "https://sandbox.santimpay.com/api/v1/gateway";
const LIVE = "https://services.santimpay.com/api/v1/gateway";

function secret(name: string): string {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new Error(`missing_secret:${name}`);
  return value;
}
function b64url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function pemBytes(pem: string): Uint8Array {
  const body = pem.replace(/-----BEGIN PRIVATE KEY-----/g, "").replace(/-----END PRIVATE KEY-----/g, "").replace(/\s/g, "");
  const binary = atob(body);
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
async function signedPayoutToken(input: {
  id: string; amount: string; reason: string; merchantId: string; receiverAccountNumber: string;
}): Promise<string> {
  const pem = secret("SANTIMPAY_PRIVATE_KEY_PEM");
  const key = await crypto.subtle.importKey("pkcs8", pemBytes(pem),
    { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(new TextEncoder().encode(JSON.stringify({ alg: "ES256", typ: "JWT" })));
  const claims = {
    ver: 2, merchantId: input.merchantId, amount: input.amount,
    paymentReason: input.reason, id: input.id,
    receiverAccountNumber: input.receiverAccountNumber,
    iat: now, exp: now + 120,
  };
  const payload = b64url(new TextEncoder().encode(JSON.stringify(claims)));
  const signingInput = `${header}.${payload}`;
  const signature = new Uint8Array(await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(signingInput)));
  // WebCrypto ECDSA signatures are IEEE-P1363 (r||s), the JWT ES256 format.
  return `${signingInput}.${b64url(signature)}`;
}
async function post(path: string, body: Json, sandbox: boolean): Promise<Json> {
  const response = await fetch(`${sandbox ? SANDBOX : LIVE}/${path}`, {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body), signal: AbortSignal.timeout(100_000),
  });
  const raw = await response.text();
  let data: Json;
  try { data = JSON.parse(raw); } catch { throw new Error(`santimpay_invalid_json_http_${response.status}`); }
  if (!response.ok) {
    const err = new Error(`santimpay_http_${response.status}_${String(data.code || data.message || "provider_error")}`);
    Object.assign(err, { status: response.status });
    throw err;
  }
  return data;
}
export function santimPayConfig() {
  const merchantId = Deno.env.get("SANTIMPAY_MERCHANT_ID")?.trim() || "";
  const privateKeyReady = Boolean(Deno.env.get("SANTIMPAY_PRIVATE_KEY_PEM")?.trim());
  return { merchantIdReady: Boolean(merchantId), privateKeyReady, credentialsReady: Boolean(merchantId && privateKeyReady) };
}
export async function createSantimPayPayout(input: {
  id: string; clientReference: string; amountMinor: number; reason: string;
  receiverAccountNumber: string; paymentMethod: "Telebirr" | "CBE Birr" | "M-Pesa" | "bank";
  bank?: string; receiverPhoneNumber?: string; receiverName?: string; notifyUrl: string;
  sandbox?: boolean;
}): Promise<Json> {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor < 1) throw new Error("invalid_amount_minor");
  if (!/^[A-Za-z0-9._:-]{8,100}$/.test(input.id) || !/^[A-Za-z0-9._:-]{8,150}$/.test(input.clientReference)) throw new Error("invalid_payout_reference");
  if (!/^https:\/\//.test(input.notifyUrl)) throw new Error("https_notify_url_required");
  const merchantId = secret("SANTIMPAY_MERCHANT_ID");
  const amount = (input.amountMinor / 100).toFixed(2);
  const reason = input.reason.slice(0, 160);
  const receiver = input.receiverAccountNumber.trim();
  const signedToken = await signedPayoutToken({ id: input.id, amount, reason, merchantId, receiverAccountNumber: receiver });
  const body: Json = {
    id: input.id, clientReference: input.clientReference, merchantId, amount, reason,
    receiverAccountNumber: receiver, paymentMethod: input.paymentMethod,
    notifyUrl: input.notifyUrl, signedToken,
  };
  if (input.bank) body.bank = input.bank;
  if (input.receiverPhoneNumber) body.receiverPhoneNumber = input.receiverPhoneNumber;
  if (input.receiverName) body.receiverName = input.receiverName;
  return await post("payout-transfer", body, input.sandbox === true);
}
export async function fetchSantimPayStatus(input: { id: string; amountMinor: number; reason: string; receiverAccountNumber: string; sandbox?: boolean }): Promise<Json> {
  const merchantId = secret("SANTIMPAY_MERCHANT_ID");
  const amount = (input.amountMinor / 100).toFixed(2);
  const signedToken = await signedPayoutToken({ ...input, amount, merchantId });
  return await post("fetch-transaction-status", {
    id: input.id, merchantId, signedToken,
  }, input.sandbox === true);
}
