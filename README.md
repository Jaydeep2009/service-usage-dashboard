# ServicePulse

An operations dashboard for the ID8NXT assessment. Compare traffic, failures
and latency across eight services, then inspect the highest-priority change.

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

![ServicePulse showing the search investigation, daily trends and service comparison](docs/dashboard.png)

## Read the dashboard

Search narrows the selected services. Dates are inclusive. Select a service in the
comparison table to inspect its daily history. Coverage opens the quality report.

| KPI | Calculation over selected observations |
| --- | --- |
| Observed requests | Sum of `requests` |
| Error rate | 100 × sum of `errors` / sum of `requests`. Unavailable at zero traffic. |
| Failed requests | Sum of `errors` |

## Data decisions

The [original file](data/service-usage.json) stays untouched. Of 241 rows, 239
are usable. The quality panel preserves the evidence behind exclusions.

- The October 12 payments duplicate counts once. Names are trimmed and lowercased.
  When measurements conflict for the same service, region and date, we prefer
  the single row whose original name already matches the normalized spelling.
  If there is no unique match, all contenders are quarantined.
  The October 19 `Payments-API` row conflicts with `payments-api`. Its identity
  is uncertain, so it cannot fill the missing `web-gateway` day.
- Coverage counts distinct service-days, assuming daily reporting. A missing
  service breaks the selected trend lines. Totals retain observed traffic.
- Observed spend excludes a negative $130.28 entry that could be a billing credit.
  Two missing latency readings are excluded only from latency calculations.
  Latency is the median of available reported P95 values.
  Computing a request-level P95 would require latency distributions.

## Investigation rules

The [rules](src/lib/investigations.ts) compare the final seven selected calendar
days with the preceding seven. Shorter selections show insufficient data.

- **Reliability** requires traffic every day. The recent weighted rate and at least
  four recent daily rates must each exceed the baseline week's weighted rate
  by at least 0.20 percentage points and 25% relative.
- **Latency** independently requires five reported days per week and increases of
  at least 50 ms and 30% in median daily reported P95. Both checks use only
  their absolute thresholds when the baseline is zero.
- **Estimated additional failures** equal recent failures minus recent requests
  multiplied by the baseline failure fraction. This estimates impact without
  assigning a cause. Services with both signals rank first, then estimated
  additional failures and recent traffic break ties.

These heuristics can miss recent spikes. With service objectives and incident
history, I would calibrate thresholds per service and test against known incidents.

## How Codex was used

Codex helped profile the JSON, plan the implementation, build the dashboard and
run tests. I challenged the initial plan by prioritizing failure volume over unit
cost, asking for independent reliability and latency checks, and questioning
whether a quiet week implies health. A separate review with Codex recalculated
results from the raw JSON and uncovered threshold rounding, coverage, region
attribution, keyboard focus and response-handling issues. Those findings guided
the final fixes.
