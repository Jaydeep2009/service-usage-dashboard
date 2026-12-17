import type { DateRange } from "../shared/usage.ts";

const numbers = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const dates = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
export const number = (n: number) => numbers.format(n);
export const money = (n: number | null) => n === null ? "—" : dollars.format(n);
export const ms = (n: number | null) => n === null ? "—" : number(n) + " ms";
export const pct = (n: number | null, places = 3) => n === null ? "—" : n.toFixed(places) + "%";
export const day = (iso: string) => dates.format(new Date(iso));
export function period({ from, to }: DateRange) {
  const year = from.slice(0, 4) === to.slice(0, 4) ? "" : ", " + from.slice(0, 4);
  return day(from) + year + " – " + day(to);
}
