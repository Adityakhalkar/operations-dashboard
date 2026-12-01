const dayMs = 86400000;
const weekend = date => [0, 6].includes(new Date(date).getUTCDay());
const median = values => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const sum = (rows, field) => rows.reduce((total, row) => total + row[field], 0);
const rate = row => row.requests ? row.errors / row.requests : null;

export function summarize(input, { service = '', from = '', to = '', search = '' } = {}) {
  if (!Array.isArray(input)) throw new Error('Expected an array of service records.');
  const seen = new Set(), rows = [], quality = [];
  for (const [index, row] of input.entries()) {
    if (!row || !/^\d{4}-\d{2}-\d{2}$/.test(row.date) || !Number.isFinite(Date.parse(row.date)) ||
        new Date(row.date).toISOString().slice(0, 10) !== row.date ||
        typeof row.service !== 'string' || !row.service.trim() || typeof row.region !== 'string' || !row.region.trim() ||
        !Number.isSafeInteger(row.requests) || row.requests < 0 || !Number.isSafeInteger(row.errors) ||
        row.errors < 0 || row.errors > row.requests || !Number.isFinite(row.cost_usd) ||
        (row.p95_ms !== null && (!Number.isFinite(row.p95_ms) || row.p95_ms < 0))) {
      quality.push({ index, issue: 'Invalid record excluded', date: row?.date ?? null });
      continue;
    }
    const record = Object.fromEntries(['date', 'service', 'region', 'requests', 'errors', 'p95_ms', 'cost_usd'].map(key => [key, row[key]]));
    const key = JSON.stringify(record);
    if (seen.has(key)) { quality.push({ index, date: row.date, service: row.service, issue: 'Exact duplicate removed' }); continue; }
    seen.add(key);
    rows.push(record);
    if (row.p95_ms === null) quality.push({ date: row.date, service: row.service, issue: 'Latency unavailable; left missing' });
    if (row.cost_usd < 0) quality.push({ date: row.date, service: row.service, issue: `Unresolved negative cost: ${row.cost_usd} USD; preserved` });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date));
  const names = new Set(rows.map(row => row.service));
  const ambiguous = new Set([...names].filter(name => [...names].some(other => other !== name && other.toLowerCase() === name.toLowerCase())));
  for (const name of ambiguous) quality.push({ service: name, issue: 'Case-conflicting service identity; excluded from anomaly assessment' });
  const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  if (service && !names.has(service)) throw new RangeError(`Unknown service: ${service}`);
  if (from && !validDate(from)) throw new RangeError(`Invalid start date: ${from}`);
  if (to && !validDate(to)) throw new RangeError(`Invalid end date: ${to}`);
  const end = to || rows.at(-1)?.date || null;
  const start = from || end;
  if (start && end && start > end) throw new RangeError(`Start date ${start} is after end date ${end}.`);
  const period = rows.filter(row => row.date >= start && row.date <= end);
  const date = period.at(-1)?.date ?? null;
  const matches = row => (!service || row.service === service) && `${row.service} ${row.region}`.toLowerCase().includes(search.trim().toLowerCase());
  const scoped = rows.filter(matches);
  const selected = period.filter(matches);
  const latest = scoped.filter(row => row.date === date);
  const groups = new Map();
  for (const row of scoped) {
    const key = JSON.stringify([row.service, row.region]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const issues = [], unavailable = [];
  for (const history of groups.values()) {
    const current = history.findLast(row => row.date === date);
    if (!current) { unavailable.push({ service: history[0].service, reason: 'No record on latest date' }); continue; }
    if (ambiguous.has(current.service)) { unavailable.push({ service: current.service, reason: 'Service identity needs review' }); continue; }
    const prior = history.filter(row => row.date < date && Date.parse(date) - Date.parse(row.date) <= 28 * dayMs && weekend(row.date) === weekend(date));
    const baselines = {
      latency: median(prior.map(row => row.p95_ms).filter(value => value !== null)),
      errorRate: median(prior.map(rate).filter(value => value !== null)),
      cost: median(prior.filter(row => row.cost_usd >= 0).map(row => row.cost_usd)),
    };
    const reasons = [];
    if (prior.length < 7) unavailable.push({ service: current.service, reason: 'Insufficient comparable history' });
    else {
      if (current.p95_ms !== null && prior.filter(row => row.p95_ms !== null).length >= 7 && current.p95_ms > baselines.latency * 2 && current.p95_ms - baselines.latency > 100) reasons.push('Latency elevated');
      if (current.requests > 0 && prior.filter(row => row.requests > 0).length >= 7 && rate(current) > baselines.errorRate * 2 && rate(current) - baselines.errorRate > 0.005) reasons.push('Error rate elevated');
      if (current.cost_usd >= 0 && prior.filter(row => row.cost_usd >= 0).length >= 7 && current.cost_usd > baselines.cost * 1.3 && current.cost_usd - baselines.cost > 20) reasons.push('Spend elevated');
    }
    if (current.p95_ms === null || current.cost_usd < 0 || !current.requests) unavailable.push({ service: current.service, reason: 'Some current metrics unavailable or unresolved' });
    if (reasons.length) issues.push({ service: current.service, region: current.region, reasons, current, baseline: baselines });
  }
  const requests = sum(selected, 'requests');
  const errors = sum(selected, 'errors');
  const serviceTotals = new Map();
  for (const row of selected) {
    const key = JSON.stringify([row.service, row.region]);
    const total = serviceTotals.get(key) || { service: row.service, region: row.region, costCents: 0 };
    total.costCents += Math.round(row.cost_usd * 100);
    serviceTotals.set(key, total);
  }
  const periodQuality = quality.filter(item => (!service || !item.service || item.service === service) && (!item.date || item.date >= start && item.date <= end) && (!item.service || `${item.service} ${rows.find(row => row.service === item.service)?.region ?? ''}`.toLowerCase().includes(search.trim().toLowerCase())));
  return {
    date,
    range: { from: start, to: end },
    filters: { service, search },
    metrics: {
      spendUsd: selected.length ? selected.reduce((total, row) => total + Math.round(row.cost_usd * 100), 0) / 100 : null,
      errorRatePercent: requests ? errors / requests * 100 : null,
      servicesNeedingAttention: latest.length ? new Set(issues.map(issue => issue.service)).size : null,
    },
    status: {
      spend: !selected.length ? 'No matching records' : selected.some(row => row.cost_usd < 0) ? 'Provisional cost' : issues.some(issue => issue.reasons.includes('Spend elevated')) ? 'Spend elevated on latest day' : 'Recorded spend',
      reliability: requests ? issues.some(issue => issue.reasons.includes('Error rate elevated')) ? 'Errors elevated' : 'No error spike detected' : 'No traffic to assess',
      attention: !latest.length ? 'No data' : unavailable.length ? 'Partial assessment' : issues.length ? 'Needs investigation' : 'No spikes detected',
    },
    requests, errors, issues, unavailable, quality: periodQuality,
    services: [...serviceTotals.values()].map(({ costCents, ...row }) => ({ ...row, cost_usd: costCents / 100 })),
    methodology: 'Prior 28 days, matching weekday/weekend, minimum 7 valid observations per metric. Median baseline. Latency: >2x and >100ms increase. Error rate: >2x and >0.5 percentage-point increase. Spend: >1.3x and >$20 increase. Heuristics, not SLOs. Distinct services counted once.',
  };
}
