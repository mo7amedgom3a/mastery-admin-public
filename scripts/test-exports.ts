import assert from "node:assert/strict";
import ExcelJS from "exceljs";

import { buildCsv } from "../src/lib/export/csv";
import { neutralizeSpreadsheetFormula } from "../src/lib/export/csv-cell";
import { exportTableToExcel } from "../src/lib/export/excel";
import { buildLegacyCsv } from "../src/lib/export/legacy-csv";
import type { ExportColumn } from "../src/lib/export/types";

type Row = { name: string; note: string };

const hostile = ["=1+1", "+SUM(A1)", "-2+3", "@cmd", "\t=1+1"];
const rows: Row[] = hostile.map((value, index) => ({ name: value, note: `row ${index}` }));
const columns: ExportColumn<Row>[] = [
  { key: "name", header: "Name", value: (row) => row.name, kind: "text" },
  { key: "note", header: "Note", value: (row) => row.note, kind: "text" },
];

for (const value of hostile) {
  assert.equal(neutralizeSpreadsheetFormula(value), `'${value}`, `shared CSV formula guard failed for ${JSON.stringify(value)}`);
}
assert.equal(neutralizeSpreadsheetFormula("normal value"), "normal value");
const legacy = buildLegacyCsv(["customer", "note"], hostile.map((value) => [value, "x"]));
for (const value of hostile) {
  assert.ok(legacy.includes(`"'${value}"`), `legacy CSV did not neutralize ${JSON.stringify(value)}`);
}

const csv = await buildCsv(columns, rows).text();
for (const value of hostile) {
  const escaped = value.startsWith("=") || value.startsWith("+") || value.startsWith("-") || value.startsWith("@") || value.startsWith("\t");
  if (escaped) assert.ok(csv.includes(`'${value}`), `CSV did not neutralize ${JSON.stringify(value)}`);
}
assert.doesNotMatch(csv, /^Name,Note\r\n=1\+1/m);

const blob = await exportTableToExcel({
  filename: "security-test.xlsx",
  title: "Security test",
  columns,
  rows,
  rtl: false,
  generatedAtLabel: "2026-12-15",
  download: false,
});
const workbook = new ExcelJS.Workbook();
await workbook.xlsx.load(await blob.arrayBuffer());
const sheet = workbook.worksheets[0];
const bodyStart = 5;
hostile.forEach((value, index) => {
  const cell = sheet.getCell(bodyStart + index, 1);
  assert.equal(cell.value, value, `XLSX changed the value at row ${bodyStart + index}`);
  assert.equal(cell.formula, undefined, "XLSX must not turn user text into a formula");
});

console.log("export formula-injection checks: ok");
