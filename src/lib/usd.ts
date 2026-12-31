import { formatAmount } from "./format";

/** An amount's currency and what one unit of it is worth in US dollars (`usd_rate`, sent by the API). */
export type Priced = { currency_code?: string | null; usd_rate?: number | null };

const rateOf = (row: Priced): number | null => ((row.currency_code || "USD") === "USD" ? 1 : row.usd_rate || null);

/**
 * The sales pages show every amount in US dollars. When no rate is known, the amount stays in the currency it was
 * paid in: a wrong number of dollars would be worse.
 */
export const usdCurrency = (row: Priced): string => (rateOf(row) === null ? row.currency_code! : "USD");
export const usdAmount = (amount: number, row: Priced): number => Math.round(amount * (rateOf(row) ?? 1) * 100) / 100;
export const usdMinor = (minor: number, row: Priced): number => usdAmount(minor / 100, row);

export const formatUsd = (minor: number, row: Priced): string => formatAmount(usdMinor(minor, row), usdCurrency(row));
export const formatUsdAmount = (amount: number, row: Priced): string => formatAmount(usdAmount(amount, row), usdCurrency(row));

/** What the customer was charged, in their currency; null when that was dollars already. */
export const chargedIn = (minor: number, row: Priced): string | null =>
  (row.currency_code || "USD") === "USD" || rateOf(row) === null ? null : formatAmount(minor / 100, row.currency_code!);

/** One total in dollars, rounded once at the end. Amounts without a rate follow it in their own currency. */
export function totalUsd<T extends Priced>(rows: T[], minorOf: (row: T) => number): string {
  const sums = new Map<string, number>();
  for (const row of rows) sums.set(usdCurrency(row), (sums.get(usdCurrency(row)) ?? 0) + (minorOf(row) / 100) * (rateOf(row) ?? 1));
  const shown = [...sums].filter(([, sum]) => sum > 0).sort(([a], [b]) => Number(b === "USD") - Number(a === "USD"));
  return shown.length ? shown.map(([currency, sum]) => formatAmount(sum, currency)).join(" + ") : formatAmount(0);
}
