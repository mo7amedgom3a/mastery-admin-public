import type { ExportColumn, ExportKind, ExportValue } from "./types";

/** Comparison a criteria rule applies to one column. */
export type CriteriaOp = "contains" | "equals" | "not_equals" | "gt" | "lt" | "between" | "before" | "after" | "empty" | "not_empty";

export type CriteriaRule = { id: string; key: string; op: CriteriaOp; value: string; value2: string };

export type CriteriaMode = "and" | "or";

export type ColumnFamily = "text" | "number" | "date";

export function familyOf(kind: ExportKind | undefined): ColumnFamily {
  if (kind === "number" || kind === "money") return "number";
  if (kind === "date" || kind === "datetime") return "date";
  return "text";
}

/** Operators offered for a column family (the first is the default). */
export const OPS_BY_FAMILY: Record<ColumnFamily, CriteriaOp[]> = {
  text: ["contains", "equals", "not_equals", "empty", "not_empty"],
  number: ["equals", "not_equals", "gt", "lt", "between", "empty", "not_empty"],
  date: ["after", "before", "between", "equals", "empty", "not_empty"],
};

/** Operators that take no value, and those that take two. */
export const NO_VALUE: CriteriaOp[] = ["empty", "not_empty"];
export const TWO_VALUES: CriteriaOp[] = ["between"];

const isBlank = (value: ExportValue) => value === null || value === undefined || value === "" || (value instanceof Date && Number.isNaN(value.getTime()));

function asNumber(value: ExportValue): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "string") {
    const cleaned = value.replace(/[^\d.\-−]/g, "").replace("−", "-");
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** Day number (local) of a value, so date rules compare whole days. */
function asDay(value: ExportValue | string): number | null {
  if (value === null || value === undefined || value === "") return null;
  const date = value instanceof Date ? value : new Date(typeof value === "number" ? value : String(value));
  if (Number.isNaN(date.getTime())) return null;
  return Math.floor(new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() / 86_400_000);
}

function asText(value: ExportValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  return String(value).toLocaleLowerCase().trim();
}

/** True when a rule can run: it has a column and, when the operator needs one, a value. */
export function ruleIsComplete(rule: CriteriaRule): boolean {
  if (!rule.key) return false;
  if (NO_VALUE.includes(rule.op)) return true;
  if (!rule.value.trim()) return false;
  return !TWO_VALUES.includes(rule.op) || Boolean(rule.value2.trim());
}

function matches<T>(row: T, column: ExportColumn<T>, rule: CriteriaRule): boolean {
  const value = column.value(row);
  if (rule.op === "empty") return isBlank(value);
  if (rule.op === "not_empty") return !isBlank(value);
  const family = familyOf(column.kind);

  if (family === "date") {
    const day = asDay(value);
    const a = asDay(rule.value);
    const b = asDay(rule.value2);
    if (day === null || a === null) return false;
    if (rule.op === "equals") return day === a;
    if (rule.op === "not_equals") return day !== a;
    if (rule.op === "after" || rule.op === "gt") return day > a;
    if (rule.op === "before" || rule.op === "lt") return day < a;
    if (rule.op === "between") return b !== null && day >= Math.min(a, b) && day <= Math.max(a, b);
    return false;
  }

  if (family === "number") {
    const number = asNumber(value);
    const a = asNumber(rule.value);
    const b = asNumber(rule.value2);
    if (rule.op === "contains") return asText(value).includes(rule.value.toLocaleLowerCase().trim());
    if (number === null || a === null) return false;
    if (rule.op === "equals") return number === a;
    if (rule.op === "not_equals") return number !== a;
    if (rule.op === "gt" || rule.op === "after") return number > a;
    if (rule.op === "lt" || rule.op === "before") return number < a;
    if (rule.op === "between") return b !== null && number >= Math.min(a, b) && number <= Math.max(a, b);
    return false;
  }

  const text = asText(value);
  const needle = rule.value.toLocaleLowerCase().trim();
  if (rule.op === "contains") return text.includes(needle);
  if (rule.op === "equals") return text === needle;
  if (rule.op === "not_equals") return text !== needle;
  // Text columns that hold numbers (DOM exports) still compare numerically.
  const number = asNumber(value);
  const a = asNumber(rule.value);
  const b = asNumber(rule.value2);
  if (number === null || a === null) return false;
  if (rule.op === "gt") return number > a;
  if (rule.op === "lt") return number < a;
  if (rule.op === "between") return b !== null && number >= Math.min(a, b) && number <= Math.max(a, b);
  return false;
}

/** Keeps the rows that pass every rule (`and`) or any rule (`or`). Incomplete rules are ignored. */
export function applyCriteria<T>(rows: T[], columns: ExportColumn<T>[], rules: CriteriaRule[], mode: CriteriaMode): T[] {
  const active = rules
    .filter(ruleIsComplete)
    .map((rule) => ({ rule, column: columns.find((column) => column.key === rule.key) }))
    .filter((item): item is { rule: CriteriaRule; column: ExportColumn<T> } => Boolean(item.column));
  if (active.length === 0) return rows;
  return rows.filter((row) =>
    mode === "and" ? active.every(({ rule, column }) => matches(row, column, rule)) : active.some(({ rule, column }) => matches(row, column, rule)),
  );
}
