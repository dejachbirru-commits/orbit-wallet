import { bech32 } from '@scure/base';

// ORBIT currently accepts native SegWit v0 Bitcoin testnet addresses only.
export function validateBitcoinTestnetAddress(address) {
  if (typeof address !== 'string' || !address.trim()) return 'Enter a Bitcoin testnet address.';
  try {
    const decoded = bech32.decode(address.trim(), 90);
    if (decoded.prefix !== 'tb') return 'Address must belong to Bitcoin testnet (tb1…).';
    if (decoded.words[0] !== 0) return 'Only native SegWit v0 testnet addresses are supported (tb1q…).';
    const program = bech32.fromWords(decoded.words.slice(1));
    if (![20, 32].includes(program.length)) return 'Invalid Bitcoin SegWit address length.';
    return '';
  } catch {
    return 'Invalid Bitcoin testnet address or checksum.';
  }
}

export async function getBitcoinTestnetBalance(address) {
  const issue = validateBitcoinTestnetAddress(address);
  if (issue) throw new Error(issue);
  const response = await fetch('https://mempool.space/testnet/api/address/' + encodeURIComponent(address), { headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error('Bitcoin testnet explorer unavailable (' + response.status + ').');
  const data = await response.json();
  const funded = Number(data?.chain_stats?.funded_txo_sum || 0) + Number(data?.mempool_stats?.funded_txo_sum || 0);
  const spent = Number(data?.chain_stats?.spent_txo_sum || 0) + Number(data?.mempool_stats?.spent_txo_sum || 0);
  if (!Number.isSafeInteger(funded) || !Number.isSafeInteger(spent) || funded < spent) throw new Error('Explorer returned invalid balance data.');
  return funded - spent;
}
