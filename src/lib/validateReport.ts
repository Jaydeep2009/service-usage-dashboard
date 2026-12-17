import { validDate } from "../../shared/calendar.ts";
import { issueKinds, quarantineReasons, type DateRange, type UsageReport } from "../../shared/usage.ts";

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function count(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function measurement(value: unknown) {
  return value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0);
}

function names(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(name => typeof name === "string" && name.trim() !== "");
}

function validRange(value: unknown): value is DateRange {
  return record(value) && validDate(value.from) && validDate(value.to) && value.from <= value.to;
}

// Check the wire format before rendering. Raw evidence in "original" may itself be malformed.
export function isUsageReport(value: unknown): value is UsageReport {
  if (!record(value) || !Array.isArray(value.data) || !record(value.meta)) return false;
  const { services, regions, dateRange, quality } = value.meta;
  if (!names(services) || !names(regions) || !record(quality)) return false;
  if (dateRange !== null && !validRange(dateRange)) return false;

  const { coverage, issues, quarantined, usableRecords, rawRecords } = quality;
  if (!count(rawRecords) || usableRecords !== value.data.length || rawRecords < usableRecords) return false;
  if (!record(coverage) || !count(coverage.observedServiceDays) || !count(coverage.expectedServiceDays)
    || !Array.isArray(coverage.missingServiceDays)
    || coverage.observedServiceDays + coverage.missingServiceDays.length !== coverage.expectedServiceDays
    || !coverage.missingServiceDays.every(gap => record(gap) && validDate(gap.date)
      && typeof gap.service === "string" && services.includes(gap.service))) return false;

  if (!Array.isArray(issues) || !issues.every(item => record(item) && "original" in item
    && issueKinds.some(kind => kind === item.kind))) return false;
  if (!Array.isArray(quarantined) || !quarantined.every(item => record(item) && "original" in item
    && quarantineReasons.some(reason => reason === item.reason))) return false;

  return value.data.every(row => record(row) && validDate(row.date)
    && dateRange !== null && row.date >= dateRange.from && row.date <= dateRange.to
    && typeof row.service === "string" && services.includes(row.service)
    && typeof row.region === "string" && regions.includes(row.region)
    && count(row.requests) && count(row.errors) && row.errors <= row.requests
    && measurement(row.p95_ms) && measurement(row.cost_usd));
}
