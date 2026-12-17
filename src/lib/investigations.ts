import type { DateRange, Observation } from "../../shared/usage.ts";
import { calendarDays } from "../../shared/calendar.ts";
import { aggregate, dailyTrend, median, type Selection } from "./analytics.ts";

// Triage heuristics, not service objectives. Absolute floors limit noise near
// zero, relative floors protect higher baselines, and persistence screens spikes.
export const RULES = {
  windowDays: 7,
  errorPoints: 0.2,
  errorRelative: 0.25,
  elevatedDays: 4,
  latencyMs: 50,
  latencyRelative: 0.30,
  latencyDays: 5,
} as const;

function week(rows: Observation[], dates: string[]) {
  const range = { from: dates[0]!, to: dates.at(-1)! };
  const observations = rows.filter(row => row.date >= range.from && row.date <= range.to);
  const days = dailyTrend(observations, range, 1);
  const rates = days.flatMap(day => day.errorRate === null ? [] : [day.errorRate]);
  const latencies = days.flatMap(day => day.medianP95 === null ? [] : [day.medianP95]);
  const totals = aggregate(observations);
  return {
    range, rates, requests: totals.requests, errors: totals.errors,
    errorRate: rates.length === RULES.windowDays ? totals.errorRate : null,
    latency: latencies.length >= RULES.latencyDays ? median(latencies) : null,
  };
}

// null means insufficient evidence for this metric. A zero baseline needs
// only the absolute increase, so no relative division is necessary.
function increased(before: number | null, after: number | null, floor: number, relative: number) {
  if (before === null || after === null) return null;
  const threshold = before + Math.max(floor, before * relative);
  // Allow only roundoff from the rate calculation and threshold arithmetic.
  const tolerance = 4 * Number.EPSILON * threshold;
  return after >= threshold - tolerance;
}

function compare(rows: Observation[], dates: string[]) {
  const previous = week(rows, dates.slice(0, RULES.windowDays));
  const recent = week(rows, dates.slice(RULES.windowDays));
  const elevatedDays = recent.rates.filter(rate =>
    increased(previous.errorRate, rate, RULES.errorPoints, RULES.errorRelative)
  ).length;
  const rise = increased(previous.errorRate, recent.errorRate, RULES.errorPoints, RULES.errorRelative);
  const reliability = rise === null ? null : rise && elevatedDays >= RULES.elevatedDays;
  const latency = increased(previous.latency, recent.latency, RULES.latencyMs, RULES.latencyRelative);
  const excessErrors = reliability && previous.errorRate !== null
    ? recent.errors - recent.requests * previous.errorRate / 100 : 0;
  return { previous, recent, reliability, latency, elevatedDays, excessErrors };
}

export function investigate(summaries: Selection["summaries"], range: DateRange) {
  const days = calendarDays(range).slice(-2 * RULES.windowDays);
  return summaries.map(summary => {
    const comparison = days.length === 2 * RULES.windowDays ? compare(summary.observations, days) : null;
    const severity = Number(!!comparison?.reliability) + Number(!!comparison?.latency);
    return { ...summary, comparison, severity };
  }).sort((a, b) =>
    b.severity - a.severity ||
    (b.comparison?.excessErrors ?? 0) - (a.comparison?.excessErrors ?? 0) ||
    (b.comparison?.recent.requests ?? 0) - (a.comparison?.recent.requests ?? 0) ||
    a.service.localeCompare(b.service)
  );
}

export type Service = ReturnType<typeof investigate>[number];
