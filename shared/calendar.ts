import type { DateRange, Observation, ServiceDay } from "./usage.ts";

export function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function calendarDays({ from, to }: DateRange) {
  const days: string[] = [];
  const end = Date.parse(to);
  for (const day = new Date(from); day.getTime() <= end; day.setUTCDate(day.getUTCDate() + 1)) {
    days.push(day.toISOString().slice(0, 10));
  }
  return days;
}

// Count service-days once, even if a service eventually spans multiple regions.
export function coverage(rows: Observation[], services: string[], range: DateRange | null) {
  const days = range ? calendarDays(range) : [];
  const observed = new Set(rows.map(row => JSON.stringify([row.service, row.date])));
  const missingServiceDays: ServiceDay[] = [];
  for (const date of days) {
    for (const service of services) {
      if (!observed.has(JSON.stringify([service, date]))) missingServiceDays.push({ service, date });
    }
  }
  const expectedServiceDays = days.length * services.length;
  return {
    expectedServiceDays,
    observedServiceDays: expectedServiceDays - missingServiceDays.length,
    missingServiceDays,
  };
}
