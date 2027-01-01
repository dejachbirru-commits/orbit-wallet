// ORBIT OUPP — Chapa v2 payout adapter
// Server-only module. Never import this from browser/mobile code.
// Requires CHAPA_PRIVATE_KEY and CHAPA_WEBHOOK_SECRET in Supabase Edge Function secrets.

export type ChapaPayoutStatus =
  | "PENDING" | "SUCCESS" | "FAILED" | "BLOCKED"
  | "AUTH_NEEDED" | "OTP_NEEDED" | "REVERSED" | "UNKNOWN";

export interface ChapaPayoutInput {
  amountMinor: number; // ETB cents/santim, integer
  currency: "ETB";
  merchantReference: string; // <= 20 chars per Chapa
  idempotencyKey: string;
  account: {
    accountNumber: string;
    accountName: string;
    bankSlug: string;
    bankName?: string;
  };
  reason: string;
}

export interface ChapaPayoutResult {
  accepted: boolean;
  providerReference: string | null;
  status: ChapaPayoutStatus;
  message: string;
  raw: Record<string, unknown>;
}

const API = "https://api.chapa.global";
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/;

function requiredSecret(name: string): string {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new Error(`missing_secret:${name}`);
  return value;
}

function normalizeStatus(value: unknown): ChapaPayoutStatus {
  const s = String(value ?? "").toUpperCase();
  if (["PENDING","SUCCESS","FAILED","BLOCKED","AUTH_NEEDED","OTP_NEEDED","REVERSED"].includes(s)) return s as ChapaPayoutStatus;
  return "UNKNOWN";
}

async function chapaRequest(path: string, init: RequestInit): Promise<Record<string, unknown>> {
  const key = requiredSecret("CHAPA_PRIVATE_KEY");
  const response = await fetch(`${API}${path}`, {
    ...init,
    signal: AbortSignal.timeout(20_000),
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(init.headers ?? {}),
    },
  });
  const text = await response.text();
  let payload: Record<string, unknown>;
  try { payload = JSON.parse(text); }
  catch { throw new Error(`chapa_invalid_json_http_${response.status}`); }
  if (!response.ok) {
    const error = new Error(`chapa_http_${response.status}`);
    Object.assign(error, { status: response.status, provider: payload });
    throw error;
  }
  return payload;
}

export async function createChapaPayout(input: ChapaPayoutInput): Promise<ChapaPayoutResult> {
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor < 100) throw new Error("invalid_amount_minor_min_100");
  if (input.currency !== "ETB") throw new Error("unsupported_currency");
  if (!ID.test(input.idempotencyKey)) throw new Error("invalid_idempotency_key");
  if (!/^[A-Za-z0-9_-]{1,20}$/.test(input.merchantReference)) throw new Error("invalid_merchant_reference");
  if (!input.account.accountNumber.trim() || !input.account.accountName.trim() || !input.account.bankSlug.trim()) throw new Error("incomplete_beneficiary");
  if (input.reason.trim().length < 2 || input.reason.length > 255) throw new Error("invalid_payment_reason");

  const payload = await chapaRequest("/v2/payouts", {
    method: "POST",
    headers: { "Idempotency-Key": input.idempotencyKey },
    body: JSON.stringify({
      amount: input.amountMinor,
      currency: "ETB",
      merchant_reference: input.merchantReference,
      account: {
        account_number: input.account.accountNumber,
        account_name: input.account.accountName,
        bank_slug: input.account.bankSlug,
        ...(input.account.bankName ? { bank_name: input.account.bankName } : {}),
      },
      reason: input.reason,
      meta: { protocol: "OUPP/1.0", rail: "chapa_v2" },
    }),
  });
  const data = (payload.data && typeof payload.data === "object" ? payload.data : {}) as Record<string, unknown>;
  const status = normalizeStatus(data.status);
  return {
    accepted: payload.status === "success" && Boolean(data.chapa_reference),
    providerReference: typeof data.chapa_reference === "string" ? data.chapa_reference : null,
    status,
    message: typeof payload.message === "string" ? payload.message : "Provider response received",
    raw: payload,
  };
}

export async function verifyChapaPayout(providerReference: string): Promise<ChapaPayoutResult> {
  if (!/^CP_[A-Za-z0-9_-]{6,100}$/.test(providerReference)) throw new Error("invalid_provider_reference");
  const payload = await chapaRequest(`/v2/payouts/${encodeURIComponent(providerReference)}/verify`, { method: "GET" });
  const data = (payload.data && typeof payload.data === "object" ? payload.data : {}) as Record<string, unknown>;
  const status = normalizeStatus(data.status);
  return {
    accepted: payload.status === "success",
    providerReference,
    status,
    message: typeof payload.message === "string" ? payload.message : "Payout status verified",
    raw: payload,
  };
}

export async function verifyChapaWebhook(rawBody: Uint8Array, signature: string | null): Promise<boolean> {
  if (!signature || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const secret = requiredSecret("CHAPA_WEBHOOK_SECRET");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = new Uint8Array(await crypto.subtle.sign("HMAC", key, rawBody));
  const received = Uint8Array.from(signature.match(/../g)!.map(x => parseInt(x, 16)));
  if (expected.length !== received.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected[i] ^ received[i];
  return diff === 0;
}


export interface ChapaEtbBalance {
  availableMinor: number;
  ledgerMinor: number;
}

export async function getChapaEtbBalance(): Promise<ChapaEtbBalance> {
  const payload = await chapaRequest("/v2/balances?currency=ETB", { method: "GET" });
  const data = (payload.data && typeof payload.data === "object" ? payload.data : {}) as Record<string, unknown>;
  const available = (data.available_balance && typeof data.available_balance === "object" ? data.available_balance : {}) as Record<string, unknown>;
  const ledger = (data.ledger_balance && typeof data.ledger_balance === "object" ? data.ledger_balance : {}) as Record<string, unknown>;
  const availableMinor = Number(available.ETB);
  const ledgerMinor = Number(ledger.ETB);
  if (payload.status !== "success" || !Number.isSafeInteger(availableMinor) || !Number.isSafeInteger(ledgerMinor) || availableMinor < 0 || ledgerMinor < 0) {
    throw new Error("chapa_balance_response_invalid");
  }
  return { availableMinor, ledgerMinor };
}

export async function getChapaPayoutBanks(country = "ET"): Promise<Record<string, unknown>[]> {
  if (!/^[A-Z]{2}$/.test(country)) throw new Error("invalid_country");
  const payload = await chapaRequest(`/v2/payouts/banks?country=${country}`, { method: "GET" });
  if (payload.status !== "success" || !Array.isArray(payload.data)) throw new Error("chapa_payout_banks_response_invalid");
  return payload.data.filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === "object");
}
