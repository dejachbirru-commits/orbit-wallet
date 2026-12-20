import test from 'node:test';
import assert from 'node:assert/strict';
import { bech32 } from '@scure/base';
import { validateBitcoinTestnetAddress, validateBitcoinAddress, deriveBitcoinAddress, createBitcoinWallet } from '../src/bitcoin.js';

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
  assert.equal(wallet.mnemonic.trim().split(/\\s+/).length, 12);
  assert.equal(validateBitcoinAddress(wallet.address), '');
});

test('rejects an empty address and unsupported witness versions', () => {
  assert.match(validateBitcoinTestnetAddress(''), /Enter/);
  const v1Address = bech32.encode('tb', [1, ...bech32.toWords(new Uint8Array(32))]);
  assert.match(validateBitcoinTestnetAddress(v1Address), /SegWit v0/);
});
