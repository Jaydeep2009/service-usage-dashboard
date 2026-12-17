import { expect, it } from "vitest";
import { cleanData } from "../server/cleanData.ts";
import { loadUsage } from "../server/app.ts";
import { aggregate, median, selectUsage } from "../src/lib/analytics.ts";

const first = { date: "2026-02-01", service: "proxy", region: "west", requests: 100,
  errors: 10, cost_usd: 4, p95_ms: 120 };
const last = { ...first, date: "2026-02-03", requests: 900, errors: 9, p95_ms: null, cost_usd: null };
const filters = { service: "", search: "", from: first.date, to: last.date };
const report = cleanData([first, last, { ...first, service: "processor" }]);

it("weights errors by traffic and isolates missing metrics", () => {
  expect(aggregate([first, last])).toMatchObject({
    requests: 1000, errors: 19, errorRate: 1.9, medianP95: 120, cost: 4,
  });
  expect(aggregate([last])).toMatchObject({ medianP95: null, cost: null });
});

it("distinguishes a zero rate from an unavailable rate", () => {
  expect(aggregate([{ ...first, requests: 0, errors: 0 }]).errorRate).toBeNull();
  expect(aggregate([{ ...first, errors: 0 }]).errorRate).toBe(0);
  expect(aggregate([]).errorRate).toBeNull();
});

it("computes the median of reported percentiles without weighting by requests", () => {
  expect(median([1000, 35, 10])).toBe(35);
  expect(median([1000, 10, 40, 30])).toBe(35);
  expect(median([])).toBeNull();
});

it("combines service, inclusive date and case-insensitive substring filters", () => {
  const result = selectUsage(report, { ...filters, service: "proxy", search: " PRO " });
  expect(result.rows).toEqual([first, last]);
  expect(result.summaries).toHaveLength(1);
  expect(result.issues).toHaveLength(2);
  expect(result.coverage).toEqual({ expectedServiceDays: 3, observedServiceDays: 2,
    missingServiceDays: [{ service: "proxy", date: "2026-02-02" }] });
  expect(result.trend.map(point => point.errorRate)).toEqual([10, null, 1]);
  expect(result.trend.map(point => point.medianP95)).toEqual([120, null, null]);
});

it("leaves incomplete fleet days blank without dropping their observed traffic from totals", () => {
  const result = selectUsage(report, filters);
  expect(result.trend.map(point => point.requests)).toEqual([200, null, null]);
  expect(result.totals.requests).toBe(1100);
});

it("distinguishes empty search results from dates with no observations", () => {
  const none = selectUsage(report, { ...filters, search: "missing" });
  expect(none.coverage.expectedServiceDays).toBe(0);
  expect(none.rows).toEqual([]);
  const gap = selectUsage(report, { ...filters, from: "2026-02-02", to: "2026-02-02" });
  expect(gap.coverage.expectedServiceDays).toBe(2);
  expect(gap.rows).toEqual([]);
  expect(gap.issues).toEqual([]);
});

it("reconciles the real KPIs, cost and localized coverage", async () => {
  const dataset = await loadUsage();
  const range = { ...filters, ...dataset.meta.dateRange! };
  const result = selectUsage(dataset, range);
  expect(result.totals.errorRate).toBeCloseTo(0.378748766, 8);
  expect(result.totals.cost).toBeCloseTo(16713.25, 2);
  expect(result.coverage).toEqual(dataset.meta.quality.coverage);
  const gateway = selectUsage(dataset, { ...range, service: "web-gateway" });
  expect(gateway.coverage.observedServiceDays).toBe(29);
  expect(gateway.trend[18]?.requests).toBeNull();
  expect(gateway.quarantined).toEqual([]);
});
