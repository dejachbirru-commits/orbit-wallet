import test from 'node:test';
import assert from 'node:assert/strict';
import { assertSepoliaChainId, SEPOLIA_CHAIN_ID, SEPOLIA_RPC_URLS } from '../src/sepolia.js';

test('accepts Sepolia chain ID in hex, number and bigint forms', () => {
  assert.equal(assertSepoliaChainId('0xaa36a7'), true);
  assert.equal(assertSepoliaChainId(11155111), true);
  assert.equal(assertSepoliaChainId(SEPOLIA_CHAIN_ID), true);
});

test('rejects mainnet and malformed chain identifiers', () => {
  assert.throws(() => assertSepoliaChainId('0x1'), /only permits Ethereum Sepolia/);
  assert.throws(() => assertSepoliaChainId('not-a-chain'), /invalid network identifier/);
});

test('configures multiple independent Sepolia RPC endpoints', () => {
  assert.ok(SEPOLIA_RPC_URLS.length >= 2);
  assert.ok(SEPOLIA_RPC_URLS.every(url => url.startsWith('https://')));
});
