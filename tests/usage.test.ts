import { once } from "node:events";
import { expect, it } from "vitest";
import { createApp, loadUsage } from "../server/app.ts";
import type { UsageReport } from "../shared/usage.ts";

it("reconciles service-day and metric counts for the supplied dataset", async () => {
  const { data, meta } = await loadUsage();
  expect(meta.services).toHaveLength(8);
  expect(meta.regions).toHaveLength(4);
  expect(meta.dateRange).toEqual({ from: "2026-10-01", to: "2026-10-30" });
  expect(meta.quality.rawRecords).toBe(241);
  expect(meta.quality.usableRecords).toBe(239);
  expect(data).toHaveLength(239);
  expect(meta.quality.coverage).toEqual({
    expectedServiceDays: 240,
    observedServiceDays: 239,
    missingServiceDays: [{ service: "web-gateway", date: "2026-10-19" }],
  });
  expect(meta.quality.issues.map(issue => issue.kind).sort()).toEqual([
    "ambiguous-cost", "exact-duplicate", "missing-latency", "missing-latency",
  ]);
  expect(meta.quality.quarantined).toEqual([{
    reason: "conflicting-identity",
    original: {
      date: "2026-10-19", service: "Payments-API", region: "ap-south-1",
      requests: 588035, errors: 737, p95_ms: 46, cost_usd: 147.03,
    },
  }]);
  expect(data.filter(row => row.p95_ms !== null)).toHaveLength(237);
  expect(data.filter(row => row.cost_usd !== null)).toHaveLength(238);
  expect(data.reduce((n, row) => n + row.requests, 0)).toBe(44_229_319);
  expect(data.reduce((n, row) => n + row.errors, 0)).toBe(167_518);
});

async function withApi(report: UsageReport | null, run: (base: string) => Promise<void>) {
  const server = createApp(report).listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Expected a TCP port");
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.close();
    await once(server, "close");
  }
}

it("serves the actual report and handles unsupported API requests as JSON", async () => {
  const report = await loadUsage();
  await withApi(report, async base => {
    const response = await fetch(base + "/api/usage");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(report);
    const missing = await fetch(base + "/api/unknown");
    expect(missing.status).toBe(404);
    expect(await missing.json()).toHaveProperty("error");
    const rejected = await fetch(base + "/api/usage", { method: "POST" });
    expect(rejected.status).toBe(405);
    expect(rejected.headers.get("Allow")).toContain("GET");
  });
});

it("reports unavailability separately from an empty dataset", async () => {
  await withApi(null, async base => {
    const response = await fetch(base + "/api/usage");
    expect(response.status).toBe(503);
    expect(await response.json()).toHaveProperty("error");
  });
});
