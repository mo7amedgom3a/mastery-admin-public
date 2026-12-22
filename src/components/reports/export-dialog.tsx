import { createElement, useMemo, useState } from "react";

import { Modal } from "@/components/ui/modal";
import { Alert, Button } from "@/components/ui/kit";
import { SelectField } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { PrintReport } from "@/components/reports/print-report";
import { ReportEditor } from "@/components/reports/report-editor";
import { LibraryScopePicker } from "@/components/reports/library-scope-picker";
import { EXCEL_ROW_LIMIT, PDF_ROW_LIMIT } from "@/lib/export/fetch-all";
import {
  applyCriteria,
  familyOf,
  NO_VALUE,
  OPS_BY_FAMILY,
  ruleIsComplete,
  TWO_VALUES,
  type CriteriaMode,
  type CriteriaOp,
  type CriteriaRule,
} from "@/lib/export/criteria";
import { saveReportCopy, stampedName } from "@/lib/export/save-copy";
import type { ExportColumn, ExportMeta } from "@/lib/export/types";
import { localeOf, useLang, useT } from "@/lib/i18n";

/** Everything the advanced export needs to know about one table. */
export type AdvancedExportSource<T> = {
  title: string;
  /** File name without extension; a date stamp is added. */
  filename: string;
  /** Every exportable column, in table order. */
  columns: ExportColumn<T>[];
  /** Columns ticked at first (the visible ones). Defaults to all. */
  defaultKeys?: string[];
  meta?: ExportMeta;
  /** Rows of the current page, in display order. */
  pageRows: T[];
  /** Total rows matching the table's search and filters, when known. */
  total?: number;
  /** Whole filtered + sorted result (paged lists). Without it `pageRows` is the whole result. */
  fetchAll?: (max: number, onProgress?: (done: number, total: number) => void) => Promise<{ items: T[]; truncated: boolean }>;
  /** Rows `start` (0-based) to `start + count`, fetched without the rows before them. */
  fetchRange?: (start: number, count: number, onProgress?: (done: number, total: number) => void) => Promise<{ items: T[]; total: number }>;
};

type Scope = "page" | "all" | "range";
type Format = "xlsx" | "pdf" | "csv";

type Prepared<T> = { rows: T[]; columns: ExportColumn<T>[]; meta: ExportMeta; saveMeta: Record<string, unknown>; truncated: boolean };

let ruleSeq = 0;
const newRule = (key: string, op: CriteriaOp): CriteriaRule => ({ id: `r${++ruleSeq}`, key, op, value: "", value2: "" });

/**
 * «تصدير متقدّم»: pick the rows (current page, the whole filtered result, or a 1-based range such as 50–80),
 * the columns, extra criteria applied on the fetched rows, and the format (Excel, PDF, CSV). PDF can go
 * through the report editor first. Every file is downloaded and a copy is kept in the reports library.
 */
