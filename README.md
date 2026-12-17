# ServicePulse

An operations dashboard for analysing service usage,
reliability and performance across eight services.

Built for the ID8NXT full-stack engineering assessment.

## Run locally

From the repository root with Node.js 24 and npm, run

```sh
npm run demo
```

Open [ServicePulse](http://127.0.0.1:3000). The demo installs the locked dependencies
with `npm ci`, checks TypeScript, builds React and starts Express. The first install
needs npm registry access. Stop with Ctrl+C.

After installation, use `npm run dev` for development, `npm test` for Vitest,
`npm run typecheck` for all TypeScript sources and `npm run build` for a checked
frontend build. The server loads the local JSON once and serves the cleaned
observations and quality report at [GET /api/usage](http://127.0.0.1:3000/api/usage).

## Read the dashboard

Search narrows the selected services. Dates are inclusive. Select a service in the
comparison table to inspect its daily history. Coverage opens the quality report.

- Requests and failures are observed sums. Error rate is 100 × total failures
  divided by total requests. Zero requests leave the rate unavailable.
- Latency is the median of available reported P95 values. Computing a request-level
  P95 would require latency distributions. Observed costs exclude possible credits
  pending confirmation. Missing metrics do not discard the rest of the observation.
- Coverage assumes each service reports every calendar day. Incomplete days break
  the trend lines to avoid comparing different service mixes.
- Exact duplicates count once. If measurements conflict for a normalized service,
  region and date, only a unique already trimmed, lowercase spelling takes priority.
  Otherwise all conflicting rows are quarantined. The original records remain
  available in the quality report.

## Investigation rules

The [comparison rules](src/lib/investigations.ts) independently compare the last
seven selected days with the previous seven. Reliability requires daily traffic
and a weighted rate increase of at least 0.20 percentage points and 25%, sustained
on at least four days. Latency requires five reported days per week and an increase
of at least 50 ms and 30% in median daily P95. A zero baseline uses the absolute
threshold. Two signals take priority, followed by estimated excess failures at
recent traffic volume, then recent requests.

These are triage heuristics. No deterioration detected does not establish service
health. With service objectives and incident history, I would calibrate the
thresholds per service and test them against known incidents.
