import { neutralizeSpreadsheetFormula } from "./csv-cell";
import type { ExportColumn, ExportValue } from "./types";

const pad = (value: number) => String(value).padStart(2, "0");

function plain(value: ExportValue, kind: ExportColumn<never>["kind"]): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return "";
    const day = `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
    return kind === "date" ? day : `${day} ${pad(value.getHours())}:${pad(value.getMinutes())}`;
  }
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  // Spreadsheet apps run cells that start with = + - @ as formulas: keep them as text.
  return neutralizeSpreadsheetFormula(value);
}

function quote(text: string): string {
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** A UTF-8 CSV (with BOM, so Excel reads Arabic correctly) of the given columns and rows. */
export function buildCsv<T>(columns: ExportColumn<T>[], rows: T[]): Blob {
  const lines = [columns.map((column) => quote(column.header)).join(",")];
  for (const row of rows) lines.push(columns.map((column) => quote(plain(column.value(row), column.kind))).join(","));
  return new Blob(["﻿", lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
}

/** Builds the CSV, downloads it and returns the blob. */
export async function exportTableToCsv<T>({ filename, columns, rows }: { filename: string; columns: ExportColumn<T>[]; rows: T[] }): Promise<Blob> {
  const blob = buildCsv(columns, rows);
  const { saveAs } = await import("file-saver");
  saveAs(blob, filename.endsWith(".csv") ? filename : `${filename}.csv`);
  return blob;
}
