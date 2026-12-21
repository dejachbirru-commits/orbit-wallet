import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMinorUnits, formatMinorUnits } from '../src/money.js';
import { resolvePaymentRail } from '../src/payment-rails.js';

test('parses and formats minor units without floating-point rounding', () => {
  assert.equal(parseMinorUnits('123.45', 2), 12345n);
  assert.equal(parseMinorUnits('123', 0), 123n);
  assert.equal(parseMinorUnits('1.234', 3), 1234n);
  assert.equal(formatMinorUnits(12345n, 2), '123.45');
  assert.equal(formatMinorUnits(1234n, 3), '1.234');
});

test('rejects malformed, zero and over-precision amounts', () => {
  for (const value of ['0', '-1', '1e3', '1.001', ' 2 ', 'NaN']) {
    assert.throws(() => parseMinorUnits(value, 2));
  }
  assert.throws(() => parseMinorUnits('1', -1));
  assert.throws(() => parseMinorUnits('1', 7));
});

test('fails closed when no payment provider adapter is configured', () => {
  assert.throws(() => resolvePaymentRail({
    sourceCountry: 'US', targetCountry: 'GB',
    sourceCurrency: 'USD', targetCurrency: 'GBP',
    amountMinor: 10000n, environment: 'production'
  }), /No production rail is approved/);
});

const sandboxAdapter = {
  id: 'example-sandbox',
  status: 'enabled',
  environment: 'sandbox',
  corridors: [{ sourceCountry: 'US', targetCountry: 'GB' }],
  currencies: ['USD', 'GBP'],
  capabilities: ['cross_border_transfer']
};

test('selects only an enabled adapter matching exact corridor and capability', () => {
  const route = resolvePaymentRail({
    sourceCountry: 'us', targetCountry: 'gb',
    sourceCurrency: 'usd', targetCurrency: 'gbp',
    amountMinor: '10000', environment: 'sandbox',
    adapters: [sandboxAdapter]
  });
  assert.equal(route.adapterId, 'example-sandbox');
  assert.equal(route.amountMinor, '10000');
  assert.equal(route.sourceCurrency, 'USD');
});

test('production routing requires executed contract, compliance, settlement and security approval', () => {
  const production = {
    ...sandboxAdapter,
    environment: 'production',
    contractStatus: 'executed',
    complianceStatus: 'approved',
    settlementStatus: 'verified',
    securityReviewStatus: 'passed'
  };
  assert.equal(resolvePaymentRail({
    sourceCountry: 'US', targetCountry: 'GB',
    sourceCurrency: 'USD', targetCurrency: 'GBP',
    amountMinor: 100n, environment: 'production',
    adapters: [production]
  }).adapterId, 'example-sandbox');
  assert.throws(() => resolvePaymentRail({
    sourceCountry: 'US', targetCountry: 'GB',
    sourceCurrency: 'USD', targetCurrency: 'GBP',
    amountMinor: 100n, environment: 'production',
    adapters: [{ ...production, settlementStatus: 'pending' }]
  }), /No production rail/);
});

test('does not route an unconfigured corridor or currency', () => {
  assert.throws(() => resolvePaymentRail({
    sourceCountry: 'US', targetCountry: 'CA',
    sourceCurrency: 'USD', targetCurrency: 'CAD',
    amountMinor: 100n, environment: 'sandbox',
    adapters: [sandboxAdapter]
  }), /No sandbox rail/);
});
