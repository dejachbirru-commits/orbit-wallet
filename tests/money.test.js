import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMinorUnits, formatMinorUnits } from '../src/money.js';

test('parses ETB-style decimal amounts exactly into minor units', () => {
  assert.equal(parseMinorUnits('125.50', 2), 12550n);
  assert.equal(parseMinorUnits('1', 2), 100n);
  assert.equal(parseMinorUnits('0.01', 2), 1n);
});

test('supports zero-decimal currencies', () => {
  assert.equal(parseMinorUnits('125', 0), 125n);
  assert.throws(() => parseMinorUnits('125.0', 0), /decimal places/);
});

test('rejects malformed, negative, zero and excessive-precision amounts', () => {
  for (const value of ['', '0', '-1', '01.00', '1.001', '1e3', ' 1.00']) {
    assert.throws(() => parseMinorUnits(value, 2));
  }
});

test('formats integer minor units without floating-point rounding', () => {
  assert.equal(formatMinorUnits(12550n, 2), '125.50');
  assert.equal(formatMinorUnits(125n, 0), '125');
});
