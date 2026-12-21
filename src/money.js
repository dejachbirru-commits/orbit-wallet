// Exact money primitives for provider adapters. No floating-point arithmetic.
export function parseMinorUnits(value, decimals) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 6) {
    throw new Error('Currency decimal places must be an integer from 0 to 6.');
  }
  if (typeof value !== 'string' || value !== value.trim() || !/^(0|[1-9]\\d*)(\\.\\d+)?$/.test(value)) {
    throw new Error('Amount must be a positive decimal string.');
  }
  const normalized = value.trim();
  const [whole, fraction = ''] = normalized.split('.');
  if (fraction.length > decimals) {
    throw new Error('Amount has more decimal places than the currency supports.');
  }
  const scale = 10n ** BigInt(decimals);
  const fractionalMinor = decimals === 0 ? 0n : BigInt((fraction + '0'.repeat(decimals)).slice(0, decimals) || '0');
  const minor = BigInt(whole) * scale + fractionalMinor;
  if (minor <= 0n) throw new Error('Amount must be greater than zero.');
  return minor;
}

export function formatMinorUnits(minor, decimals) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 6) {
    throw new Error('Currency decimal places must be an integer from 0 to 6.');
  }
  let amount;
  try { amount = typeof minor === 'bigint' ? minor : BigInt(minor); }
  catch { throw new Error('Minor-unit amount must be an integer.'); }
  if (amount < 0n) throw new Error('Minor-unit amount cannot be negative.');
  if (decimals === 0) return amount.toString();
  const scale = 10n ** BigInt(decimals);
  const whole = amount / scale;
  const fraction = (amount % scale).toString().padStart(decimals, '0');
  return whole.toString() + '.' + fraction;
}
