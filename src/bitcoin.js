import { bech32 } from '@scure/base';
import { HDKey } from '@scure/bip32';
import { mnemonicToSeedSync, generateMnemonic, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import * as bitcoin from '@scure/btc-signer';

const MAINNET_API = 'https://mempool.space/api';
const TESTNET_API = 'https://mempool.space/testnet/api';
const MIN_RELAY_SATS = 546n;

function btcToSats(value) {
  const text = String(value ?? '').trim();
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,8})?$/.test(text)) throw new Error('Enter a valid BTC amount with up to 8 decimal places.');
  const [whole, fraction = ''] = text.split('.');
  const sats = BigInt(whole) * 100000000n + BigInt((fraction + '00000000').slice(0, 8));
  if (sats < MIN_RELAY_SATS) throw new Error('Amount is below the 546-satoshi minimum.');
  return sats;
}


// BIP84: native SegWit, Bitcoin mainnet, first receiving address.
export function validateBitcoinAddress(address) {
  if (typeof address !== 'string' || !address.trim()) return 'Enter a Bitcoin mainnet address.';
  try {
    const decoded = bech32.decode(address.trim(), 90);
    if (decoded.prefix !== 'bc') return 'Address must be a Bitcoin mainnet address (bc1…).';
    if (decoded.words[0] !== 0) return 'Only native SegWit v0 addresses (bc1q…) are currently supported.';
    const program = bech32.fromWords(decoded.words.slice(1));
    if (program.length !== 20) return 'Invalid Bitcoin P2WPKH address length.';
    return '';
  } catch {
    return 'Invalid Bitcoin mainnet address or checksum.';
  }
}

export function createBitcoinWallet() {
  const mnemonic = generateMnemonic(wordlist, 128);
  return { mnemonic, address: deriveBitcoinAddress(mnemonic) };
}

export function deriveBitcoinAddress(mnemonic) {
  if (typeof mnemonic !== 'string' || !validateMnemonic(mnemonic.trim(), wordlist)) {
    throw new Error('Invalid 12-word Bitcoin recovery phrase.');
  }
  const seed = mnemonicToSeedSync(mnemonic.trim());
  const root = HDKey.fromMasterSeed(seed);
  const child = root.derive("m/84'/0'/0'/0/0");
  if (!child.publicKey) throw new Error('Could not derive Bitcoin public key.');
  const payment = bitcoin.p2wpkh(child.publicKey);
  if (!payment.address) throw new Error('Could not derive Bitcoin mainnet address.');
  return payment.address;
}

// Encrypts the recovery phrase locally using a password-derived AES-GCM key.
// The password is never sent to the explorer.
export async function encryptBitcoinMnemonic(mnemonic, password) {
  if (!password || password.length < 10) throw new Error('Use a Bitcoin wallet password of at least 10 characters.');
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const material = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(mnemonic));
  return JSON.stringify({ version: 1, salt: toBase64(salt), iv: toBase64(iv), data: toBase64(new Uint8Array(ciphertext)) });
}

export async function decryptBitcoinMnemonic(blob, password) {
  const saved = JSON.parse(blob);
  if (saved.version !== 1) throw new Error('Unsupported Bitcoin wallet backup format.');
  const dec = new TextDecoder();
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: fromBase64(saved.salt), iterations: 310000, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(saved.iv) }, key, fromBase64(saved.data));
  const mnemonic = dec.decode(plain);
  return { mnemonic, address: deriveBitcoinAddress(mnemonic) };
}

