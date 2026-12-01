import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { summarize } from '../lib/metrics.mjs';

const source = JSON.parse(readFileSync(new URL('../public/service-usage.json', import.meta.url)));
const row = (overrides = {}) => ({ date: '2026-10-30', service: 'example', region: 'test', requests: 1000, errors: 10, p95_ms: 100, cost_usd: 10, ...overrides });

test('service and inclusive date filters recompute spend and weighted error rate', () => {
  const records = [row({ date: '2026-10-28', cost_usd: 500 }), row({ date: '2026-10-29', requests: 10, errors: 5, cost_usd: 2 }), row({ requests: 990, errors: 0, cost_usd: 8 }), row({ service: 'other', cost_usd: 999 })];
  const result = summarize(records, { service: 'example', from: '2026-10-29', to: '2026-10-30' });
  assert.equal(result.metrics.spendUsd, 10);
  assert.equal(result.metrics.errorRatePercent, 0.5);
  assert.deepEqual(result.services, [{ service: 'example', region: 'test', cost_usd: 10 }]);
});

test('search matches service or region case-insensitively and intersects service selection', () => {
  assert.equal(summarize(source, { search: ' SEARCH ' }).metrics.spendUsd, 132.04);
  assert.equal(summarize(source, { search: 'EU-WEST' }).services[0].service, 'reports');
  assert.equal(summarize(source, { search: 'search', service: 'reports' }).metrics.spendUsd, null);
  assert.equal(summarize(source, { search: 'absent' }).metrics.errorRatePercent, null);
});

test('filtering preserves identity warnings, snapshot date, and prior baseline history', () => {
  const search = summarize(source, { service: 'search' });
  assert.equal(search.metrics.servicesNeedingAttention, 1);
  assert.equal(search.issues[0].baseline.latency, summarize(source).issues[0].baseline.latency);
  assert.equal(summarize(source, { service: 'payments-api' }).status.attention, 'Partial assessment');
  const alias = summarize(source, { service: 'Payments-API' });
  assert.equal(alias.date, '2026-10-30');
  assert.equal(alias.metrics.spendUsd, null);
  assert.equal(alias.metrics.servicesNeedingAttention, null);
  assert.equal(summarize(source, { from: '2027-01-01', to: '2027-01-02' }).date, null);
});

test('bad filters reject explicitly and data notes follow selected dates', () => {
  assert.throws(() => summarize(source, { from: '2026-02-30' }), /Invalid start date/);
  assert.throws(() => summarize(source, { from: '2026-10-30', to: '2026-10-01' }), /after end date/);
  assert.throws(() => summarize(source, { service: 'unknown' }), /Unknown service: unknown/);
  const result = summarize(source, { service: 'search', from: '2026-10-09', to: '2026-10-09' });
  assert.equal(result.metrics.spendUsd, -130.28);
  assert.equal(result.status.spend, 'Provisional cost');
  assert.equal(result.quality.length, 1);
});

test('real data preserves original, removes duplicate, and detects search deterioration', () => {
  const original = JSON.stringify(source);
  const result = summarize(source, { from: '2026-10-01', to: '2026-10-30' });
  assert.equal(result.date, '2026-10-30');
  assert.equal(result.metrics.servicesNeedingAttention, 1);
  assert.equal(result.issues[0].service, 'search');
  assert.deepEqual(result.issues[0].reasons, ['Latency elevated', 'Error rate elevated']);
  assert.equal(result.quality.filter(item => item.issue === 'Exact duplicate removed').length, 1);
  assert.equal(result.quality.filter(item => item.issue.startsWith('Latency unavailable')).length, 2);
  assert.equal(JSON.stringify(source), original);
});

test('rates are weighted by requests, and exact duplicates do not change totals', () => {
  const small = row({ requests: 10, errors: 5 });
  const large = row({ service: 'large', requests: 990, errors: 0 });
  const result = summarize([small, large, { ...small }]);
  assert.equal(result.metrics.errorRatePercent, 0.5);
  assert.equal(result.metrics.spendUsd, 20);
});

test('missing, zero traffic, negative cost, invalid input, and empty data stay explicit', () => {
  const result = summarize([row({ p95_ms: null, requests: 0, errors: 0, cost_usd: -20 })]);
  assert.equal(result.metrics.errorRatePercent, null);
  assert.equal(result.metrics.spendUsd, -20);
  assert.equal(result.status.spend, 'Provisional cost');
  assert.equal(result.status.attention, 'Partial assessment');
  assert.ok(result.quality.some(item => item.issue.startsWith('Latency unavailable')));
  assert.equal(summarize([]).metrics.servicesNeedingAttention, null);
  assert.equal(summarize([row({ errors: 1001 })]).date, null);
  assert.equal(summarize([row({ date: '2026-02-30' })]).date, null);
  assert.throws(() => summarize({}), /Expected an array/);
});

test('no future leakage, input order independence, and no alerts without sufficient history', () => {
  const result = summarize(source);
  assert.deepEqual(summarize([...source].reverse()).metrics, result.metrics);
  assert.equal(summarize([row({ p95_ms: 9999 })]).metrics.servicesNeedingAttention, 0);
  assert.equal(summarize(source.filter(item => item.date <= '2026-10-20')).metrics.servicesNeedingAttention, 0);
});

test('a service is counted once even when several regions and metrics trigger', () => {
  const history = Array.from({ length: 28 }, (_, index) => row({ date: `2026-10-${String(index + 1).padStart(2, '0')}` }));
  const current = row({ p95_ms: 500, errors: 80, cost_usd: 60 });
  const result = summarize([...history, current, ...history.map(item => ({ ...item, region: 'other' })), { ...current, region: 'other' }]);
  assert.equal(result.issues.length, 2);
  assert.equal(result.metrics.servicesNeedingAttention, 1);
  assert.equal(result.issues[0].reasons.length, 3);
});
