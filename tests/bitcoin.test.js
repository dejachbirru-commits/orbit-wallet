import test from 'node:test';
import assert from 'node:assert/strict';
import { bech32 } from '@scure/base';
import { validateBitcoinTestnetAddress } from '../src/bitcoin.js';

const validTestnetAddress = bech32.encode('tb', [0, ...bech32.toWords(new Uint8Array(20))]);

test('accepts a correctly checksummed Bitcoin testnet native SegWit address', () => {
  assert.equal(validateBitcoinTestnetAddress(validTestnetAddress), '');
});

test('rejects mainnet and malformed Bitcoin addresses', () => {
  const mainnetAddress = bech32.encode('bc', [0, ...bech32.toWords(new Uint8Array(20))]);
  assert.match(validateBitcoinTestnetAddress(mainnetAddress), /testnet/);
  assert.match(validateBitcoinTestnetAddress('not-an-address'), /Invalid/);
});
