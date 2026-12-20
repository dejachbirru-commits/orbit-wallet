import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTransfer } from '../src/validation.js';

test('accepts a valid Ethereum recipient and positive amount', () => {
  assert.equal(validateTransfer('0x000000000000000000000000000000000000dEaD', '0.025'), '');
});

test('rejects malformed recipient addresses', () => {
  assert.match(validateTransfer('not-an-address', '1'), /valid Ethereum address/);
});

test('rejects zero, negative, malformed and missing amounts', () => {
  for (const amount of ['0', '-1', 'abc', '', '1e3', '.5']) {
    assert.match(validateTransfer('0x000000000000000000000000000000000000dEaD', amount), /valid amount/);
  }
});
