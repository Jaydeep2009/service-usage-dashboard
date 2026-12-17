import { isDeepStrictEqual } from "node:util";
import type {
  DateRange, Observation, QualityIssue, QuarantinedRow, ServiceDay, UsageReport,
} from "../shared/usage.ts";

type Row = Record<string, unknown>;
type Candidate = Omit<Observation, "p95_ms" | "cost_usd"> & {
  original: Row;
};

function isRow(value: unknown): value is Row {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function nonnegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

// Coverage counts service-days, even if a service eventually spans multiple regions.
function coverage(data: Observation[], services: string[], range: DateRange | null) {
  const observed = new Set(data.map(row => JSON.stringify([row.service, row.date])));
  const missingServiceDays: ServiceDay[] = [];
  if (range) {
    const day = new Date(range.from);
    const end = Date.parse(range.to);
    while (day.getTime() <= end) {
      const date = day.toISOString().slice(0, 10);
      for (const service of services) {
        if (!observed.has(JSON.stringify([service, date]))) missingServiceDays.push({ service, date });
      }
      day.setUTCDate(day.getUTCDate() + 1);
    }
  }
  return {
    expectedServiceDays: observed.size + missingServiceDays.length,
    observedServiceDays: observed.size,
    missingServiceDays,
  };
}

// One observation is expected per normalized service, region and calendar day.
// Only a unique, already canonical spelling wins a conflict. Never infer a
// different service from its traffic profile, or use file order as a tie-breaker.
function resolve(group: Candidate[], issues: QualityIssue[], quarantined: QuarantinedRow[]) {
  if (group.length === 1) return group[0];
  const canonical = group.filter(row => row.original.service === row.service);
  const winner = canonical.length === 1 ? canonical[0] : undefined;
  const comparable = (row: Candidate) => ({ ...row.original, service: row.service });
  const first = group[0]!;
  const equivalent = group.every(row => isDeepStrictEqual(comparable(row), comparable(first)));

  if (equivalent) {
    // Equivalent spellings share all measurements. Choose a reproducible audit record.
    const keep = winner ?? group.reduce((a, b) =>
      String(a.original.service) < String(b.original.service) ? a : b
    );
    for (const row of group) {
      if (row !== keep) issues.push({ kind: "equivalent-duplicate", original: row.original });
    }
    return keep;
  }

  for (const row of group) {
    if (row !== winner) quarantined.push({ reason: "conflicting-identity", original: row.original });
  }
  return winner;
}

function toObservation({ original, ...fields }: Candidate, issues: QualityIssue[]): Observation {
  if (original.service !== fields.service) issues.push({ kind: "normalized-service", original });

  const latency = original.p95_ms;
  if (!nonnegative(latency)) {
    issues.push({ kind: latency == null ? "missing-latency" : "invalid-latency", original });
  }

  const cost = original.cost_usd;
  if (!nonnegative(cost)) {
    // A negative charge may be a legitimate billing credit. Preserve it for review.
    const negative = typeof cost === "number" && Number.isFinite(cost) && cost < 0;
    issues.push({ kind: negative ? "ambiguous-cost" : "invalid-cost", original });
  }
  return {
    ...fields,
    p95_ms: nonnegative(latency) ? latency : null,
    cost_usd: nonnegative(cost) ? cost : null,
  };
}

export function cleanData(input: readonly unknown[]): UsageReport {
  const groups = new Map<string, Candidate[]>();
  const issues: QualityIssue[] = [];
  const quarantined: QuarantinedRow[] = [];
  const dates = new Set<string>();
  const serviceNames = new Set<string>();
  const regionNames = new Set<string>();

  for (const original of structuredClone(input)) {
    if (!isRow(original) || !validDate(original.date) ||
        typeof original.service !== "string" || !original.service.trim() ||
        typeof original.region !== "string" || !original.region.trim()) {
      quarantined.push({ reason: "invalid-identity", original });
      continue;
    }
    const service = original.service.trim().toLowerCase();
    const region = original.region.trim();
    const { date, requests, errors } = original;
    // Invalid traffic still establishes that a service-day was expected.
    dates.add(date);
    serviceNames.add(service);
    regionNames.add(region);
    // A reported idle day (0 requests, 0 errors) is distinct from a missing day.
    if (!nonnegative(requests) || !Number.isSafeInteger(requests)) {
      quarantined.push({ reason: "invalid-requests", original });
      continue;
    }
    if (!nonnegative(errors) || !Number.isSafeInteger(errors) || errors > requests) {
      quarantined.push({ reason: "invalid-errors", original });
      continue;
    }
    const key = JSON.stringify([date, service, region]);
    const group = groups.get(key) ?? [];
    if (group.some(row => isDeepStrictEqual(row.original, original))) {
      issues.push({ kind: "exact-duplicate", original });
      continue;
    }
    group.push({ original, date, service, region, requests, errors });
    groups.set(key, group);
  }

  const data: Observation[] = [];
  for (const key of [...groups.keys()].sort()) {
    const row = resolve(groups.get(key)!, issues, quarantined);
    if (row) data.push(toObservation(row, issues));
  }

  const sortedDates = [...dates].sort();
  const dateRange = sortedDates.length ? { from: sortedDates[0]!, to: sortedDates.at(-1)! } : null;
  const services = [...serviceNames].sort();
  return {
    data,
    meta: {
      services,
      regions: [...regionNames].sort(),
      dateRange,
      quality: {
        rawRecords: input.length,
        usableRecords: data.length,
        issues,
        quarantined,
        coverage: coverage(data, services, dateRange),
      },
    },
  };
}
