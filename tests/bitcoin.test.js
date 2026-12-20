import test from 'node:test';
import assert from 'node:assert/strict';
import { bech32 } from '@scure/base';
import { validateBitcoinTestnetAddress, validateBitcoinAddress, deriveBitcoinAddress, createBitcoinWallet, prepareBitcoinSend, signAndBroadcastBitcoin } from '../src/bitcoin.js';

const validTestnetAddress = bech32.encode('tb', [0, ...bech32.toWords(new Uint8Array(20))]);
const validMainnetAddress = bech32.encode('bc', [0, ...bech32.toWords(new Uint8Array(20))]);

test('accepts a correctly checksummed Bitcoin testnet native SegWit address', () => {
  assert.equal(validateBitcoinTestnetAddress(validTestnetAddress), '');
});

test('accepts Bitcoin mainnet native SegWit addresses and rejects testnet addresses', () => {
  assert.equal(validateBitcoinAddress(validMainnetAddress), '');
  assert.match(validateBitcoinAddress(validTestnetAddress), /mainnet/);
  assert.match(validateBitcoinAddress('not-an-address'), /Invalid/);
});

test('derives the published BIP84 first receiving address from the standard test vector', () => {
  const phrase = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
  assert.equal(deriveBitcoinAddress(phrase), 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu');
});

test('creates a fresh 12-word wallet with a valid mainnet address', () => {
  const wallet = createBitcoinWallet();
  assert.equal(wallet.mnemonic.trim().split(/\s+/).length, 12);
  assert.equal(validateBitcoinAddress(wallet.address), '');
});

test('rejects an empty address and unsupported witness versions', () => {
  assert.match(validateBitcoinTestnetAddress(''), /Enter/);
  const v1Address = bech32.encode('tb', [1, ...bech32.toWords(new Uint8Array(32))]);
  assert.match(validateBitcoinTestnetAddress(v1Address), /SegWit v0/);
});


test('prepares, signs and broadcasts a reviewed native-SegWit Bitcoin payment', async () => {
  const phrase = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about';
  const from = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu';
  const originalFetch = globalThis.fetch;
  let broadcastBody = '';
  globalThis.fetch = async (url, options = {}) => {
    if (String(url).endsWith('/utxo')) return { ok: true, json: async () => [{ txid: '11'.repeat(32), vout: 0, value: 100000, status: { confirmed: true } }] };
    if (String(url).endsWith('/v1/fees/recommended')) return { ok: true, json: async () => ({ halfHourFee: 2 }) };
    if (String(url).endsWith('/tx') && options.method === 'POST') {
      broadcastBody = options.body;
      return { ok: true, text: async () => '22'.repeat(32) };
    }
    throw new Error('Unexpected test network request: ' + url);
  };
  try {
    const plan = await prepareBitcoinSend(phrase, from, 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh', '0.0002');
    assert.equal(plan.amountSats, '20000');
    assert.ok(BigInt(plan.feeSats) > 0n);
    assert.equal(plan.recipient, 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh');
    const txid = await signAndBroadcastBitcoin(plan);
    assert.equal(txid, '22'.repeat(32));
    assert.match(broadcastBody, /^(?:[0-9a-f]{2})+$/i);
    assert.ok(plan.privateKey.every((byte) => byte === 0));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
