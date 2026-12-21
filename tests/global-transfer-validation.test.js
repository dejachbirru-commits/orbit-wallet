import test from 'node:test';
import assert from 'node:assert/strict';
import { validateGlobalTransferAmount } from '../src/globalTransferValidation.js';

test('accepts valid positive amounts with up to two decimal places', () => {
  for (const amount of ['1', '0.01', '125.50', '999999.99']) {
    assert.equal(validateGlobalTransferAmount(amount), '');
  }
});

test('rejects empty, zero, negative, malformed and excessive precision amounts', () => {
  for (const amount of ['', '0', '-1', 'abc', '1e3', '.5', '1.', '1.234', 'Infinity']) {
    assert.match(validateGlobalTransferAmount(amount), /positive amount/);
  }
});
