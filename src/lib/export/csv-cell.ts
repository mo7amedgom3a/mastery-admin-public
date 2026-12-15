/**
 * Spreadsheet applications evaluate a cell whose first character is a formula operator. Prefix it
 * so customer-controlled data stays text. Shared by every CSV writer in the admin.
 */
export function neutralizeSpreadsheetFormula(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}
