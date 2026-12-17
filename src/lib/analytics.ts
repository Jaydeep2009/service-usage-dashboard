import { calendarDays, coverage } from "../../shared/calendar.ts";
import type { DateRange, Observation, UsageReport } from "../../shared/usage.ts";

export interface Filters extends DateRange {
  service: string;
  search: string;
}

export function median(values: number[]): number | null {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  return n ? (sorted[Math.floor((n - 1) / 2)]! + sorted[Math.floor(n / 2)]!) / 2 : null;
}

export function aggregate(rows: Observation[]) {
  const requests = rows.reduce((sum, row) => sum + row.requests, 0);
  const errors = rows.reduce((sum, row) => sum + row.errors, 0);
  const costs = rows.flatMap(row => row.cost_usd === null ? [] : [row.cost_usd]);
  const latency = rows.flatMap(row => row.p95_ms === null ? [] : [row.p95_ms]);
  return {
    requests, errors,
    errorRate: requests ? 100 * errors / requests : null,
    medianP95: median(latency),
    latencyCount: latency.length,
    cost: costs.length ? costs.reduce((sum, cost) => sum + cost, 0) : null,
    costCount: costs.length,
  };
}

export function dailyTrend(rows: Observation[], range: DateRange, serviceCount: number) {
  return calendarDays(range).map(date => {
    const day = rows.filter(row => row.date === date);
    // Keep incomplete days in observed totals, but break the line when the service mix changes.
    if (!day.length || new Set(day.map(row => row.service)).size < serviceCount) {
      return { date, requests: null, errors: null, errorRate: null, medianP95: null };
    }
    return { date, ...aggregate(day) };
  });
}

export function selectUsage({ data, meta }: UsageReport, filters: Filters) {
  const query = filters.search.trim().toLowerCase();
  const services = meta.services.filter(name =>
    (!filters.service || name === filters.service) && name.includes(query)
  );
  const matches = (date: string, service: string) =>
    date >= filters.from && date <= filters.to && services.includes(service);
  const rows = data.filter(row => matches(row.date, row.service));
  const trend = dailyTrend(rows, filters, services.length);
  const inSelection = ({ original }: { original: unknown }) => {
    if (!original || typeof original !== "object") return false;
    const { date, service } = original as Record<string, unknown>;
    return typeof date === "string" && typeof service === "string"
      && matches(date, service.trim().toLowerCase());
  };

  return {
    rows,
    totals: aggregate(rows),
    trend,
    coverage: coverage(rows, services, filters),
    issues: meta.quality.issues.filter(inSelection),
    quarantined: meta.quality.quarantined.filter(inSelection),
    summaries: services.map(service => {
      const observations = rows.filter(row => row.service === service);
      return {
        service, observations,
        days: new Set(observations.map(row => row.date)).size,
        expectedDays: trend.length,
        regions: [...new Set(observations.map(row => row.region))].sort(),
        ...aggregate(observations),
      };
    }),
  };
}

export type Selection = ReturnType<typeof selectUsage>;
