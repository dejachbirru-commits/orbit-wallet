import test from 'node:test';
import assert from 'node:assert/strict';
import { validateBitcoinTestnetAddress } from '../src/bitcoin.js';

test('accepts a valid Bitcoin testnet native SegWit address', () => {
  assert.equal(validateBitcoinTestnetAddress('tb1qfm7l6s5t4z6v5z7k0v8q6d7g3w4x5y6z7a8b9c'), '');
});

test('rejects mainnet and malformed Bitcoin addresses', () => {
  assert.match(validateBitcoinTestnetAddress('bc1qexample'), /Invalid|testnet/);
  assert.match(validateBitcoinTestnetAddress('not-an-address'), /Invalid/);
});
