import { createElement, useEffect, useMemo, useRef, useState } from "react";

import { Modal } from "@/components/ui/modal";
import { Button, Field } from "@/components/ui/kit";
import { SelectField } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { PrintReport } from "@/components/reports/print-report";
import { formatExportCell } from "@/lib/export/columns";
import { saveReportCopy, stampedName } from "@/lib/export/save-copy";
import type { ExportColumn, ExportMeta, PdfOrientation } from "@/lib/export/types";
import { localeOf, useLang, useT } from "@/lib/i18n";

export type ReportEditorProps<T> = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Starting title; the admin can change it. */
  title: string;
  /** File name without extension; a date stamp is added. */
  filename: string;
  /** Columns in their starting order; `initialKeys` picks the ones shown at first (default all). */
  columns: ExportColumn<T>[];
  initialKeys?: string[];
  rows: T[];
  meta?: ExportMeta;
  /** Extra context saved with the library copy (range, criteria...). */
  saveMeta?: Record<string, unknown>;
  /** Permissions an admin needs to open the library copy (SEC-03); empty = all of yours. */
  libraryScopes?: string[];
};

/** Report width in CSS px for each orientation (matches `styles/print.css`). */
const PAPER_WIDTH: Record<PdfOrientation, number> = { portrait: 794, landscape: 1123 };

/**
 * Full-screen editor for a branded PDF report. The form edits the wording around the data (title, subtitle,
 * intro, notes, prepared-by), the layout (orientation, summary tiles, filter lines) and which columns and rows
 * are printed, in which column order. Cell values are never editable: the report always shows the real data.
 * The preview is the same `PrintReport` the PDF is rasterised from, scaled to fit.
 */
