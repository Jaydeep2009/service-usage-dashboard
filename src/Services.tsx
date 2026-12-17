import { useState } from "react";
import { ms, money, number, pct, period } from "./format.ts";
import { Icon } from "./Icon.tsx";
import { RULES, type Service } from "./lib/investigations.ts";

type Props = {
  services: Service[];
  inspect: (name: string) => void;
  selected: string;
};

const noAlert = "No sustained deterioration detected.";

function status(row: Service) {
  if (row.severity === 2) return "High priority";
  if (row.comparison?.reliability) return "Rising errors";
  if (row.comparison?.latency) return "Rising latency";
  if (row.comparison?.reliability == null || row.comparison.latency == null) return "Insufficient data";
  return noAlert;
}

export function Investigations({ services, inspect, selected }: Props) {
  const alerts = services.filter(row => row.severity);
  const first = services[0]?.comparison;
  const incomplete = services.filter(row => row.comparison?.reliability == null || row.comparison.latency == null);
  if (!alerts.length) {
    const insufficient = incomplete.length === services.length;
    return <section className="card notice flex items-center gap-3" aria-label="Investigation status">
      <Icon name="info" size={20} />
      <div>
        <h2>{insufficient ? "Insufficient data for comparison" : noAlert}</h2>
        <p>{!first ? `Select at least ${2 * RULES.windowDays} days to compare two full weeks.` :
          `${period(first.recent.range)} compared with ${period(first.previous.range)}.`}
          {first && incomplete.length > 0 && " Some metrics lack sufficient daily observations."}</p>
        {!insufficient && <p>Recent spikes may not yet meet the weekly comparison criteria.</p>}
      </div>
    </section>;
  }
  return <section aria-label="Priority investigations" className="grid gap-3">
    {alerts.map(row => {
      const { previous, recent, reliability, latency, elevatedDays, excessErrors } = row.comparison!;
      const estimated = Math.round(excessErrors);
      const focused = selected === row.service;
      return <article key={row.service} className={`investigation level-${row.severity}`}>
        <span className="warning-icon"><Icon name="alert" size={21} /></span>
        <div className="min-w-0">
          <div className="flex items-center gap-x-3 gap-y-1 flex-wrap">
            <h2>Investigate {row.service}</h2>
            <span className="badge">{status(row)}</span>
            <span className="dates">{period(previous.range)} vs {period(recent.range)}</span>
          </div>
          <div className="evidence">
            {reliability && <span>Error rate <b>{pct(previous.errorRate, 2)} → {pct(recent.errorRate, 2)}</b></span>}
            {latency && <span>Median reported P95 <b>{ms(previous.latency)} → {ms(recent.latency)}</b></span>}
            {reliability === null && <span>Insufficient error data</span>}
            {latency === null && <span>Insufficient latency data</span>}
          </div>
          {reliability && estimated > 0 && <p className="mb-1 flex flex-wrap gap-x-3">
            <strong className="text-slate-800">Estimated additional failures · {number(estimated)}</strong>
            <span>The baseline applies the previous week’s error rate to recent traffic.</span>
          </p>}
          <p>{reliability && `Errors were elevated on ${elevatedDays} of ${RULES.windowDays} days. `}
            {reliability && latency ? "Review recent deployments, error logs and slow dependency calls." :
              reliability ? "Compare error logs with recent deployments." : "Inspect slow traces and dependency timings."}</p>
        </div>
        <button className="inspect" onClick={() => inspect(focused ? "" : row.service)}>
          {focused ? "All services" : "Inspect service"} <Icon name="arrow" />
        </button>
      </article>;
    })}
  </section>;
}

const columns = [
  ["service", "Service"], ["requests", "Requests"], ["errors", "Failed requests"],
  ["errorRate", "Error rate"], ["medianP95", "Median reported P95"], ["cost", "Observed cost"],
  ["severity", "Deterioration"],
] as const;

type Column = typeof columns[number][0];

