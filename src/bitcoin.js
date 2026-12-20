import { bech32 } from '@scure/base';

const API = 'https://mempool.space/testnet/api';

// ORBIT supports native SegWit v0 (P2WPKH/P2WSH) addresses on testnet.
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

async function requestJson(path) {
  const response = await fetch(API + path, { headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error('Bitcoin testnet explorer unavailable (' + response.status + ').');
  return response.json();
}

function safeSats(value) {
  const n = Number(value || 0);
  if (!Number.isSafeInteger(n) || n < 0) throw new Error('Explorer returned invalid Bitcoin amount data.');
  return n;
}

export async function getBitcoinTestnetBalance(address) {
  const issue = validateBitcoinTestnetAddress(address);
  if (issue) throw new Error(issue);
  const data = await requestJson('/address/' + encodeURIComponent(address));
  const funded = safeSats(data?.chain_stats?.funded_txo_sum) + safeSats(data?.mempool_stats?.funded_txo_sum);
  const spent = safeSats(data?.chain_stats?.spent_txo_sum) + safeSats(data?.mempool_stats?.spent_txo_sum);
  if (funded < spent || !Number.isSafeInteger(funded - spent)) throw new Error('Explorer returned inconsistent balance data.');
  return funded - spent;
}

export async function getBitcoinTestnetTransactions(address) {
  const issue = validateBitcoinTestnetAddress(address);
  if (issue) throw new Error(issue);
  const rows = await requestJson('/address/' + encodeURIComponent(address) + '/txs');
  if (!Array.isArray(rows)) throw new Error('Explorer returned invalid transaction history.');
  return rows.slice(0, 50).map((tx) => {
    const received = (tx.vout || []).filter((o) => o.scriptpubkey_address === address).reduce((s, o) => s + safeSats(o.value), 0);
    const spent = (tx.vin || []).filter((i) => i.prevout?.scriptpubkey_address === address).reduce((s, i) => s + safeSats(i.prevout?.value), 0);
    return { txid: String(tx.txid || ''), netSats: received - spent, confirmed: Boolean(tx.status?.confirmed), blockTime: tx.status?.block_time || null };
  }).filter((tx) => tx.txid);
}
