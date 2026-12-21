/** Calendar dates are plain 'YYYY-MM-DD' strings with no time zone. */
export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_PLAN_DAYS = 120;

export function isValidDay(s: string): boolean {
  if (!DAY_RE.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function toUtc(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtc(dt: Date): string {
  return dt.toISOString().slice(0, 10);
}

export function addDays(s: string, n: number): string {
  const dt = toUtc(s);
  dt.setUTCDate(dt.getUTCDate() + n);
  return fromUtc(dt);
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(s: string): number {
  return toUtc(s).getUTCDay();
}

export function isWeekend(s: string): boolean {
  const w = weekday(s);
  return w === 0 || w === 6;
}

/** Expand a range plus optional weekday filter into a sorted list of days. Throws past MAX_PLAN_DAYS. */
export function buildDates(start: string, end: string, weekdays?: number[] | null): string[] {
  if (!isValidDay(start) || !isValidDay(end)) throw new Error("invalid_date");
  if (end < start) throw new Error("end_before_start");
  const out: string[] = [];
  const filter = weekdays && weekdays.length ? new Set(weekdays) : null;
  for (let d = start; d <= end; d = addDays(d, 1)) {
    if (!filter || filter.has(weekday(d))) out.push(d);
    if (out.length > MAX_PLAN_DAYS) throw new Error("too_many_dates");
  }
  return out;
}

export function uniqueSortedDays(days: string[]): string[] {
  return [...new Set(days)].sort();
}

/** Today's calendar date in a given IANA time zone. */
export function todayIn(tz: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Sat 16 Jan" */
export function formatDay(s: string, withYear = false): string {
  const dt = toUtc(s);
  const base = `${WD[dt.getUTCDay()]} ${dt.getUTCDate()} ${MON[dt.getUTCMonth()]}`;
  return withYear ? `${base} ${dt.getUTCFullYear()}` : base;
}

/** A48: "Sat 2 Jan", or "Fri 1 to Sun 3 Jan" when there's a later last day. */
export function formatRun(first: string, end?: string | null, withYear = false): string {
  if (!end || end === first) return formatDay(first, withYear);
  const label = formatRange(first, end);
  return withYear || first.slice(0, 4) !== end.slice(0, 4) ? label : label.slice(0, -5);
}

/** "Fri 1 to Sun 31 Jan 2027" style range label. */
export function formatRange(first: string, last: string): string {
  if (first === last) return formatDay(first, true);
  const a = toUtc(first), b = toUtc(last);
  const sameYear = a.getUTCFullYear() === b.getUTCFullYear();
  const sameMonth = sameYear && a.getUTCMonth() === b.getUTCMonth();
  const left = sameMonth ? `${WD[a.getUTCDay()]} ${a.getUTCDate()}` : formatDay(first, !sameYear);
  return `${left} to ${formatDay(last, true)}`;
}

/** 0 = Sunday to 6 = Saturday. */
export const weekdayOf = (day: string) => toUtc(day).getUTCDay();

/** A48: the days a run of `length` days could start on, given the days in the plan. */
export const runStarts = (dates: string[], length: number, startOn: number | null = null) => {
  const all = new Set(dates);
  return dates.filter((d) => (length === 1 || startOn === null || weekdayOf(d) === startOn) && Array.from({ length }, (_, i) => addDays(d, i)).every((x) => all.has(x)));
};