export function Services({ services, inspect, selected }: Props) {
  const [sort, setSort] = useState<{ key: Column; asc: boolean }>({ key: "severity", asc: false });
  const sorted = [...services].sort((a, b) => {
    if (sort.key !== "service" && sort.key !== "severity" && (!a.days || !b.days)) {
      return Number(!a.days) - Number(!b.days);
    }
    const x = a[sort.key], y = b[sort.key];
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    return (x < y ? -1 : x > y ? 1 : 0) * (sort.asc ? 1 : -1);
  });
  const detail = selected ? services[0] : null;
  return <section className="card services">
    <div className="flex items-center justify-between gap-2">
      <h2>Service comparison <span className="count">{services.length}</span></h2>
      {selected ? <button className="text-button" onClick={() => inspect("")}>All services</button>
        : <span className="text-xs text-slate-500">Select a service to inspect</span>}
    </div>
    <div className="mobile-sort">
      <label>Sort by
        <select value={sort.key} onChange={event => {
          const key = event.target.value as Column;
          setSort({ key, asc: key === "service" });
        }}>
          {columns.map(([key, title]) => <option key={key} value={key}>{title}</option>)}
        </select>
      </label>
      <button onClick={() => setSort({ ...sort, asc: !sort.asc })}>
        <Icon name="sort" size={14} />{sort.asc ? "Ascending" : "Descending"}
      </button>
    </div>
    <div className="overflow-x-auto">
      <table>
        <thead><tr>{columns.map(([key, title]) =>
          <th key={key} aria-sort={key !== sort.key ? "none" : sort.asc ? "ascending" : "descending"}>
            <button onClick={() => setSort({ key, asc: sort.key === key ? !sort.asc : key === "service" })}>
              {title}{key === sort.key ? (sort.asc ? " ↑" : " ↓") : <Icon name="sort" size={13} />}
            </button>
          </th>)}</tr></thead>
        <tbody>{sorted.map(row => <tr key={row.service}>
          <th scope="row">
            {selected ? row.service :
              <button onClick={() => inspect(row.service)}>{row.service} <Icon name="right" size={14} /></button>}
            {row.days < row.expectedDays &&
              <span className="block text-xs font-medium text-amber-800">{row.days}/{row.expectedDays} days observed</span>}
          </th>
          <td data-label="Requests">{row.days ? number(row.requests) : "—"}</td>
          <td data-label="Failed requests">{row.days ? number(row.errors) : "—"}</td>
          <td data-label="Error rate">{pct(row.errorRate)}</td>
          <td data-label="Median reported P95">{ms(row.medianP95)}{row.latencyCount < row.observations.length && "*"}</td>
          <td data-label="Observed cost">{money(row.cost)}{row.costCount < row.observations.length && "*"}</td>
          <td><span className={`status level-${row.severity}`}>{status(row)}</span></td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className="table-note">
      {detail && <p>{detail.regions.join(", ")} · {detail.days} days observed · {detail.latencyCount} latency reports · {detail.costCount} cost reports</p>}
      {services.some(row => Math.min(row.costCount, row.latencyCount) < row.observations.length)
        && <p>* Based on available measurements only.</p>}
      <details>
        <summary>How comparisons work</summary>
        <p>Each service’s last {RULES.windowDays} selected days are compared with the previous {RULES.windowDays}.
          These are triage heuristics, not service objectives.</p>
        <p>Error rate needs traffic on every day. The weekly rate and at least {RULES.elevatedDays} daily rates must rise
          by {RULES.errorPoints} percentage points and {RULES.errorRelative * 100}% over the previous weighted rate.</p>
        <p>Median daily reported P95 needs {RULES.latencyDays} days per week and a rise of at least {RULES.latencyMs} ms
          and {RULES.latencyRelative * 100}%. At a zero baseline only the absolute threshold applies.
          The two checks run independently.</p>
      </details>
    </div>
  </section>;
}
