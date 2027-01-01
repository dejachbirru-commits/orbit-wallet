/**
 * ORBIT Universal Payment Protocol (OUPP) — version 1
 *
 * Provider-neutral instruction and adapter contract. This module does not
 * impersonate a bank/mobile-money operator and does not itself move funds.
 * Concrete adapters may execute only through documented, authorized provider
 * interfaces and must return independently verifiable provider references.
 */

export const OUPP_VERSION = "1.0" as const;
export type CurrencyCode = "ETB" | (string & {});
export type RailKind = "bank_transfer" | "mobile_money" | "card_payout" | "cross_border";
export type ExecutionState =
  | "DRAFT"
  | "VALIDATED"
  | "AUTHORIZED"
  | "ROUTED"
  | "SUBMITTED"
  | "PROVIDER_ACCEPTED"
  | "SETTLED"
  | "REJECTED"
  | "UNKNOWN"
  | "REVERSED";

export interface PaymentInstruction {
  protocol: typeof OUPP_VERSION;
  instructionId: string;
  idempotencyKey: string;
  createdAt: string;
  expiresAt: string;
  amountMinor: string; // integer string; ETB minor unit = santim
  currency: CurrencyCode;
  rail: RailKind;
  beneficiary: {
    country: string;
    name: string;
    accountOrWalletRef: string;
    institutionCode?: string;
  };
  purpose: string;
  metadata?: Record<string, string>;
}

export interface ExecutionAuthorization {
  ownerId: string;
  accountId: string;
  authorizedAt: string;
  policyVersion: string;
  signatureRef: string;
}

export interface ProviderCapability {
  providerCode: string;
  rail: RailKind;
  sourceCountry: string;
  destinationCountry: string;
  sourceCurrency: CurrencyCode;
  destinationCurrency: CurrencyCode;
  environment: "sandbox" | "production";
  enabled: boolean;
  contractVerified: boolean;
  regulatoryVerified: boolean;
  complianceVerified: boolean;
  securityVerified: boolean;
  settlementProofVerified: boolean;
  minAmountMinor?: string;
  maxAmountMinor?: string;
}

export interface ProviderQuote {
  providerCode: string;
  quoteId: string;
  amountMinor: string;
  feeMinor: string;
  totalDebitMinor: string;
  currency: CurrencyCode;
  expiresAt: string;
}

export interface ProviderSubmission {
  providerCode: string;
  providerReference: string;
  acceptedAt: string;
  state: "ACCEPTED" | "REJECTED" | "UNKNOWN";
  rawStatusCode?: string;
}

export interface SettlementProof {
  providerCode: string;
  providerReference: string;
  settled: boolean;
  settledAt?: string;
  destinationReference?: string;
  proofReference: string;
}

export interface PaymentAdapter {
  readonly capability: ProviderCapability;
  validateBeneficiary(input: PaymentInstruction["beneficiary"]): Promise<{ valid: boolean; reason?: string }>;
  quote(instruction: PaymentInstruction): Promise<ProviderQuote>;
  submit(instruction: PaymentInstruction, quote: ProviderQuote, authorization: ExecutionAuthorization): Promise<ProviderSubmission>;
  verifySettlement(submission: ProviderSubmission): Promise<SettlementProof>;
}

const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/;
const INT = /^(0|[1-9][0-9]*)$/;

export function validateInstruction(i: PaymentInstruction, now = Date.now()): string[] {
  const errors: string[] = [];
  if (i.protocol !== OUPP_VERSION) errors.push("unsupported_protocol_version");
  if (!ID.test(i.instructionId)) errors.push("invalid_instruction_id");
  if (!ID.test(i.idempotencyKey)) errors.push("invalid_idempotency_key");
  if (!INT.test(i.amountMinor) || BigInt(i.amountMinor) <= 0n) errors.push("amount_must_be_positive_integer_minor_units");
  if (!/^[A-Z]{3}$/.test(i.currency)) errors.push("invalid_currency");
  if (!/^[A-Z]{2}$/.test(i.beneficiary.country)) errors.push("invalid_beneficiary_country");
  if (!i.beneficiary.name.trim() || !i.beneficiary.accountOrWalletRef.trim()) errors.push("beneficiary_details_required");
  if (!i.purpose.trim() || i.purpose.length > 140) errors.push("invalid_payment_purpose");
  const expiry = Date.parse(i.expiresAt);
  const created = Date.parse(i.createdAt);
  if (!Number.isFinite(expiry) || !Number.isFinite(created) || expiry <= created || expiry <= now) errors.push("instruction_expired_or_invalid_time_window");
  return errors;
}

export function isProductionCapabilityReady(c: ProviderCapability): boolean {
  return c.environment === "production"
    && c.enabled
    && c.contractVerified
    && c.regulatoryVerified
    && c.complianceVerified
    && c.securityVerified
    && c.settlementProofVerified;
}

export function assertSafeStateTransition(from: ExecutionState, to: ExecutionState): void {
  const allowed: Record<ExecutionState, ExecutionState[]> = {
    DRAFT: ["VALIDATED", "REJECTED"],
    VALIDATED: ["AUTHORIZED", "REJECTED"],
    AUTHORIZED: ["ROUTED", "REJECTED"],
    ROUTED: ["SUBMITTED", "REJECTED"],
    SUBMITTED: ["PROVIDER_ACCEPTED", "UNKNOWN", "REJECTED"],
    PROVIDER_ACCEPTED: ["SETTLED", "UNKNOWN", "REVERSED"],
    UNKNOWN: ["PROVIDER_ACCEPTED", "SETTLED", "REJECTED", "REVERSED"],
    SETTLED: ["REVERSED"],
    REJECTED: [],
    REVERSED: [],
  };
  if (!allowed[from].includes(to)) throw new Error(`invalid_payment_state_transition:${from}->${to}`);
}

/**
 * Never infer settlement from HTTP 200, provider acceptance, timeout, or a
 * client callback. SETTLED requires a provider proof with matching reference.
 */
export function settlementIsProven(submission: ProviderSubmission, proof: SettlementProof): boolean {
  return submission.state === "ACCEPTED"
    && proof.settled
    && proof.providerCode === submission.providerCode
    && proof.providerReference === submission.providerReference
    && proof.proofReference.trim().length >= 8
    && !!proof.settledAt
    && Number.isFinite(Date.parse(proof.settledAt));
}
