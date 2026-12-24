/** When a product is added or removed: at once, or on a day from now on. */
export type When = { choice: "now" | "week" | "month" | "date"; date: string };

export const NOW: When = { choice: "now", date: "" };

const pad = (value: number) => String(value).padStart(2, "0");
const inputDate = (day: Date) => `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;

function daysFromToday(days: number): string {
  const day = new Date();
  day.setDate(day.getDate() + days);
  return inputDate(day);
}

export const firstDate = () => daysFromToday(1);
/** The API takes a date up to 730 days ahead. */
export const lastDate = () => daysFromToday(729);

/** The chosen day as a date input's `YYYY-MM-DD`; empty for "now", or while no date is picked. */
export function chosenDate(when: When): string {
  if (when.choice === "week") return daysFromToday(7);
  if (when.choice === "month") return daysFromToday(30);
  return when.choice === "date" ? when.date : "";
}

export function isReady(when: When): boolean {
  if (when.choice !== "date") return true;
  return when.date >= firstDate() && when.date <= lastDate();
}

/** The start of the chosen day here, as the instant the API takes; undefined for "now". */
export function runAt(when: When): string | undefined {
  const date = chosenDate(when);
  return date ? new Date(`${date}T00:00:00`).toISOString() : undefined;
}
