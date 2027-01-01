/**
 * ORBIT Core Wallet Banking Adapter
 *
 * Production authority: Supabase/PostgreSQL ledger and its transactional RPCs.
 * This module deliberately contains no in-memory account store and never mutates
 * wallet balances on the client.
 *
 * ORB amount unit: 1 ORB = 100 ORB minor units.
 * ETB amount unit: 1 ETB = 100 santim.
 * Therefore 100 ORB minor units convert to 250 ETB santim at 1 ORB = 2.50 ETB.
 */

import type { SupabaseClient } from '@supabase/supabase-js';

export type AssetCode = 'ORB' | 'ETB';
export type SourceBucket = 'POSTED' | 'SPENDABLE';

export interface ConversionReceipt {
  ok?: boolean;
  status?: string;
  conversion_id?: string;
  source_bucket?: SourceBucket;
  orb_amount_minor?: number | string;
  etb_amount_minor?: number | string;
  total_orb_minor?: number | string;
  total_etb_santim?: number | string;
  conversion_count?: number;
  conversions?: ConversionReceipt[];
  external_settlement?: boolean;
  etb_bucket_status?: string;
  replay?: boolean;
}

export interface ConversionRequest {
  sourceAccountId: string;
  destinationAccountId: string;
  /** ORB minor units (100 minor units = 1 ORB). */
  orbAmountMinor: bigint;
  sourceBucket: SourceBucket;
  idempotencyKey: string;
}

export interface WalletSuiteRequest {
  destinationAccountId: string;
  idempotencyKey: string;
}

function validateIdempotencyKey(key: string): void {
  if (key.trim().length < 16 || key.length > 128) {
    throw new Error('Idempotency key must be between 16 and 128 characters.');
  }
}

function positiveBigInt(value: bigint, label: string): void {
  if (value <= 0n) throw new Error(`${label} must be positive.`);
  if (value > 9223372036854775807n) throw new Error(`${label} exceeds the database integer limit.`);
}

export function orbMinorToEtbSantim(orbMinor: bigint): bigint {
  positiveBigInt(orbMinor, 'ORB amount');
  // 100 ORB minor units (1 ORB) -> 250 ETB santim.
  if (orbMinor % 2n !== 0n) {
    throw new Error('ORB minor amount must be even for exact santim conversion.');
  }
  return (orbMinor * 5n) / 2n;
}

export function formatAssetMinor(amount: bigint, asset: AssetCode): string {
  const negative = amount < 0n;
  const absolute = negative ? -amount : amount;
  if (asset === 'ORB') {
    const whole = absolute / 100n;
    const fraction = (absolute % 100n).toString().padStart(2, '0');
    return `${negative ? '-' : ''}${whole.toLocaleString('en-US')}.${fraction} ORB`;
  }
  const whole = absolute / 100n;
  const fraction = (absolute % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${whole.toLocaleString('en-US')}.${fraction} ETB`;
}

/** Posts a single bucket-specific conversion through the authoritative DB RPC. */
export async function convertOrbToEtb(
  supabase: SupabaseClient,
  request: ConversionRequest
): Promise<ConversionReceipt> {
  validateIdempotencyKey(request.idempotencyKey);
  positiveBigInt(request.orbAmountMinor, 'ORB amount');
  if (request.orbAmountMinor % 2n !== 0n) {
    throw new Error('ORB minor amount must be even for exact santim conversion.');
  }

  const { data, error } = await supabase.rpc('orbit_convert_orb_to_etb_v3', {
    p_source_account_id: request.sourceAccountId,
    p_destination_account_id: request.destinationAccountId,
    p_orb_amount_minor: request.orbAmountMinor.toString(),
    p_source_bucket: request.sourceBucket,
    p_idempotency_key: request.idempotencyKey,
  });
  if (error) throw error;
  return data as ConversionReceipt;
}

/**
 * Converts all eligible ORB customer-wallet balances in one database transaction.
 * The server derives balances from posted journals and spendable/reserved buckets.
 * No client-supplied balance is accepted.
 */
export async function convertVerifiedWalletSuiteToEtb(
  supabase: SupabaseClient,
  request: WalletSuiteRequest
): Promise<ConversionReceipt> {
  validateIdempotencyKey(request.idempotencyKey);
  const { data, error } = await supabase.rpc('orbit_convert_orb_wallet_suite_to_etb', {
    p_destination_account_id: request.destinationAccountId,
    p_idempotency_key: request.idempotencyKey,
  });
  if (error) throw error;
  return data as ConversionReceipt;
}

/** Server-side ORBIT account-to-account transfer entry point. */
export async function transferOwnAccount(
  supabase: SupabaseClient,
  request: {
    senderAccountId: string;
    recipientAccountId: string;
    amountMinor: bigint;
    reference: string;
    memo?: string;
  }
): Promise<unknown> {
  positiveBigInt(request.amountMinor, 'Transfer amount');
  if (!/^[A-Za-z0-9:_-]{8,100}$/.test(request.reference)) {
    throw new Error('Transfer reference must be 8–100 safe characters.');
  }
  if ((request.memo ?? '').length > 500) {
    throw new Error('Transfer memo must be 500 characters or fewer.');
  }
  if (request.senderAccountId === request.recipientAccountId) {
    throw new Error('Source and destination accounts must be different.');
  }
  const { data, error } = await supabase.rpc('orbit_transfer_between_own_accounts', {
    p_sender_account_id: request.senderAccountId,
    p_recipient_account_id: request.recipientAccountId,
    p_amount_minor: request.amountMinor.toString(),
    p_reference: request.reference,
    p_memo: request.memo ?? 'ORBIT internal account transfer',
  });
  if (error) throw error;
  return data;
}
