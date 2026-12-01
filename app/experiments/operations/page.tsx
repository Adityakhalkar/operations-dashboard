import { availableDates, getSummary, serviceNames } from '../../../lib/data.mjs';

const money = (value: number | null) => value === null ? 'Unavailable' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const options: Record<string, string> = {};
  let summary;
  try {
    for (const key of ['service', 'from', 'to', 'search']) {
      if (Array.isArray(params[key])) throw new RangeError(`Repeated parameter: ${key}`);
      options[key] = params[key] || '';
    }
    summary = getSummary(options);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return <main><h1>Check your filters.</h1><p role="alert">{error.message}</p><a href="/experiments/operations">Reset filters</a></main>;
  }
  const { metrics, status } = summary;
  return <main>
    <header><p className="eyebrow">Operations / daily review</p><span className="snapshot">Historical snapshot</span></header>
    <h1>Operations, at a glance.</h1>
    <p className="intro">Spend and errors cover your selected dates. Service alerts assess {summary.date ?? 'no available day'}. Select a number to inspect the evidence.</p>
    <form className="filters" action="/experiments/operations" method="get">
      <label>Service<select name="service" defaultValue={options.service}><option value="">All services</option>{serviceNames.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
      <label>From<input type="date" name="from" defaultValue={summary.range.from ?? ''} min={availableDates.from} max={availableDates.to} /></label>
      <label>To<input type="date" name="to" defaultValue={summary.range.to ?? ''} min={availableDates.from} max={availableDates.to} /></label>
      <label className="search">Search<input type="search" name="search" defaultValue={options.search} placeholder="Service or region" /></label>
      <button type="submit">Apply filters</button><a href="/experiments/operations">Reset</a>
    </form>
    <p className="insight" role="status">{summary.issues.length ? `${summary.issues.map(issue => issue.service).filter((name, index, names) => names.indexOf(name) === index).join(', ')} needs attention. ${summary.issues[0].reasons.join(' and ')} compared with its recent baseline. Inspect services for evidence.` : metrics.spendUsd === null ? 'No records match these filters. Try another service, date range, or search.' : summary.unavailable.length ? 'Some services could not be assessed. Open service details for the missing data.' : 'No unusual increases detected among assessed services.'}</p>
    <section className="metrics" aria-label="Daily operations metrics">
      <details className="metric attention">
        <summary><span className="label">Services needing attention</span><span className="value">{metrics.servicesNeedingAttention ?? 'Unavailable'}</span><span className="status">{status.attention}</span><span className="action">Inspect services <span aria-hidden="true">↗</span></span></summary>
        <div className="evidence">
          {summary.issues.length ? summary.issues.map(issue => <article key={`${issue.service}-${issue.region}`}><h2>{issue.service}</h2><p>{issue.region}</p><p>{issue.reasons.join(' · ')}</p><dl><dt>Daily p95</dt><dd>{issue.current.p95_ms ?? 'Unavailable'} ms</dd><dt>Baseline median</dt><dd>{issue.baseline.latency ?? 'Unavailable'} ms</dd><dt>Error rate</dt><dd>{(issue.current.errors / issue.current.requests * 100).toFixed(2)}%</dd></dl></article>) : <p>No spikes detected among assessable services.</p>}
          {summary.unavailable.map((item, index) => <p key={index}>{item.service}: {item.reason}.</p>)}
          <p className="method">{summary.methodology}</p>
        </div>
      </details>
      <details className="metric">
        <summary><span className="label">{summary.range.from === summary.range.to ? 'Daily' : 'Period'} spend · USD</span><span className="value">{money(metrics.spendUsd)}</span><span className="status">{status.spend}</span><span className="action">Inspect spending <span aria-hidden="true">↗</span></span></summary>
        <div className="evidence"><p>Sum of recorded costs across the selected dates. Negative costs remain signed and provisional.</p><dl>{summary.services.map(row => <div className="pair" key={`${row.service}-${row.region}`}><dt>{row.service}</dt><dd>{money(row.cost_usd)}</dd></div>)}</dl></div>
      </details>
      <details className="metric">
        <summary><span className="label">Request error rate</span><span className="value">{metrics.errorRatePercent === null ? 'Unavailable' : `${metrics.errorRatePercent.toFixed(2)}%`}</span><span className="status">{status.reliability}</span><span className="action">Inspect reliability <span aria-hidden="true">↗</span></span></summary>
        <div className="evidence"><p>{summary.errors.toLocaleString('en-US')} errors across {summary.requests.toLocaleString('en-US')} service requests.</p><p>Summed errors divided by summed requests. These are service calls, not unique user journeys. A fleet average can hide a struggling service.</p></div>
      </details>
    </section>
    <footer><span>Daily aggregates. No live monitoring.</span><details className="quality"><summary>Data notes</summary>{!summary.quality.length && <p>No data issues flagged in this selection.</p>}<ul>{summary.quality.map((item, index) => <li key={index}>{[item.date, item.service, item.issue].filter(Boolean).join(' · ')}</li>)}</ul><p>Missing latency stays missing. Service identities are never guessed. Assessment uses limited history.</p></details></footer>
  </main>;
}
