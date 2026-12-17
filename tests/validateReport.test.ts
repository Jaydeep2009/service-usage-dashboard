import { expect, it } from "vitest";
import { cleanData } from "../server/cleanData.ts";
import { loadUsage } from "../server/app.ts";
import { isUsageReport } from "../src/lib/validateReport.ts";

const row = { date: "2026-06-30", service: "processor", region: "west",
  requests: 100, errors: 1, cost_usd: 1, p95_ms: null };
const report = cleanData([row]);

it("accepts the real report, missing measurements and an empty report", async () => {
  expect(isUsageReport(await loadUsage())).toBe(true);
  expect(isUsageReport(report)).toBe(true);
  expect(isUsageReport(cleanData([]))).toBe(true);
});

it("rejects incomplete envelopes and malformed metadata", () => {
  const meta = report.meta;
  const quality = meta.quality;
  const badMeta = [
    { services: [null] }, { regions: [] }, { dateRange: null },
    { dateRange: { from: "2026-02-30", to: row.date } }, { quality: null },
    { quality: { ...quality, issues: [{ kind: 1, original: row }] } },
    { quality: { ...quality, quarantined: [null] } },
    { quality: { ...quality, coverage: { ...quality.coverage, missingServiceDays: null } } },
  ];
  expect(isUsageReport({ data: [] })).toBe(false);
  for (const changes of badMeta) {
    expect(isUsageReport({ ...report, meta: { ...meta, ...changes } })).toBe(false);
  }
});

it("rejects invalid observations before analytics or charts consume them", () => {
  for (const changes of [{ requests: "100" }, { errors: 101 }, { p95_ms: -1 },
    { cost_usd: "1" }, { date: "invalid" }, { service: null }, { region: 5 }]) {
    expect(isUsageReport({ ...report, data: [{ ...row, ...changes }] })).toBe(false);
  }
});
