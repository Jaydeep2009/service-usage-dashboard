import { useMemo, useState } from "react";
import type { DateRange, UsageReport } from "../shared/usage.ts";
import { pct, period } from "./format.ts";
import { Icon } from "./Icon.tsx";
import { selectUsage, type Filters, type Selection } from "./lib/analytics.ts";
import { investigate } from "./lib/investigations.ts";
import { Investigations, Services } from "./Services.tsx";
import { Metrics, Trends } from "./Trends.tsx";

function Quality({ selection, report }: { selection: Selection; report: UsageReport }) {
  const global = report.meta.quality;
  const { coverage, issues, quarantined } = selection;
  const records = [...issues, ...quarantined];
  return <details id="quality" className="card quality">
    <summary><Icon name="database" size={18} />Data quality
      <span>{coverage.observedServiceDays} / {coverage.expectedServiceDays} service-days observed</span>
      <Icon name="down" />
    </summary>
    <div className="quality-body">
      <h3>Current selection</h3>
      <p>{coverage.missingServiceDays.length} missing service-days · {issues.length} quality notes · {quarantined.length} quarantined</p>
      {coverage.missingServiceDays.map(gap =>
        <p key={gap.date + gap.service}>Missing · {gap.service} · {gap.date}</p>)}
      {records.map((record, index) => <details key={index}>
        <summary>{("kind" in record ? record.kind : record.reason).replaceAll("-", " ")} · Original record</summary>
        <pre>{JSON.stringify(record.original, null, 2)}</pre>
      </details>)}
      <h3>Entire dataset</h3>
      <p>{global.usableRecords} usable rows from {global.rawRecords} · {global.coverage.observedServiceDays} of {global.coverage.expectedServiceDays} service-days · {global.quarantined.length} quarantined</p>
      <p>{global.issues.filter(issue => issue.kind.endsWith("duplicate")).length} duplicate copies ·{" "}
        {global.issues.filter(issue => issue.kind.endsWith("latency")).length} unavailable latency readings ·{" "}
        {global.issues.filter(issue => issue.kind === "ambiguous-cost").length} possible billing credits</p>
      <p>Duplicate copies count once. Conflicting rows are quarantined unless one has a unique canonical service spelling.
        Unresolved identities are listed under their normalized names without adding their traffic.</p>
      <p>A negative cost may be a credit. Unavailable cost and latency readings affect only their own metrics.
        Each reported P95 has equal weight in the median. A request-level P95 cannot be recovered from daily percentiles.</p>
      <p>Coverage assumes one observation per service each day. Incomplete service-days are gaps in the charts.
        Totals still include all observed traffic.</p>
    </div>
  </details>;
}

export function Header({ range }: { range?: DateRange | null }) {
  return <header>
    <div className="wrap flex items-center justify-between gap-3">
      <div className="brand"><span><Icon name="pulse" size={24} /></span>ServicePulse</div>
      {range && <div className="dataset"><Icon name="database" size={16} />
        <span>Dataset</span>{period(range)}, {range.to.slice(0, 4)}</div>}
    </div>
  </header>;
}

export function Dashboard({ report, range }: { report: UsageReport; range: DateRange }) {
  const defaults = { ...range, service: "", search: "" };
  const [filters, set] = useState<Filters>(defaults);
  const valid = filters.from >= range.from && filters.to <= range.to && filters.from <= filters.to;
  const selection = useMemo(() => selectUsage(report, valid ? filters : defaults), [report, filters, valid]);
  const { coverage, summaries, rows, trend } = selection;
  const services = valid ? investigate(summaries, filters) : [];
  const covered = coverage.expectedServiceDays;
  const incomplete = coverage.missingServiceDays.length > 0;
  const reset = () => set(defaults);
  const inspect = (service: string) => {
    set({ ...filters, service, search: "" });
    document.getElementById("overview")?.focus();
  };
  function showQuality() {
    const panel = document.querySelector<HTMLDetailsElement>("#quality");
    if (panel) {
      panel.open = true;
      panel.querySelector("summary")?.focus();
      panel.scrollIntoView({ block: "start" });
    }
  }
  return <main className="wrap">
    <div className="overview flex items-center justify-between gap-2 flex-wrap">
      <h1 id="overview" tabIndex={-1}>{filters.service || "Service overview"}</h1>
      {valid && covered > 0 && <button className="coverage" onClick={showQuality}>
        <Icon name="database" size={15} />Coverage
        <b>{pct(100 * coverage.observedServiceDays / covered, 1)}</b><Icon name="right" size={14} />
      </button>}
    </div>

    <div className="filters">
      <label className="control dropdown">
        <Icon name="layers" /><select aria-label="Service" value={filters.service}
          onChange={e => set({ ...filters, service: e.target.value })}>
          <option value="">All services</option>
          {report.meta.services.map(name => <option key={name}>{name}</option>)}
        </select><Icon name="down" size={15} />
      </label>
      <div className="control range">
        <input type="date" aria-label="Start date" min={range.from} max={range.to} value={filters.from}
          onChange={e => set({ ...filters, from: e.target.value })} />
        <span>–</span>
        <input type="date" aria-label="End date" min={range.from} max={range.to} value={filters.to}
          onChange={e => set({ ...filters, to: e.target.value })} />
      </div>
      <label className="control search">
        <Icon name="search" size={18} />
        <input type="search" aria-label="Search services" placeholder="Search services" value={filters.search}
          onChange={e => set({ ...filters, search: e.target.value })} />
      </label>
      <button className="reset" onClick={reset}><Icon name="reset" size={16} />Reset</button>
    </div>

    {!valid || !rows.length ? <section className="card empty" role="status">
      <h2>{!valid ? "Check the date range" : !summaries.length ? "No matching services" : "No observations for this selection"}</h2>
      <p>{!valid ? `Choose dates within ${period(range)} in chronological order.` :
        !summaries.length ? "Try a different service or search term." : "Missing days have no reported traffic or latency."}</p>
      <button className="text-button" onClick={reset}>Reset filters</button>
    </section> : <>
      <Metrics selection={selection} />
      <Investigations services={services} inspect={inspect} selected={filters.service} />
      <div>
        <div className="section-title"><h2>Daily trends</h2>
          {incomplete && <button onClick={showQuality}><Icon name="info" size={14} />
            <span>Observed totals · Gaps on incomplete days</span></button>}
        </div>
        <Trends data={trend} />
      </div>
      <Services services={services} inspect={inspect} selected={filters.service} />
    </>}
    {valid && <Quality selection={selection} report={report} />}
  </main>;
}
