import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  getDashboardPeriodRange,
  outstandingSalesCents,
  sumInCents,
  toCents,
} from '../src/js/dashboard-metrics.js';

test('dashboard date ranges use inclusive local-calendar dates and weeks start on Monday', () => {
  assert.deepEqual(getDashboardPeriodRange('today', '2026-12-05'), {
    start: '2026-12-05',
    end: '2026-12-05',
  });
  assert.deepEqual(getDashboardPeriodRange('week', '2026-12-06'), {
    start: '2026-11-30',
    end: '2026-12-06',
  });
  assert.deepEqual(getDashboardPeriodRange('month', '2026-12-05'), {
    start: '2026-12-01',
    end: '2026-12-05',
  });
  assert.throws(() => getDashboardPeriodRange('year', '2026-12-05'), /desconhecido/);
  assert.throws(() => getDashboardPeriodRange('today', '2026-02-31'), /AAAA-MM-DD/);
});

test('money summaries add integer cents and exclude paid or cancelled balances', () => {
  assert.equal(toCents(0.1 + 0.2), 30);
  assert.equal(sumInCents([{ amount: 10.1 }, { amount: 0.2 }]), 1030);
  assert.equal(outstandingSalesCents([
    { total: 29.99, paid: 13 },
    { total: 50, paid: 50, status: 'paid' },
    { total: 99, paid: 0, status: 'cancelled' },
  ]), 1699);
});
