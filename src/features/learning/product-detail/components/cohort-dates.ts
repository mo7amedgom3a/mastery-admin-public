import { apiDate } from "@/lib/dates";

export const toIso = (local: string): string => new Date(local).toISOString();

/** ISO timestamp → the browser-local "YYYY-MM-DDTHH:mm" a datetime-local input expects. */
export const toLocalInput = (iso: string | null | undefined): string => {
  if (!iso) return "";
  const date = apiDate(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/** The zone the date inputs are read in, e.g. "Africa/Cairo". */
export const deviceZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;
