# Operations dashboard

Standalone Next.js app. No database, cloud account, credentials, or external UI library required.

## Local use

```sh
npm install
npm test
npm run dev
```

Open http://localhost:3107/experiments/operations. Development uses `.next-dev`; production uses `.next`. Stop the server with Ctrl+C. The root page links to the scratch route; dashboard promotion is intentionally separate.

## Data and API

- `public/service-usage.json`: unchanged source snapshot, publicly downloadable at `/service-usage.json`.
- `GET /api/summary`: latest date, three headline metrics, statuses, issue evidence, missing assessments, data-quality notes, and methodology. Optional query parameters: `service` (exact name), `from` and `to` (inclusive YYYY-MM-DD), and `search` (case-insensitive service or region substring). Filters intersect. Invalid dates, unknown services, reversed ranges, and repeated supported parameters return HTTP 400. No writes.
- `lib/metrics.mjs`: pure calculation shared by the page and API. Server-rendered TSX UI has no browser fetch waterfall; metric disclosures use native HTML. The error retry button is a client component.
- `lib/data.mjs`: imports the snapshot and computes once per module initialization. The page and GET endpoint render on request so URL filters apply. Replace the JSON and rebuild to publish an updated snapshot.

Response metrics: `spendUsd` (USD across the selected period), `errorRatePercent` (0 to 100), `servicesNeedingAttention` (distinct service count). `null` means unavailable, never zero. An empty dataset returns null metrics. A zero count with `Partial assessment` means no detected spikes among assessable services, not proof all services are healthy.

## Rules and limitations

Exact duplicate observations are removed. Missing p95 stays null. Invalid records are excluded with notes. Negative costs stay signed and flag affected daily cost as provisional. Case-conflicting names are preserved separately and excluded from anomaly assessment; identities are never guessed.

Default range is the latest day in the file. Dates are inclusive. Spend and weighted error rate cover the selected period. Attention assesses the latest recorded date inside that range, keeping the snapshot date consistent across service filters. The baseline can use earlier dates outside the selection but never dates after the assessed day. Filtering does not erase case-conflict warnings. No matching records yields null metrics. Latest day is not wall-clock today. Daily requests are service calls, not unique users. Error rate is summed errors divided by summed requests. Daily p95 is never averaged into a fleet percentile.

Anomaly baseline: previous 28 calendar days, same service and region, matching weekday/weekend. At least seven valid observations per metric. Median comparison with relative AND absolute thresholds:

- Latency greater than twice baseline and more than 100 ms higher.
- Error rate greater than twice baseline and more than 0.5 percentage points higher.
- Spend greater than 1.3 times baseline and more than $20 higher.

These initial heuristics are not SLOs or incident diagnoses. Spend alerts can reflect legitimate traffic increases. Sustained incidents can eventually shift the rolling baseline. Sparse history or missing current metrics are exposed as partial assessment. Current known service-name ambiguity affects payments assessment.

## Verification

`npm test` exercises real-data deterioration, deduplication, weighted rates, missing and invalid inputs, chronology, and distinct-service counting. `npm run build` checks production compilation and prerendering. `npm run typecheck` checks TSX. After building, `npm run test:http` briefly starts a production server on port 3118, verifies the API, page, and raw JSON, and stops the server. Both color themes follow the system preference. Native disclosure controls support keyboard use without client state. Browser and visual review require user approval and are not part of automated checks.
