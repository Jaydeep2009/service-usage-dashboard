import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { loadUsage } from "../server/app.ts";
import { cleanData } from "../server/cleanData.ts";
import { Investigations, Services } from "../src/Services.tsx";
import { selectUsage, type Filters } from "../src/lib/analytics.ts";
import { investigate } from "../src/lib/investigations.ts";
import type { UsageReport } from "../shared/usage.ts";

function renderTable(report: UsageReport, filters: Filters) {
  const services = investigate(selectUsage(report, filters).summaries, filters);
  return renderToStaticMarkup(<Services services={services} selected={filters.service} inspect={() => {}} />);
}

it("marks the gateway gap only for ranges containing the missing day", async () => {
  const report = await loadUsage();
  const filters = { from: "2026-10-15", to: "2026-10-22", service: "", search: "" };
  expect(renderTable(report, filters)).toMatch(/web-gateway[^]*?7\/8 days observed/);
  expect(renderTable(report, { ...filters, from: "2026-10-20" })).not.toContain("days observed");
});

it("shows the impact estimate only for confirmed reliability alerts", async () => {
  const report = await loadUsage();
  const filters = { ...report.meta.dateRange!, service: "search", search: "" };
  const services = investigate(selectUsage(report, filters).summaries, filters);
  const render = () => renderToStaticMarkup(
    <Investigations services={services} selected="search" inspect={() => {}} />,
  );
  expect(render()).toContain("Estimated additional failures · 29,009");
  services[0]!.comparison!.reliability = null;
  services[0]!.severity = 1;
  expect(render()).not.toContain("Estimated additional failures");
});

it("counts calendar days once and shows only the selected regions", () => {
  const row = { service: "worker", date: "2026-05-01", region: "east", requests: 100,
    errors: 1, p95_ms: 50, cost_usd: 1 };
  const report = cleanData([row, { ...row, region: "west" }, { ...row, date: "2026-05-03" }]);
  const filters = { from: row.date, to: "2026-05-03", service: row.service, search: "" };
  const table = renderTable(report, filters);
  expect(table).toContain("2/3 days observed");
  expect(table).toContain("east, west");
  expect(table).toContain('data-label="Requests">300');
  const oneDay = renderTable(report, { ...filters, from: filters.to });
  expect(oneDay).toContain("east");
  expect(oneDay).not.toContain("west");
});