export function ExportDialog<T>({ open, onOpenChange, source }: { open: boolean; onOpenChange: (open: boolean) => void; source: AdvancedExportSource<T> }) {
  const t = useT();
  const lang = useLang();
  const { columns } = source;
  const remote = Boolean(source.fetchAll || source.fetchRange);
  const knownTotal = source.total ?? (remote ? undefined : source.pageRows.length);

  const [scope, setScope] = useState<Scope>("page");
  const [from, setFrom] = useState("1");
  const [to, setTo] = useState(String(Math.min(knownTotal ?? 50, 50) || 1));
  const [keys, setKeys] = useState<string[]>(() => {
    const initial = source.defaultKeys?.filter((key) => columns.some((column) => column.key === key));
    return initial?.length ? initial : columns.map((column) => column.key);
  });
  const [rules, setRules] = useState<CriteriaRule[]>([]);
  const [mode, setMode] = useState<CriteriaMode>("and");
  const [format, setFormat] = useState<Format>("xlsx");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [editor, setEditor] = useState<Prepared<T> | null>(null);
  const [libraryScopes, setLibraryScopes] = useState<string[]>([]);

  const byKey = useMemo(() => new Map(columns.map((column) => [column.key, column])), [columns]);
  const limit = format === "pdf" ? PDF_ROW_LIMIT : EXCEL_ROW_LIMIT;
  const start = Math.max(1, Number.parseInt(from, 10) || 1);
  const end = Number.parseInt(to, 10) || 0;
  const rangeError =
    scope !== "range"
      ? null
      : end < start
        ? t("نهاية النطاق يجب أن تكون بعد بدايته.", "The range end must come after its start.")
        : knownTotal !== undefined && start > knownTotal
          ? t(`البداية أكبر من عدد السجلات (${knownTotal}).`, `The start is past the last record (${knownTotal}).`)
          : end - start + 1 > limit
            ? t(`الحد الأقصى ${limit} سجل لهذه الصيغة.`, `At most ${limit} rows for this format.`)
            : null;
  const selectedColumns = columns.filter((column) => keys.includes(column.key));

  const opLabel = (op: CriteriaOp, family: ReturnType<typeof familyOf>): string => {
    const labels: Record<CriteriaOp, string> = {
      contains: t("يحتوي", "contains"),
      equals: family === "date" ? t("في يوم", "on") : t("يساوي", "equals"),
      not_equals: t("لا يساوي", "not equal to"),
      gt: t("أكبر من", "greater than"),
      lt: t("أصغر من", "less than"),
      between: t("بين", "between"),
      before: t("قبل", "before"),
      after: t("بعد", "after"),
      empty: t("فارغ", "is empty"),
      not_empty: t("غير فارغ", "is not empty"),
    };
    return labels[op];
  };

  const describeRules = (): string[] =>
    rules.filter(ruleIsComplete).map((rule) => {
      const column = byKey.get(rule.key);
      const family = familyOf(column?.kind);
      const value = NO_VALUE.includes(rule.op) ? "" : TWO_VALUES.includes(rule.op) ? ` ${rule.value} – ${rule.value2}` : ` ${rule.value}`;
      return `${column?.header ?? rule.key} ${opLabel(rule.op, family)}${value}`;
    });

  /** Rows for the chosen scope, before criteria. */
  const loadRows = async (): Promise<{ rows: T[]; truncated: boolean; scopeLine: string }> => {
    const onProgress = (done: number, total: number) => setProgress(t(`جارٍ جلب السجلات… ${done} / ${total}`, `Fetching records… ${done} / ${total}`));
    if (scope === "page") return { rows: source.pageRows, truncated: false, scopeLine: t("النطاق: الصفحة الحالية", "Scope: current page") };
    if (scope === "all") {
      const scopeLine = t("النطاق: كل النتائج المطابقة", "Scope: every matching record");
      if (!source.fetchAll) return { rows: source.pageRows.slice(0, limit), truncated: source.pageRows.length > limit, scopeLine };
      const all = await source.fetchAll(limit, onProgress);
      return { rows: all.items, truncated: all.truncated, scopeLine };
    }
    const count = end - start + 1;
    const scopeLine = t(`النطاق: السجلات ${start}–${end}`, `Scope: records ${start}–${end}`);
    if (source.fetchRange) {
      const part = await source.fetchRange(start - 1, count, onProgress);
      return { rows: part.items.slice(0, count), truncated: false, scopeLine };
    }
    if (source.fetchAll) {
      const all = await source.fetchAll(end, onProgress);
      return { rows: all.items.slice(start - 1, end), truncated: false, scopeLine };
    }
    return { rows: source.pageRows.slice(start - 1, end), truncated: false, scopeLine };
  };

  const prepare = async (): Promise<Prepared<T> | null> => {
    if (selectedColumns.length === 0) {
      toast.warning(t("اختر عمودًا واحدًا على الأقل", "Pick at least one column"));
      return null;
    }
    const loaded = await loadRows();
    const rows = applyCriteria(loaded.rows, columns, rules, mode);
    const criteria = describeRules();
    const criteriaLines = criteria.length ? [`${t("الشروط", "Criteria")} (${mode === "and" ? t("كلها", "all") : t("أيٌّ منها", "any")}): ${criteria.join(" · ")}`] : [];
    const filters = [...(source.meta?.filters ?? []), loaded.scopeLine, ...criteriaLines];
    return {
      rows,
      columns: selectedColumns,
      truncated: loaded.truncated,
      meta: { ...source.meta, filters, truncated: loaded.truncated },
      saveMeta: {
        scope,
        range: scope === "range" ? { from: start, to: end } : undefined,
        criteria,
        criteria_mode: mode,
        fetched: loaded.rows.length,
      },
    };
  };

  const run = async (target: "download" | "editor") => {
    if (busy || rangeError) return;
    setBusy(true);
    setProgress(null);
    try {
      const prepared = await prepare();
      if (!prepared) return;
      if (target === "editor") {
        setEditor(prepared);
        return;
      }
      const { rows, columns: picked, meta, saveMeta } = prepared;
      const file = stampedName(source.filename, format);
      const generatedAt = `${t("تاريخ التصدير", "Generated")}: ${new Intl.DateTimeFormat(localeOf(lang), { dateStyle: "medium", timeStyle: "short" }).format(new Date())}`;
      let blob: Blob;
      if (format === "xlsx") {
        const { exportTableToExcel } = await import("@/lib/export/excel");
        blob = await exportTableToExcel({ filename: file, title: source.title, columns: picked, rows, rtl: lang === "ar", generatedAtLabel: generatedAt, meta });
      } else if (format === "csv") {
        const { exportTableToCsv } = await import("@/lib/export/csv");
        blob = await exportTableToCsv({ filename: file, columns: picked, rows });
      } else {
        const { renderReportToPdf } = await import("@/lib/export/pdf");
        const orientation = picked.length > 7 ? "landscape" : "portrait";
        blob = await renderReportToPdf(createElement(PrintReport<T>, { lang, title: source.title, generatedAt, columns: picked, rows, meta, orientation }), file, { orientation });
      }
      const saved = await saveReportCopy({
        blob,
        filename: file,
        title: source.title,
        source: "table_export",
        scopes: libraryScopes,
        meta: { ...saveMeta, rows: rows.length, columns: picked.map((column) => column.header), filters: meta.filters ?? [] },
      });
      const savedHint = saved ? ` · ${t("حُفظت نسخة في مكتبة التقارير", "A copy was saved to the reports library")}` : "";
      if (prepared.truncated) toast.warning(t("تم التصدير جزئيًا", "Exported partially"), t(`توقف التصدير عند ${limit} سجل.`, `The export stopped at ${limit} rows.`) + savedHint);
      else toast.success(t("تم التصدير", "Export ready"), `${rows.length} ${t("سجل", "rows")}${savedHint}`);
      onOpenChange(false);
    } catch (error) {
      toast.error(t("تعذّر التصدير", "Export failed"), error instanceof Error ? error.message : undefined);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const updateRule = (id: string, patch: Partial<CriteriaRule>) => setRules((current) => current.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)));

  const scopeOptions: { value: Scope; label: string }[] = [
    { value: "page", label: t(`الصفحة الحالية (${source.pageRows.length})`, `Current page (${source.pageRows.length})`) },
    { value: "all", label: knownTotal !== undefined ? t(`كل النتائج (${knownTotal})`, `All results (${knownTotal})`) : t("كل النتائج", "All results") },
    { value: "range", label: t("نطاق محدد", "A range") },
  ];

  if (editor) {
    return (
      <ReportEditor<T>
        open={open}
        onOpenChange={(next) => {
          // Closing the editor goes back to the export options.
          if (!next) setEditor(null);
        }}
        title={source.title}
        filename={source.filename}
        columns={columns}
        initialKeys={editor.columns.map((column) => column.key)}
        rows={editor.rows}
        meta={editor.meta}
        saveMeta={editor.saveMeta}
        libraryScopes={libraryScopes}
      />
    );
  }

  return (
    <Modal
      open={open}
      onOpenChange={(next) => !busy && onOpenChange(next)}
      size="lg"
      title={t("تصدير متقدّم", "Advanced export")}
      description={source.title}
      footer={
        <>
          {progress ? <span className="ma-xport__progress">{progress}</span> : null}
          <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={() => onOpenChange(false)} disabled={busy} />
          {format === "pdf" ? <Button kind="secondary" icon="edit" label={t("تحرير التقرير", "Edit report")} onClick={() => void run("editor")} disabled={busy || Boolean(rangeError)} /> : null}
          <Button
            kind="primary"
            icon={busy ? "refresh" : "download"}
            label={busy ? t("جارٍ التصدير…", "Exporting…") : t("تصدير", "Export")}
            onClick={() => void run("download")}
            disabled={busy || Boolean(rangeError)}
          />
        </>
      }
    >
      <div className="ma-xport">
        <section className="ma-xport__section">
          <div className="ma-xport__heading">{t("السجلات", "Records")}</div>
          <div className="ma-xport__row" role="radiogroup" aria-label={t("السجلات", "Records")}>
            {scopeOptions.map((option) => (
              <label className="ma-check" key={option.value}>
                <input type="radio" name="export-scope" checked={scope === option.value} onChange={() => setScope(option.value)} />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
          {scope === "range" ? (
            <div className="ma-xport__row">
              <label className="ma-xport__row">
                <span>{t("من", "From")}</span>
                <input className="ma-input" type="number" min={1} value={from} onChange={(event) => setFrom(event.target.value)} aria-label={t("من السجل", "From record")} />
              </label>
              <label className="ma-xport__row">
                <span>{t("إلى", "To")}</span>
                <input className="ma-input" type="number" min={1} value={to} onChange={(event) => setTo(event.target.value)} aria-label={t("إلى السجل", "To record")} />
              </label>
              {knownTotal !== undefined ? <span className="ma-xport__hint">{t(`من أصل ${knownTotal}`, `of ${knownTotal}`)}</span> : null}
            </div>
          ) : null}
          {rangeError ? <Alert kind="warning" title={rangeError} /> : null}
          <span className="ma-xport__hint">
            {t(
              "تُطبَّق الفلاتر والبحث والترتيب الحالية للجدول، ثم الشروط أدناه.",
              "The table's current search, filters and sort apply, then the criteria below.",
            )}
          </span>
        </section>

        <section className="ma-xport__section">
          <div className="ma-xport__heading">
            <span>
              {t("الأعمدة", "Columns")} ({keys.length}/{columns.length})
            </span>
            <span className="ma-xport__row">
              <Button sm kind="ghost" label={t("تحديد الكل", "Select all")} onClick={() => setKeys(columns.map((column) => column.key))} />
              <Button sm kind="ghost" label={t("إلغاء الكل", "Select none")} onClick={() => setKeys([])} />
            </span>
          </div>
          <div className="ma-xport__cols">
            {columns.map((column) => (
              <label className="ma-check" key={column.key}>
                <input
                  type="checkbox"
                  checked={keys.includes(column.key)}
                  onChange={(event) =>
                    setKeys((current) =>
                      event.target.checked ? columns.map((item) => item.key).filter((key) => key === column.key || current.includes(key)) : current.filter((key) => key !== column.key),
                    )
                  }
                />
                <span>{column.header}</span>
              </label>
            ))}
          </div>
        </section>

        <section className="ma-xport__section">
          <div className="ma-xport__heading">
            <span>{t("شروط إضافية", "Extra criteria")}</span>
            {rules.length > 1 ? (
              <SelectField<CriteriaMode>
                label={t("طريقة الجمع", "Combine")}
                value={mode}
                onChange={setMode}
                options={[
                  { value: "and", label: t("كل الشروط (و)", "Match all (AND)") },
                  { value: "or", label: t("أيّ شرط (أو)", "Match any (OR)") },
                ]}
              />
            ) : null}
          </div>
          {rules.map((rule) => {
            const column = byKey.get(rule.key);
            const family = familyOf(column?.kind);
            const inputType = family === "date" ? "date" : family === "number" ? "number" : "text";
            return (
              <div className="ma-xport__rule" key={rule.id}>
                <SelectField
                  label={t("العمود", "Column")}
                  fullWidth
                  value={rule.key}
                  onChange={(key) => updateRule(rule.id, { key, op: OPS_BY_FAMILY[familyOf(byKey.get(key)?.kind)][0], value: "", value2: "" })}
                  options={columns.map((item) => ({ value: item.key, label: item.header }))}
                />
                <SelectField<CriteriaOp>
                  label={t("الشرط", "Condition")}
                  fullWidth
                  value={rule.op}
                  onChange={(op) => updateRule(rule.id, { op })}
                  options={OPS_BY_FAMILY[family].map((op) => ({ value: op, label: opLabel(op, family) }))}
                />
                {NO_VALUE.includes(rule.op) ? (
                  <span />
                ) : (
                  <input className="ma-input" type={inputType} value={rule.value} onChange={(event) => updateRule(rule.id, { value: event.target.value })} aria-label={t("القيمة", "Value")} />
                )}
                {TWO_VALUES.includes(rule.op) ? (
                  <input className="ma-input" type={inputType} value={rule.value2} onChange={(event) => updateRule(rule.id, { value2: event.target.value })} aria-label={t("القيمة الثانية", "Second value")} />
                ) : (
                  <span />
                )}
                <Button sm kind="ghost" icon="trash" aria-label={t("حذف الشرط", "Remove condition")} onClick={() => setRules((current) => current.filter((item) => item.id !== rule.id))} />
              </div>
            );
          })}
          <div className="ma-xport__row">
            <Button
              sm
              icon="plus"
              label={t("إضافة شرط", "Add condition")}
              disabled={columns.length === 0}
              onClick={() => {
                const first = selectedColumns[0] ?? columns[0];
                setRules((current) => [...current, newRule(first.key, OPS_BY_FAMILY[familyOf(first.kind)][0])]);
              }}
            />
          </div>
        </section>

        <section className="ma-xport__section">
          <div className="ma-xport__heading">{t("الصيغة", "Format")}</div>
          <div className="ma-xport__row" role="radiogroup" aria-label={t("الصيغة", "Format")}>
            {(
              [
                ["xlsx", t("Excel (.xlsx)", "Excel (.xlsx)")],
                ["pdf", t("تقرير PDF", "PDF report")],
                ["csv", t("CSV (UTF-8)", "CSV (UTF-8)")],
              ] as [Format, string][]
            ).map(([value, label]) => (
              <label className="ma-check" key={value}>
                <input type="radio" name="export-format" checked={format === value} onChange={() => setFormat(value)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
          {format === "pdf" ? (
            <span className="ma-xport__hint">
              {t(`تقرير PDF حتى ${PDF_ROW_LIMIT} سجل. «تحرير التقرير» يتيح تعديل العنوان والنص والأعمدة والصفوف قبل التصدير.`, `PDF reports hold up to ${PDF_ROW_LIMIT} rows. "Edit report" lets you change the title, text, columns and rows before exporting.`)}
            </span>
          ) : null}
        </section>

        <LibraryScopePicker value={libraryScopes} onChange={setLibraryScopes} />
      </div>
    </Modal>
  );
}
