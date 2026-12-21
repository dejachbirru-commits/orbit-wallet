// Fail-closed payment rail selection.
// Provider credentials and network calls belong in trusted server-side adapters,
// never in the browser bundle. An adapter is not live merely because it is listed.
const text = (value) => typeof value === 'string' ? value.trim() : '';

export function resolvePaymentRail({
  sourceCountry, targetCountry, sourceCurrency, targetCurrency,
  amountMinor, capability = 'cross_border_transfer', environment = 'sandbox',
  adapters = []
}) {
  const source = text(sourceCountry).toUpperCase();
  const target = text(targetCountry).toUpperCase();
  const from = text(sourceCurrency).toUpperCase();
  const to = text(targetCurrency).toUpperCase();

  if (!/^[A-Z]{2}$/.test(source) || !/^[A-Z]{2}$/.test(target)) {
    throw new Error('Source and destination must be ISO 3166-1 alpha-2 country codes.');
  }
  if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) {
    throw new Error('Source and destination currencies must be three-letter codes.');
  }
  let amount;
  try { amount = typeof amountMinor === 'bigint' ? amountMinor : BigInt(amountMinor); }
  catch { throw new Error('Amount must be supplied as integer minor units.'); }
  if (amount <= 0n) throw new Error('Amount must be greater than zero.');
  if (!['sandbox', 'production'].includes(environment)) {
    throw new Error('Unsupported payment environment.');
  }
  if (!Array.isArray(adapters)) throw new Error('Provider adapters must be an array.');

  const match = adapters.find((adapter) => {
    if (!adapter || adapter.status !== 'enabled' || adapter.environment !== environment) return false;
    if (!Array.isArray(adapter.corridors) || !adapter.corridors.some(
      (corridor) => corridor.sourceCountry === source && corridor.targetCountry === target
    )) return false;
    if (!Array.isArray(adapter.currencies) || !adapter.currencies.includes(from) || !adapter.currencies.includes(to)) return false;
    if (!Array.isArray(adapter.capabilities) || !adapter.capabilities.includes(capability)) return false;
    if (environment === 'production') {
      return adapter.contractStatus === 'executed' &&
        adapter.complianceStatus === 'approved' &&
        adapter.settlementStatus === 'verified' &&
        adapter.securityReviewStatus === 'passed';
    }
    return true;
  });

  if (!match) {
    throw new Error(environment === 'production'
      ? 'No production rail is approved for this corridor, currencies and capability.'
      : 'No sandbox rail is configured for this corridor, currencies and capability.');
  }

  return Object.freeze({
    adapterId: text(match.id),
    environment,
    sourceCountry: source,
    targetCountry: target,
    sourceCurrency: from,
    targetCurrency: to,
    amountMinor: amount.toString(),
    capability
  });
}
