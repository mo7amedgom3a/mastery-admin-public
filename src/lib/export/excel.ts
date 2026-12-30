import type { Workbook as ExcelWorkbook } from "exceljs";

import type { ExportColumn, ExportMeta, ExportValue } from "./types";

// Brand tokens as Excel ARGB (tokens.css: ink, coral, cream, line).
const INK = "FF17161B";
const CORAL = "FFFF6555";
const CREAM = "FFFFFEEB";
const LINE = "FFD1D0D2";
const MUTED = "FF6F6E72";

const MONEY_FORMAT = "#,##0.00";
const DATE_FORMAT = "yyyy-mm-dd";
const DATETIME_FORMAT = "yyyy-mm-dd hh:mm";

export type ExcelExportOptions<T> = {
  filename: string;
  sheetName?: string;
  title: string;
  columns: ExportColumn<T>[];
  rows: T[];
  rtl: boolean;
  generatedAtLabel: string;
  meta?: ExportMeta;
  /** Download the file (default). `false` only builds the blob, e.g. to save it to the reports library. */
  download?: boolean;
};

/** One sheet of a workbook; each sheet has its own columns and rows. */
export type ExcelSheet<T = unknown> = { name: string; title: string; columns: ExportColumn<T>[]; rows: T[] };

/** Keeps a sheet's row type while putting it in a list of different sheets. */
export function excelSheet<T>(sheet: ExcelSheet<T>): ExcelSheet {
  return sheet as unknown as ExcelSheet;
}

type WorkbookOptions = Pick<ExcelExportOptions<unknown>, "filename" | "rtl" | "generatedAtLabel" | "meta" | "download">;

function cellValue(value: ExportValue): string | number | boolean | Date | null {
  // Excel cells have no time zone and the library writes them in UTC: shift, so the sheet shows the time the page shows.
  if (value instanceof Date) return new Date(value.getTime() - value.getTimezoneOffset() * 60_000);
  return value === undefined ? null : value;
}

/**
 * Writes a branded `.xlsx` (title band, filter lines, ink header row, frozen header, autofilter), downloads it
 * and returns the same blob so callers can keep a copy in the reports library.
 */
export async function exportTableToExcel<T>({ sheetName, title, columns, rows, ...options }: ExcelExportOptions<T>): Promise<Blob> {
  return exportSheetsToExcel([excelSheet({ name: sheetName ?? title, title, columns, rows })], options);
}

/** The same file with several sheets, one table on each. */
export async function exportSheetsToExcel(sheets: ExcelSheet[], { filename, download = true, ...options }: WorkbookOptions): Promise<Blob> {
  const exceljs = await import("exceljs");
  // ExcelJS is CommonJS; Vite exposes named exports while Node/tsx only exposes the module
  // namespace. Support both so the export logic (and its security tests) runs outside a browser.
  const Workbook =
    (exceljs as unknown as { Workbook?: typeof import("exceljs").Workbook }).Workbook ??
    (exceljs as unknown as { default?: { Workbook: typeof import("exceljs").Workbook } }).default?.Workbook;
  if (!Workbook) throw new Error("exceljs Workbook export is unavailable");
  const workbook = new Workbook();
  workbook.creator = "Mastery Academy";
  workbook.created = new Date();
  for (const sheet of sheets) addSheet(workbook, sheet, options);

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  if (download) {
    const { saveAs } = await import("file-saver");
    saveAs(blob, filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
  }
  return blob;
}

function addSheet(workbook: ExcelWorkbook, { name, title, columns, rows }: ExcelSheet, { rtl, generatedAtLabel, meta }: Omit<WorkbookOptions, "filename" | "download">) {
  // Sheet names: max 31 chars, none of : \ / ? * [ ]
  const sheet = workbook.addWorksheet(name.replace(/[:\\/?*[\]]/g, " ").slice(0, 31) || "Sheet1");
  const lastCol = Math.max(columns.length, 1);
  const textAlign = rtl ? "right" : "left";

  // Title band
  const titleRow = sheet.addRow([title]);
  sheet.mergeCells(titleRow.number, 1, titleRow.number, lastCol);
  titleRow.height = 28;
  titleRow.getCell(1).font = { name: "Calibri", size: 16, bold: true, color: { argb: INK } };
  titleRow.getCell(1).alignment = { vertical: "middle", horizontal: textAlign };
  for (let c = 1; c <= lastCol; c++) titleRow.getCell(c).border = { bottom: { style: "thick", color: { argb: CORAL } } };

  // Meta lines: generated-at, filters, truncation notice
  const lines = [generatedAtLabel, ...(meta?.filters ?? [])];
  for (const line of lines) {
    const row = sheet.addRow([line]);
    sheet.mergeCells(row.number, 1, row.number, lastCol);
    row.getCell(1).font = { name: "Calibri", size: 10, color: { argb: MUTED } };
    row.getCell(1).alignment = { horizontal: textAlign };
  }
  sheet.addRow([]);

  // Header row
  const header = sheet.addRow(columns.map((column) => column.header));
  header.height = 22;
  header.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: INK } };
    cell.alignment = { vertical: "middle", horizontal: textAlign, wrapText: true };
  });
  const headerRowNumber = header.number;
  sheet.views = [{ rightToLeft: rtl, state: "frozen", ySplit: headerRowNumber }];

  // Body
  rows.forEach((item, index) => {
    const row = sheet.addRow(columns.map((column) => cellValue(column.value(item))));
    columns.forEach((column, columnIndex) => {
      const cell = row.getCell(columnIndex + 1);
      const kind = column.kind ?? "text";
      if (kind === "money") cell.numFmt = MONEY_FORMAT;
      else if (kind === "number") cell.numFmt = "#,##0.##";
      else if (kind === "date") cell.numFmt = DATE_FORMAT;
      else if (kind === "datetime") cell.numFmt = DATETIME_FORMAT;
      const numeric = kind === "money" || kind === "number";
      cell.alignment = { vertical: "middle", horizontal: numeric ? (rtl ? "left" : "right") : textAlign };
      cell.font = { name: "Calibri", size: 11, color: { argb: INK } };
      cell.border = { bottom: { style: "thin", color: { argb: LINE } } };
      if (index % 2 === 1) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: CREAM } };
    });
  });

  // Column widths from the longest rendered value (sampled, capped).
  columns.forEach((column, index) => {
    let max = column.header.length;
    for (const item of rows.slice(0, 500)) {
      const value = column.value(item);
      const length = value instanceof Date ? 16 : String(value ?? "").length;
      if (length > max) max = length;
    }
    sheet.getColumn(index + 1).width = Math.min(Math.max(max + 3, 10), 48);
  });

  if (rows.length > 0) {
    sheet.autoFilter = { from: { row: headerRowNumber, column: 1 }, to: { row: headerRowNumber, column: lastCol } };
  }
}
