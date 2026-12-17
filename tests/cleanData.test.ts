import { describe, expect, it } from "vitest";
import { cleanData } from "../server/cleanData.ts";

const sample = {
  date: "2024-02-28", service: "worker", region: "west",
  requests: 100, errors: 3, p95_ms: 25, cost_usd: 1.5,
};

describe("service identity", () => {
  it("removes only exact copies, preserving separate regions", () => {
    const other = { ...sample, region: "east" };
    const { data, meta } = cleanData([sample, { ...sample }, other]);
    expect(data).toEqual([other, sample]);
    expect(meta.quality.issues).toEqual([{ kind: "exact-duplicate", original: sample }]);
    expect(meta.quality.coverage.observedServiceDays).toBe(1);
  });

  it("normalizes whitespace and case, combining equivalent measurements once", () => {
    const alias = { ...sample, service: " WoRker " };
    expect(cleanData([alias]).data).toEqual([sample]);
    const result = cleanData([alias, sample]);
    expect(result.data).toEqual([sample]);
    expect(result.meta.quality.issues).toEqual([{ kind: "equivalent-duplicate", original: alias }]);
  });

  it("keeps a unique canonical spelling and preserves the conflict in either order", () => {
    const conflict = { ...sample, service: "Worker", requests: 999 };
    const report = cleanData([conflict, sample]);
    expect(report).toEqual(cleanData([sample, conflict]));
    expect(report.data).toEqual([sample]);
    expect(report.meta.quality.quarantined).toEqual([
      { reason: "conflicting-identity", original: conflict },
    ]);
  });

  it("quarantines both conflicting observations when neither has priority", () => {
    const rows = [sample, { ...sample, errors: 1 }];
    for (const input of [rows, [...rows].reverse()]) {
      const { data, meta } = cleanData(input);
      expect(data).toEqual([]);
      expect(meta.quality.quarantined).toHaveLength(2);
      expect(meta.quality.coverage.observedServiceDays).toBe(0);
    }
  });
});

describe("validation", () => {
  it("preserves traffic and cost when latency is missing", () => {
    const row = { ...sample, p95_ms: null };
    const { data, meta } = cleanData([row]);
    expect(data).toEqual([row]);
    expect(meta.quality.issues).toEqual([{ kind: "missing-latency", original: row }]);
  });

  it("retains a possible credit for review and excludes only its cost", () => {
    const row = { ...sample, cost_usd: -3.25 };
    const { data, meta } = cleanData([row]);
    expect(data).toEqual([{ ...sample, cost_usd: null }]);
    expect(meta.quality.issues).toEqual([{ kind: "ambiguous-cost", original: row }]);
  });

  it("isolates malformed optional metrics", () => {
    const { data, meta } = cleanData([{ ...sample, p95_ms: -2, cost_usd: Infinity }]);
    expect(data).toEqual([{ ...sample, p95_ms: null, cost_usd: null }]);
    expect(meta.quality.issues.map(issue => issue.kind)).toEqual(["invalid-latency", "invalid-cost"]);
  });

  it.each([-1, 4.2, NaN, Infinity, "100", Number.MAX_SAFE_INTEGER + 1])(
    "rejects invalid requests %s", requests => {
      const { data, meta } = cleanData([{ ...sample, requests }]);
      expect(data).toEqual([]);
      expect(meta.quality.quarantined[0]?.reason).toBe("invalid-requests");
    },
  );

  it.each([-1, 1.5, 101, NaN, "3", null])("rejects invalid errors %s", errors => {
    const { data, meta } = cleanData([{ ...sample, errors }]);
    expect(data).toEqual([]);
    expect(meta.quality.quarantined[0]?.reason).toBe("invalid-errors");
  });

  it("does not confuse an observed idle day with a missing day", () => {
    const idle = { ...sample, requests: 0, errors: 0, cost_usd: 0 };
    expect(cleanData([idle]).data).toEqual([idle]);
  });

  it("rejects invalid dates and incomplete identities without extending the range", () => {
    const { data, meta } = cleanData([
      null, { ...sample, service: " " }, { ...sample, region: "" },
      { ...sample, date: "2023-02-29" }, { ...sample, date: "2024-2-1" },
    ]);
    expect(data).toEqual([]);
    expect(meta.quality.quarantined).toHaveLength(5);
    expect(meta.dateRange).toBeNull();
  });
});

describe("coverage and purity", () => {
  it("sorts chronologically and reports a wholly absent calendar day without filling it", () => {
    const later = { ...sample, date: "2024-03-01" };
    const { data, meta } = cleanData([later, sample]);
    expect(data).toEqual([sample, later]);
    expect(meta.quality.coverage).toEqual({
      expectedServiceDays: 3,
      observedServiceDays: 2,
      missingServiceDays: [{ service: "worker", date: "2024-02-29" }],
    });
  });

  it("does not mutate or share input records, including those in the report", () => {
    const row = Object.freeze({ ...sample, service: " WORKER ", cost_usd: -1 });
    const input = Object.freeze([row, Object.freeze({ ...sample, date: "2024-02-27" })]);
    const before = structuredClone(input);
    const { meta } = cleanData(input);
    expect(input).toEqual(before);
    expect(meta.quality.issues[0]?.original).not.toBe(row);
  });

  it("handles empty input", () => {
    const { data, meta } = cleanData([]);
    expect(data).toEqual([]);
    expect(meta.dateRange).toBeNull();
    expect(meta.quality.coverage.expectedServiceDays).toBe(0);
  });
});
