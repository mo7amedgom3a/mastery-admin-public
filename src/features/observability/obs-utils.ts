/** Small helpers shared by the observability pages (kept out of component files for fast refresh). */

/** Request ids the API accepts for a lookup (same rule as the backend `check_id`). */
const REQUEST_ID = /^[A-Za-z0-9_.:-]{6,80}$/;

/** ClickHouse answers the Unix epoch for an empty `max(ts)`; treat it as "never". */
export function realTs(ts: string | null | undefined): string | null {
  if (!ts || ts.startsWith("1970-01-01")) return null;
  return ts;
}

export function isRequestId(value: string | null | undefined): value is string {
  return Boolean(value && REQUEST_ID.test(value));
}

/** Date-range presets in days; the event store keeps years, SQL only 15 days. */
export const DAY_OPTIONS = [1, 7, 30, 90, 365] as const;

export function dayOptions(t: (ar: string, en?: string) => string) {
  return DAY_OPTIONS.map((d) => ({
    value: String(d),
    label: d === 1 ? t("آخر 24 ساعة", "Last 24 hours") : t(`آخر ${d} يومًا`, `Last ${d} days`),
  }));
}
