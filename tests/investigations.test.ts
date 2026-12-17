import { expect, it } from "vitest";
import { loadUsage } from "../server/app.ts";
import { cleanData } from "../server/cleanData.ts";
import { calendarDays } from "../shared/calendar.ts";
import { selectUsage } from "../src/lib/analytics.ts";
import { investigate } from "../src/lib/investigations.ts";

const filters = { from: "2025-01-25", to: "2025-02-07", service: "", search: "" };
function series(service: string, requests = 1000, recentErrors = 10, recentLatency = 200) {
  return calendarDays(filters).map((date, i) => ({
    service, date, region: "north", requests, errors: i < 7 ? 0 : recentErrors,
    p95_ms: i < 7 ? 100 : recentLatency, cost_usd: 1,
  }));
}

function check(rows: unknown[], range = filters) {
  return investigate(selectUsage(cleanData(rows), range).summaries, range);
}

it("detects rising errors from zero without latency data", () => {
  const rows = series("one").map(row => ({ ...row, p95_ms: null }));
  expect(check(rows)[0]?.comparison).toMatchObject({ reliability: true, latency: null, excessErrors: 70 });
});

it("detects latency from zero independently of unavailable rates", () => {
  const rows = series("two", 0, 0).map((row, i) => ({ ...row, p95_ms: i < 7 ? 0 : 100 }));
  expect(check(rows)[0]?.comparison).toMatchObject({ reliability: null, latency: true });
});

it("requires enough valid calendar days per signal and honors a shorter range", () => {
  const rows = series("worker");
  expect(check(rows.slice(2))[0]?.comparison).toMatchObject({ reliability: null, latency: true });
  expect(check(rows.slice(3))[0]?.comparison).toMatchObject({ reliability: null, latency: null });
  expect(check(rows, { ...filters, to: "2025-02-06" })[0]?.comparison).toBeNull();
});

it("rejects a one-day spike and weights the weekly comparison by traffic", () => {
  const rows = series("proxy", 1000, 0, 100);
  rows[13]!.errors = 700;
  const result = check(rows)[0]!;
  expect(result.comparison?.recent.errorRate).toBe(10);
  expect(result.severity).toBe(0);
  const uneven = series("proxy", 1000, 10, 100);
  uneven[13]!.requests = 100_000;
  expect(check(uneven)[0]?.comparison?.reliability).toBe(false);
});

it("rejects negligible absolute or relative changes", () => {
  const small = series("worker", 1000, 1, 140);
  const high = series("worker", 1000, 105, 1050).map((row, i) =>
    i < 7 ? { ...row, errors: 100, p95_ms: 1000 } : row);
  expect(check(small)[0]?.severity).toBe(0);
  expect(check(high)[0]?.severity).toBe(0);
});

it("prioritizes both signals, then estimated excess failures", () => {
  const rows = [...series("low", 1000, 5, 100), ...series("high", 1000, 70, 100), ...series("both")];
  expect(check(rows).map(s => s.service)).toEqual(["both", "high", "low"]);
});

it("detects the real deterioration and moves the comparison with the end date", async () => {
  const data = await loadUsage();
  const range = { ...filters, ...data.meta.dateRange! };
  const results = investigate(selectUsage(data, range).summaries, range);
  expect(results.filter(row => row.severity)).toHaveLength(1);
  expect(results[0]).toMatchObject({
    service: "search", severity: 2,
    comparison: { previous: { errors: 13495, latency: 264 }, recent: { errors: 42156, latency: 1102 } },
  });
  const earlier = { ...range, to: "2026-10-20" };
  const past = investigate(selectUsage(data, earlier).summaries, earlier);
  expect(past.some(row => row.severity)).toBe(false);
  expect(past[0]?.comparison?.recent.range.to).toBe(earlier.to);
});