function toBase64(bytes) {
  let binary = '';
  bytes.forEach((b) => { binary += String.fromCharCode(b); });
  return btoa(binary);
}
function fromBase64(value) {
  const binary = atob(value);
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

async function requestJson(api, path) {
  const response = await fetch(api + path, { headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error('Bitcoin explorer unavailable (' + response.status + ').');
  return response.json();
}
function safeSats(value) {
  const n = Number(value || 0);
  if (!Number.isSafeInteger(n) || n < 0) throw new Error('Explorer returned invalid Bitcoin amount data.');
  return n;
}
export async function getBitcoinBalance(address) {
  const issue = validateBitcoinAddress(address);
  if (issue) throw new Error(issue);
  const data = await requestJson(MAINNET_API, '/address/' + encodeURIComponent(address));
  const funded = safeSats(data?.chain_stats?.funded_txo_sum) + safeSats(data?.mempool_stats?.funded_txo_sum);
  const spent = safeSats(data?.chain_stats?.spent_txo_sum) + safeSats(data?.mempool_stats?.spent_txo_sum);
  if (funded < spent || !Number.isSafeInteger(funded - spent)) throw new Error('Explorer returned inconsistent balance data.');
  return funded - spent;
}
export async function getBitcoinTransactions(address) {
  const issue = validateBitcoinAddress(address);
  if (issue) throw new Error(issue);
  const rows = await requestJson(MAINNET_API, '/address/' + encodeURIComponent(address) + '/txs');
  if (!Array.isArray(rows)) throw new Error('Explorer returned invalid transaction history.');
  return rows.slice(0, 50).map((tx) => {
    const received = (tx.vout || []).filter((o) => o.scriptpubkey_address === address).reduce((s, o) => s + safeSats(o.value), 0);
    const spent = (tx.vin || []).filter((i) => i.prevout?.scriptpubkey_address === address).reduce((s, i) => s + safeSats(i.prevout?.value), 0);
    return { txid: String(tx.txid || ''), netSats: received - spent, confirmed: Boolean(tx.status?.confirmed), blockTime: tx.status?.block_time || null };
  }).filter((tx) => tx.txid);
}



// Prepare a native-SegWit mainnet transaction. This only builds the transaction;
// it does not sign or broadcast it. The caller must show the review and request
// explicit confirmation before calling signAndBroadcastBitcoin().
export async function prepareBitcoinSend(mnemonic, fromAddress, toAddress, amountBtc) {
  const issue = validateBitcoinAddress(toAddress);
  if (issue) throw new Error(issue);
  if (deriveBitcoinAddress(mnemonic) !== fromAddress) throw new Error('Unlocked key does not match this wallet address.');
  const amount = btcToSats(amountBtc);
  const root = HDKey.fromMasterSeed(mnemonicToSeedSync(mnemonic.trim()));
  const receiveKey = root.derive("m/84'/0'/0'/0/0");
  const changeKey = root.derive("m/84'/0'/0'/1/0");
  if (!receiveKey.privateKey || !receiveKey.publicKey || !changeKey.publicKey) throw new Error('Could not derive spending keys.');
  const spend = bitcoin.p2wpkh(receiveKey.publicKey);
  const change = bitcoin.p2wpkh(changeKey.publicKey);
  const [utxos, fees] = await Promise.all([
    requestJson(MAINNET_API, '/address/' + encodeURIComponent(fromAddress) + '/utxo'),
    requestJson(MAINNET_API, '/v1/fees/recommended'),
  ]);
  if (!Array.isArray(utxos)) throw new Error('Bitcoin explorer returned invalid UTXO data.');
  const feeRateNumber = Number(fees?.halfHourFee ?? fees?.hourFee ?? 5);
  if (!Number.isSafeInteger(feeRateNumber) || feeRateNumber < 1 || feeRateNumber > 100) throw new Error('Network fee estimate is invalid or unusually high. Try again later.');
  const spendable = utxos.filter((u) => u?.status?.confirmed).map((u) => {
    const value = safeSats(u.value);
    if (!/^[0-9a-f]{64}$/i.test(u.txid) || !Number.isSafeInteger(u.vout) || u.vout < 0 || value <= 0) throw new Error('Explorer returned malformed unspent output data.');
    return { ...spend, txid: u.txid, index: u.vout, witnessUtxo: { script: spend.script, amount: BigInt(value) } };
  });
  if (!spendable.length) throw new Error('No confirmed spendable Bitcoin is available in this wallet.');
  if (spendable.length > 100) throw new Error('This wallet has too many unspent outputs for this initial send flow.');
  const selected = bitcoin.selectUTXO(spendable, [{ address: toAddress.trim(), amount }], 'default', {
    changeAddress: change.address,
    feePerByte: BigInt(feeRateNumber),
    createTx: true,
    bip69: true,
    network: bitcoin.NETWORK,
  });
  if (!selected?.tx) throw new Error('Insufficient confirmed Bitcoin to cover the amount and network fee.');
  const fee = BigInt(selected.fee);
  let totalInput = 0n;
  for (let i = 0; i < selected.tx.inputsLength; i++) totalInput += selected.tx.getInput(i).witnessUtxo.amount;
  const changeAmount = totalInput - amount - fee;
  return {
    tx: selected.tx,
    privateKey: receiveKey.privateKey,
    amountSats: amount.toString(),
    feeSats: fee.toString(),
    changeSats: selected.change && changeAmount > 0n ? changeAmount.toString() : '0',
    feeRate: feeRateNumber,
    recipient: toAddress.trim(),
  };
}

export async function signAndBroadcastBitcoin(plan) {
  if (!plan?.tx || !plan?.privateKey) throw new Error('Transaction review expired. Prepare it again.');
  try {
    const tx = plan.tx;
    tx.sign(plan.privateKey);
    tx.finalize();
    const raw = tx.hex;
    if (typeof raw !== 'string' || !/^(?:[0-9a-f]{2})+$/i.test(raw)) throw new Error('Could not serialize signed Bitcoin transaction.');
    const response = await fetch(MAINNET_API + '/tx', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: raw,
    });
    const body = (await response.text()).trim();
    if (!response.ok) throw new Error('Bitcoin broadcast failed (' + response.status + '): ' + body.slice(0, 180));
    if (!/^[0-9a-f]{64}$/i.test(body)) throw new Error('Explorer returned an invalid transaction ID after broadcast.');
    return body;
  } finally {
    plan.privateKey.fill(0);
  }
}

// Retained for the legacy testnet watch-only screen while it is being retired.
export function validateBitcoinTestnetAddress(address) {
  if (typeof address !== 'string' || !address.trim()) return 'Enter a Bitcoin testnet address.';
  try {
    const decoded = bech32.decode(address.trim(), 90);
    if (decoded.prefix !== 'tb' || decoded.words[0] !== 0) return 'Enter a native SegWit v0 testnet address (tb1q…).';
    const program = bech32.fromWords(decoded.words.slice(1));
    return [20, 32].includes(program.length) ? '' : 'Invalid Bitcoin SegWit address length.';
  } catch { return 'Invalid Bitcoin testnet address or checksum.'; }
}
export async function getBitcoinTestnetBalance(address) {
  const issue = validateBitcoinTestnetAddress(address);
  if (issue) throw new Error(issue);
  const data = await requestJson(TESTNET_API, '/address/' + encodeURIComponent(address));
  const funded = safeSats(data?.chain_stats?.funded_txo_sum) + safeSats(data?.mempool_stats?.funded_txo_sum);
  const spent = safeSats(data?.chain_stats?.spent_txo_sum) + safeSats(data?.mempool_stats?.spent_txo_sum);
  if (funded < spent) throw new Error('Explorer returned inconsistent balance data.');
  return funded - spent;
}
export async function getBitcoinTestnetTransactions(address) {
  const issue = validateBitcoinTestnetAddress(address);
  if (issue) throw new Error(issue);
  const rows = await requestJson(TESTNET_API, '/address/' + encodeURIComponent(address) + '/txs');
  if (!Array.isArray(rows)) throw new Error('Explorer returned invalid transaction history.');
  return rows.slice(0, 50).map((tx) => {
    const received = (tx.vout || []).filter((o) => o.scriptpubkey_address === address).reduce((s, o) => s + safeSats(o.value), 0);
    const spent = (tx.vin || []).filter((i) => i.prevout?.scriptpubkey_address === address).reduce((s, i) => s + safeSats(i.prevout?.value), 0);
    return { txid: String(tx.txid || ''), netSats: received - spent, confirmed: Boolean(tx.status?.confirmed), blockTime: tx.status?.block_time || null };
  }).filter((tx) => tx.txid);
}
