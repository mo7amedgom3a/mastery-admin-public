import { neutralizeSpreadsheetFormula } from "./csv-cell";

export function escapeLegacyCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '""';
  const str = neutralizeSpreadsheetFormula(String(value));
  if (str.includes('"') || str.includes(",") || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return `"${str}"`;
}

/** Legacy report CSV body (without the BOM); kept pure so the formula guard is testable. */
export function buildLegacyCsv(
  headers: string[],
  rows: (string | number | null | undefined)[][],
): string {
  return [
    headers.map(escapeLegacyCsvCell).join(","),
    ...rows.map((row) => row.map(escapeLegacyCsvCell).join(",")),
  ].join("\r\n");
}