export function ReportEditor<T>({ open, onOpenChange, title: initialTitle, filename, columns, initialKeys, rows, meta, saveMeta, libraryScopes }: ReportEditorProps<T>) {
  const t = useT();
  const lang = useLang();
  const [title, setTitle] = useState(initialTitle);
  const [subtitle, setSubtitle] = useState("");
  const [intro, setIntro] = useState("");
  const [notes, setNotes] = useState("");
  const [preparedBy, setPreparedBy] = useState("");
  const [orientation, setOrientation] = useState<PdfOrientation>(columns.length > 7 ? "landscape" : "portrait");
  const [showSummary, setShowSummary] = useState(true);
  const [showFilters, setShowFilters] = useState(true);
  const [order, setOrder] = useState(() => columns.map((column) => ({ key: column.key, on: initialKeys ? initialKeys.includes(column.key) : true })));
  const [hidden, setHidden] = useState<Set<number>>(() => new Set());
  const [rowLimit, setRowLimit] = useState("");
  const [busy, setBusy] = useState(false);
  const [openedAt] = useState(() => new Date());

  const byKey = useMemo(() => new Map(columns.map((column) => [column.key, column])), [columns]);
  const shownColumns = order.filter((item) => item.on).map((item) => byKey.get(item.key)).filter((column): column is ExportColumn<T> => Boolean(column));
  const limit = Number.parseInt(rowLimit, 10);
  const keptRows = useMemo(() => {
    const kept = rows.filter((_, index) => !hidden.has(index));
    return Number.isFinite(limit) && limit > 0 ? kept.slice(0, limit) : kept;
  }, [rows, hidden, limit]);
  const generatedAt = `${t("تاريخ التصدير", "Generated")}: ${new Intl.DateTimeFormat(localeOf(lang), { dateStyle: "medium", timeStyle: "short" }).format(openedAt)}`;
  const labelColumn = shownColumns[0] ?? columns[0];

  const reportProps = {
    lang,
    title: title.trim() || initialTitle,
    generatedAt,
    columns: shownColumns,
    rows: keptRows,
    meta,
    subtitle: subtitle.trim() || undefined,
    intro,
    notes,
    preparedBy: preparedBy.trim() || undefined,
    orientation,
    showSummary,
    showFilters,
  };

  // Fit the paper to the preview pane.
  const paneRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const pane = paneRef.current;
    if (!pane) return;
    const fit = () => setScale(Math.min(1, Math.max(0.3, (pane.clientWidth - 48) / PAPER_WIDTH[orientation])));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(pane);
    return () => observer.disconnect();
  }, [orientation, open]);

  const move = (index: number, delta: number) =>
    setOrder((current) => {
      const target = index + delta;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  const toggleRow = (index: number) =>
    setHidden((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });

  const exportPdf = async () => {
    if (busy) return;
    if (shownColumns.length === 0) {
      toast.warning(t("اختر عمودًا واحدًا على الأقل", "Pick at least one column"));
      return;
    }
    setBusy(true);
    try {
      const file = stampedName(filename, "pdf");
      const { renderReportToPdf } = await import("@/lib/export/pdf");
      const blob = await renderReportToPdf(createElement(PrintReport<T>, reportProps), file, { orientation });
      const saved = await saveReportCopy({
        blob,
        filename: file,
        title: reportProps.title,
        source: "report_editor",
        scopes: libraryScopes,
        meta: {
          ...saveMeta,
          rows: keptRows.length,
          columns: shownColumns.map((column) => column.header),
          filters: showFilters ? (meta?.filters ?? []) : [],
          orientation,
        },
      });
      toast.success(
        t("تم تصدير التقرير", "Report exported"),
        `${keptRows.length} ${t("سجل", "rows")}${saved ? ` · ${t("حُفظت نسخة في مكتبة التقارير", "A copy was saved to the reports library")}` : ""}`,
      );
    } catch (error) {
      toast.error(t("تعذّر التصدير", "Export failed"), error instanceof Error ? error.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      size="xl"
      className="ma-modal--editor"
      title={t("تحرير التقرير", "Edit report")}
      footer={
        <>
          <span className="ma-xport__hint">
            {t(`${keptRows.length} سجل · ${shownColumns.length} عمود`, `${keptRows.length} rows · ${shownColumns.length} columns`)}
          </span>
          <Button kind="ghost" label={t("إغلاق", "Close")} onClick={() => onOpenChange(false)} disabled={busy} />
          <Button kind="primary" icon={busy ? "refresh" : "download"} label={busy ? t("جارٍ التصدير…", "Exporting…") : t("تصدير PDF", "Export PDF")} onClick={() => void exportPdf()} disabled={busy} />
        </>
      }
    >
      <div className="ma-editor">
        <div className="ma-editor__form">
          <div className="ma-editor__group">
            <div className="ma-editor__group-title">{t("النص", "Wording")}</div>
            <Field id="report-title" label={t("العنوان", "Title")} value={title} onChange={setTitle} />
            <Field id="report-subtitle" label={t("عنوان فرعي", "Subtitle")} value={subtitle} onChange={setSubtitle} />
            <Field id="report-intro" type="textarea" rows={3} label={t("مقدمة", "Introduction")} value={intro} onChange={setIntro} hint={t("افصل الفقرات بسطر فارغ.", "Separate paragraphs with a blank line.")} />
            <Field id="report-notes" type="textarea" rows={3} label={t("ملاحظات / خلاصة", "Notes / conclusion")} value={notes} onChange={setNotes} />
            <Field id="report-by" label={t("أعدّه", "Prepared by")} value={preparedBy} onChange={setPreparedBy} />
          </div>

          <div className="ma-editor__group">
            <div className="ma-editor__group-title">{t("التخطيط", "Layout")}</div>
            <SelectField<PdfOrientation>
              label={t("اتجاه الصفحة", "Page orientation")}
              showLabel
              fullWidth
              size="md"
              value={orientation}
              onChange={setOrientation}
              options={[
                { value: "portrait", label: t("طولي", "Portrait") },
                { value: "landscape", label: t("عرضي", "Landscape") },
              ]}
            />
            {meta?.summary?.length ? (
              <label className="ma-check">
                <input type="checkbox" checked={showSummary} onChange={(event) => setShowSummary(event.target.checked)} />
                <span>{t("إظهار بطاقات الملخّص", "Show summary tiles")}</span>
              </label>
            ) : null}
            {meta?.filters?.length ? (
              <label className="ma-check">
                <input type="checkbox" checked={showFilters} onChange={(event) => setShowFilters(event.target.checked)} />
                <span>{t("إظهار سطور الفلاتر", "Show filter lines")}</span>
              </label>
            ) : null}
            <Field
              id="report-limit"
              type="number"
              min={1}
              label={t("أقصى عدد للصفوف", "Row limit")}
              value={rowLimit}
              onChange={setRowLimit}
              hint={t("اتركه فارغًا لطباعة كل الصفوف.", "Leave empty to print every row.")}
            />
          </div>

          <div className="ma-editor__group">
            <div className="ma-editor__group-title">{t("الأعمدة وترتيبها", "Columns and order")}</div>
            <div className="ma-editor__list">
              {order.map((item, index) => {
                const column = byKey.get(item.key);
                if (!column) return null;
                return (
                  <div className="ma-editor__item" key={item.key}>
                    <label className="ma-check">
                      <input
                        type="checkbox"
                        checked={item.on}
                        onChange={(event) => setOrder((current) => current.map((entry) => (entry.key === item.key ? { ...entry, on: event.target.checked } : entry)))}
                      />
                      <span title={column.header}>{column.header}</span>
                    </label>
                    <Button sm kind="ghost" icon="up" aria-label={t("تحريك لأعلى", "Move up")} disabled={index === 0} onClick={() => move(index, -1)} />
                    <Button sm kind="ghost" icon="down" aria-label={t("تحريك لأسفل", "Move down")} disabled={index === order.length - 1} onClick={() => move(index, 1)} />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="ma-editor__group">
            <div className="ma-editor__group-title">
              {t("الصفوف", "Rows")} ({rows.length - hidden.size}/{rows.length})
            </div>
            <div className="ma-xport__row">
              <Button sm kind="ghost" label={t("إظهار الكل", "Show all")} disabled={hidden.size === 0} onClick={() => setHidden(new Set())} />
            </div>
            <div className="ma-editor__list">
              {rows.map((row, index) => (
                <div className="ma-editor__item" key={index}>
                  <label className="ma-check">
                    <input type="checkbox" checked={!hidden.has(index)} onChange={() => toggleRow(index)} />
                    <span>
                      {index + 1}. {labelColumn ? formatExportCell(labelColumn, row) : ""}
                    </span>
                  </label>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="ma-editor__preview" ref={paneRef} aria-label={t("معاينة", "Preview")}>
          <div className="ma-editor__paper" style={{ width: PAPER_WIDTH[orientation], zoom: scale }}>
            <PrintReport<T> {...reportProps} preview />
          </div>
        </div>
      </div>
    </Modal>
  );
}
