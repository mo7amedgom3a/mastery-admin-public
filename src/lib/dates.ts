/** Reporting windows anchored to today; both ranges are inclusive of `end`. */
export type DateWindow = { start: string; end: string };

function at(date: Date, endOfDay: boolean): string {
  const copy = new Date(date);
  copy.setHours(endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0, 0);
  return copy.toISOString().slice(0, 19);
}

export function buildWindows(days: number, anchor = new Date()): { current: DateWindow; previous: DateWindow } {
  const end = new Date(anchor);
  const start = new Date(anchor);
  start.setDate(start.getDate() - (days - 1));
  const prevEnd = new Date(start);
  prevEnd.setDate(prevEnd.getDate() - 1);
  const prevStart = new Date(prevEnd);
  prevStart.setDate(prevStart.getDate() - (days - 1));
  return {
    current: { start: at(start, false), end: at(end, true) },
    previous: { start: at(prevStart, false), end: at(prevEnd, true) },
  };
}

export function percentDelta(current: number, previous: number): number {
  if (!previous) return 0;
  return Math.round(((current - previous) / previous) * 100);
}

/** `2026-10-01` → `2026-10-01T00:00:00` for inclusive day ranges. */
export function dayStartIso(day: string): string {
  return `${day.slice(0, 10)}T00:00:00`;
}

/** `2026-10-26` → `2026-10-26T23:59:59` for inclusive day ranges. */
export function dayEndIso(day: string): string {
  return `${day.slice(0, 10)}T23:59:59`;
}

const DAY_MS = 86_400_000;

/**
 * A time from the API as a `Date`. The API stores UTC and often sends it without a zone (`2026-12-29T07:45:22`), which
 * `new Date` would read as the browser's own time: always read API times with this, so they show in the browser's zone.
 */
export const apiDate = (iso: string): Date => new Date(/T[\d:.]+$/.test(iso) ? `${iso}Z` : iso);

/** A whole day rather than a moment: `2026-12-31`, or its first or last second without a zone (a voucher's last day). */
const isWholeDay = (iso: string): boolean => /^\d{4}-\d\d-\d\d(T00:00:00(\.0+)?|T23:59:59(\.\d+)?)?$/.test(iso);

/** A whole day stays that day in every time zone; a moment falls on the browser's day. */
export const dayDate = (iso: string): Date => (isWholeDay(iso) ? new Date(`${iso.slice(0, 10)}T00:00:00`) : apiDate(iso));

export const toDay = (date: Date): string => {
  const copy = new Date(date);
  copy.setHours(12, 0, 0, 0);
  return copy.toISOString().slice(0, 10);
};

export function defaultRange(days = 30): { from: string; to: string } {
  const to = new Date();
  const from = new Date(to.getTime() - (days - 1) * DAY_MS);
  return { from: toDay(from), to: toDay(to) };
}

/** Previous window of the same length, immediately before `from`. */
export function previousRange(from: string, to: string): { from: string; to: string } {
  const start = new Date(`${from}T12:00:00`);
  const end = new Date(`${to}T12:00:00`);
  const span = Math.max(1, Math.round((end.getTime() - start.getTime()) / DAY_MS) + 1);
  const prevEnd = new Date(start.getTime() - DAY_MS);
  const prevStart = new Date(prevEnd.getTime() - (span - 1) * DAY_MS);
  return { from: toDay(prevStart), to: toDay(prevEnd) };
}

/**
 * The business day is Riyadh's (UTC+3 all year), whatever the clock of the computer in use. A sale at 01:00 in
 * Riyadh is stored under the UTC day before, so a day is sent to the API as exact instants, not as a UTC date.
 */
const RIYADH_MS = 3 * 3_600_000;

export const riyadhToday = (now = new Date()): string => new Date(now.getTime() + RIYADH_MS).toISOString().slice(0, 10);

/** The time of day in the browser's zone, e.g. `1:05 AM`. */
export function localTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en", { timeStyle: "short" }).format(apiDate(iso));
}

/** The last `days` Riyadh days, today included. */
export function riyadhRange(days: number, now = new Date()): { from: string; to: string } {
  const to = riyadhToday(now);
  return { from: riyadhToday(new Date(now.getTime() - (days - 1) * DAY_MS)), to };
}

/** The instants a range of Riyadh days starts and ends at, both included; `{}` without a range. */
export function riyadhBounds(range: { from: string; to: string } | null): { start?: string; end?: string } {
  if (!range) return {};
  return {
    start: new Date(`${range.from}T00:00:00+03:00`).toISOString(),
    end: new Date(`${range.to}T23:59:59.999+03:00`).toISOString(),
  };
}
