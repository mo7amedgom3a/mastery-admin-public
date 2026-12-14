import type { AccessImportRow } from "@/lib/api/customers/access-import";

const EMAIL_HEADER = /e-?mail|بريد|ايميل|إيميل|الإيميل/i;
const NAME_HEADER = /name|اسم/i;
const PHONE_HEADER = /phone|mobile|whats|هاتف|جوال|موبايل|واتس|رقم/i;
const LOOKS_LIKE_EMAIL = /\S+@\S+\.\S+/;

export type ParsedEmailSheet = { rows: AccessImportRow[]; emailColumn: string; skippedBlank: number };

function cellText(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "object") {
    const record = value as { text?: unknown; hyperlink?: unknown; result?: unknown; richText?: { text: string }[] };
    if (record.richText) return record.richText.map((part) => part.text).join("");
    if (typeof record.text === "string") return record.text;
    if (record.result != null) return String(record.result);
    if (typeof record.hyperlink === "string") return record.hyperlink.replace(/^mailto:/i, "");
  }
  return String(value);
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') { current += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else current += char;
    } else if (char === '"') quoted = true;
    else if (char === "," || char === ";" || char === "\t") { cells.push(current); current = ""; }
    else current += char;
  }
  cells.push(current);
  return cells;
}

async function readGrid(file: File): Promise<string[][]> {
  if (/\.(csv|txt)$/i.test(file.name)) {
    return (await file.text()).replace(/^﻿/, "").split(/\r?\n/).map(splitCsvLine);
  }
  const { Workbook } = await import("exceljs");
  const workbook = new Workbook();
  await workbook.xlsx.load(await file.arrayBuffer());
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];
  const grid: string[][] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const values = (row.values as unknown[]).slice(1); // exceljs rows are 1-based
    grid.push(values.map((value) => cellText(value).trim()));
  });
  return grid;
}

/**
 * Reads the first sheet of an `.xlsx` (or a `.csv`): the email column is the one whose header says email/البريد,
 * else the first column holding addresses; name and phone columns are optional. A header row is skipped.
 */
export async function parseEmailSheet(file: File): Promise<ParsedEmailSheet> {
  const grid = (await readGrid(file)).filter((row) => row.some((cell) => cell.trim()));
  if (!grid.length) return { rows: [], emailColumn: "", skippedBlank: 0 };
  const header = grid[0];
  const headerIsLabels = !header.some((cell) => LOOKS_LIKE_EMAIL.test(cell));
  let emailIndex = headerIsLabels ? header.findIndex((cell) => EMAIL_HEADER.test(cell)) : -1;
  if (emailIndex < 0) {
    const width = Math.max(...grid.map((row) => row.length));
    for (let column = 0; column < width && emailIndex < 0; column += 1) {
      if (grid.some((row) => LOOKS_LIKE_EMAIL.test(row[column] ?? ""))) emailIndex = column;
    }
  }
  if (emailIndex < 0) return { rows: [], emailColumn: "", skippedBlank: 0 };
  const nameIndex = headerIsLabels ? header.findIndex((cell, i) => i !== emailIndex && NAME_HEADER.test(cell)) : -1;
  const phoneIndex = headerIsLabels ? header.findIndex((cell, i) => i !== emailIndex && i !== nameIndex && PHONE_HEADER.test(cell)) : -1;
  const body = headerIsLabels ? grid.slice(1) : grid;
  let skippedBlank = 0;
  const rows: AccessImportRow[] = [];
  for (const row of body) {
    const email = (row[emailIndex] ?? "").trim();
    if (!email) { skippedBlank += 1; continue; }
    rows.push({
      email,
      full_name: nameIndex >= 0 ? row[nameIndex]?.trim() || null : null,
      phone: phoneIndex >= 0 ? row[phoneIndex]?.trim() || null : null,
    });
  }
  return { rows, emailColumn: headerIsLabels ? header[emailIndex] || `#${emailIndex + 1}` : `#${emailIndex + 1}`, skippedBlank };
}
