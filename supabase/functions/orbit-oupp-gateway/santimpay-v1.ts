// ORBIT OUPP — SantimPay merchant API adapter
// Server-only. Uses SantimPay's documented ES256 payout v2 token.
// Secrets: SANTIMPAY_MERCHANT_ID, SANTIMPAY_PRIVATE_KEY_PEM.
// Never import this module into browser/mobile bundles.
type Json = Record<string, unknown>;
const SANDBOX = "https://sandbox.santimpay.com/api/v1/gateway";
const LIVE = "https://services.santimpay.com/api/v1/gateway";
const proxyUrl = Deno.env.get("SANTIMPAY_EGRESS_PROXY_URL")?.trim() || "";
const egressClient = proxyUrl ? (() => {
  const parsed = new URL(proxyUrl);
  if (!["http:", "https:"].includes(parsed.protocol) || !parsed.username || !parsed.password) throw new Error("invalid_santimpay_egress_proxy_url");
  return Deno.createHttpClient({ proxy: { url: parsed.origin, basicAuth: {
    username: decodeURIComponent(parsed.username), password: decodeURIComponent(parsed.password)
  } } });
})() : undefined;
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
function pemDer(pem: string): Uint8Array {
  const body = pem.replace(/-----BEGIN [^-]+-----/g, "").replace(/-----END [^-]+-----/g, "").replace(/\s/g, "");
  const binary = atob(body);
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
function derLength(n: number): Uint8Array {
  if (n < 128) return new Uint8Array([n]);
  const bytes: number[] = [];
  while (n > 0) { bytes.unshift(n & 255); n >>>= 8; }
  return new Uint8Array([0x80 | bytes.length, ...bytes]);
}
function der(tag: number, value: Uint8Array): Uint8Array {
  return new Uint8Array([tag, ...derLength(value.length), ...value]);
}
function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) { out.set(p, offset); offset += p.length; }
  return out;
}
function privateKeyPkcs8(pem: string): Uint8Array {
  const raw = pemDer(pem);
  if (pem.includes("BEGIN PRIVATE KEY")) return raw;
  if (!pem.includes("BEGIN EC PRIVATE KEY")) throw new Error("unsupported_santimpay_private_key_pem");
  // Wrap SantimPay's SEC1 EC P-256 PEM in PKCS#8 for WebCrypto.
  const oidEcPublicKey = new Uint8Array([0x06,0x07,0x2a,0x86,0x48,0xce,0x3d,0x02,0x01]);
  const oidPrime256v1 = new Uint8Array([0x06,0x08,0x2a,0x86,0x48,0xce,0x3d,0x03,0x01,0x07]);
  const algorithm = der(0x30, concat(oidEcPublicKey, oidPrime256v1));
  return der(0x30, concat(new Uint8Array([0x02,0x01,0x00]), algorithm, der(0x04, raw)));
}
async function signToken(claims: Json): Promise<string> {
  const key = await crypto.subtle.importKey("pkcs8", privateKeyPkcs8(secret("SANTIMPAY_PRIVATE_KEY_PEM")),
    { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const header = b64url(new TextEncoder().encode(JSON.stringify({ alg: "ES256", typ: "JWT" })));
  const payload = b64url(new TextEncoder().encode(JSON.stringify(claims)));
  const signingInput = `${header}.${payload}`;
  const signature = new Uint8Array(await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(signingInput)));
  return `${signingInput}.${b64url(signature)}`;
}
async function post(path: string, body: Json, sandbox: boolean, requireStaticEgress = false): Promise<Json> {\n  if (requireStaticEgress && !egressClient) throw new Error("static_egress_proxy_not_configured");
  const response = await fetch(`${sandbox ? SANDBOX : LIVE}/${path}`, {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body), signal: AbortSignal.timeout(30_000), ...(egressClient ? { client: egressClient } : {}),
  });
  const raw = await response.text();
  let data: Json;
  try { data = JSON.parse(raw); } catch { throw new Error(`santimpay_invalid_json_http_${response.status}`); }
  if (!response.ok) throw new Error(`santimpay_http_${response.status}_${String(data.code || data.message || data.Reason || data.reason || "provider_error")}`);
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
  const now = Math.floor(Date.now() / 1000);
  const claims: Json = { ver: 2, merchantId, amount, paymentReason: reason, id: input.id,
    receiverAccountNumber: receiver, paymentMethod: input.paymentMethod, notifyUrl: input.notifyUrl,
    iat: now, exp: now + 120 };
  if (input.bank) claims.bank = input.bank;
  if (input.receiverPhoneNumber) claims.receiverPhoneNumber = input.receiverPhoneNumber;
  const signedToken = await signToken(claims);
  const body: Json = { id: input.id, clientReference: input.clientReference, merchantId, amount, reason,
    receiverAccountNumber: receiver, paymentMethod: input.paymentMethod, notifyUrl: input.notifyUrl, signedToken };
  if (input.bank) body.bank = input.bank;
  if (input.receiverPhoneNumber) body.receiverPhoneNumber = input.receiverPhoneNumber;
  if (input.receiverName) body.receiverName = input.receiverName;
  return await post("payout-transfer", body, input.sandbox === true, input.sandbox !== true);
}
export async function fetchSantimPayStatus(input: { id: string; sandbox?: boolean }): Promise<Json> {
  const merchantId = secret("SANTIMPAY_MERCHANT_ID");
  const signedToken = await signToken({ id: input.id, merId: merchantId, exp: Math.floor(Date.now() / 1000) + 300 });
  return await post("fetch-transaction-status", { id: input.id, merchantId, fullParams: true, signedToken }, input.sandbox === true);
}
