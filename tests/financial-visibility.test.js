import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyFinancialVisibility } from '../src/js/financial-visibility.js';

test('financial values can be hidden and restored in the current view', () => {
  const amount = { textContent: '' };
  const count = { textContent: '' };
  const values = new Map([
    [amount, 'R$ 125,00'],
    [count, 'R$ 2.000,00'],
  ]);

  applyFinancialVisibility(values, false);
  assert.equal(amount.textContent, '••••••');
  assert.equal(count.textContent, '••••••');

  applyFinancialVisibility(values, true);
  assert.equal(amount.textContent, 'R$ 125,00');
  assert.equal(count.textContent, 'R$ 2.000,00');
});
