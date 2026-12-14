import { dirOf, translate, type Lang } from "@/lib/i18n";
import { formatExportCell } from "@/lib/export/columns";
import type { ExportColumn, ExportMeta, PdfOrientation } from "@/lib/export/types";
import logoSvg from "@/assets/brand/ma-logo-coral-ink.svg?raw";

/** A pre-rendered chart image placed between the summary tiles and the table. */
export type PrintFigure = { src: string; width: number; height: number };

export type PrintReportProps<T> = {
  lang: Lang;
  title: string;
  generatedAt: string;
  columns: ExportColumn<T>[];
  rows: T[];
  meta?: ExportMeta;
  figures?: PrintFigure[];
  /** Line under the title (report editor). */
  subtitle?: string;
  /** Paragraphs shown before the table. */
  intro?: string;
  /** Notes / conclusion after the table. */
  notes?: string;
  /** "Prepared by" line in the meta block. */
  preparedBy?: string;
  /** A4 orientation; landscape renders the report wider so `renderReportToPdf` can fit it. */
  orientation?: PdfOrientation;
  /** Summary tiles (default shown). */
  showSummary?: boolean;
  /** Filter lines in the meta block (default shown). */
  showFilters?: boolean;
  /** Render in the page flow (editor preview) instead of off-screen for the PDF capture. */
  preview?: boolean;
};

function Paragraphs({ text, className }: { text: string; className: string }) {
  const parts = text.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
  return (
    <div className={className} data-pdf-block>
      {parts.map((part, index) => (
        <p key={index}>{part}</p>
      ))}
    </div>
  );
}

const isNumeric = (column: ExportColumn<never>) => column.align === "end" || column.kind === "money" || column.kind === "number";
/** Long unbroken values (emails, ids, links) may break anywhere; words and dates stay whole. */
const LONG_TOKEN = /\S{22,}/;
const cellClass = (column: ExportColumn<never>, text: string) =>
  [
    isNumeric(column) ? "is-num" : "",
    column.kind && column.kind !== "text" ? "is-nowrap" : "",
    LONG_TOKEN.test(text) ? "is-break" : "",
  ]
    .filter(Boolean)
    .join(" ") || undefined;

/**
 * The branded A4 report that `lib/export/pdf.ts` rasterises: kit logo, title with the coral rule,
 * meta lines, summary tiles and the table. Styled by `styles/print.css` (always the light palette).
 * `data-pdf-*` attributes mark the page-break candidates the paginator measures.
 */
export function PrintReport<T>({
  lang,
  title,
  generatedAt,
  columns,
  rows,
  meta,
  figures,
  subtitle,
  intro,
  notes,
  preparedBy,
  orientation = "portrait",
  showSummary = true,
  showFilters = true,
  preview = false,
}: PrintReportProps<T>) {
  const t = (ar: string, en: string) => translate(lang, ar, en);
  const className = ["pdf-report", orientation === "landscape" ? "pdf-report--landscape" : "", preview ? "pdf-report--preview" : ""].filter(Boolean).join(" ");
  return (
    <div className={className} dir={dirOf(lang)} lang={lang}>
      <div data-pdf-block>
        <div className="pdf-report__brand">
          <span role="img" aria-label="Mastery Academy" dangerouslySetInnerHTML={{ __html: logoSvg }} />
          <span className="pdf-report__brand-note">{t("لوحة الإدارة", "Admin dashboard")}</span>
        </div>
        <h1 className="pdf-report__title">{title}</h1>
        {subtitle ? <div className="pdf-report__subtitle">{subtitle}</div> : null}
        <div className="pdf-report__rule" />
        <div className="pdf-report__meta">
          <span>{generatedAt}</span>
          {preparedBy ? (
            <span>
              {t("أعدّه", "Prepared by")}: {preparedBy}
            </span>
          ) : null}
          {(showFilters ? (meta?.filters ?? []) : []).map((line) => (
            <span key={line}>{line}</span>
          ))}
          <span>
            {t("عدد السجلات", "Records")}: {rows.length}
          </span>
        </div>
      </div>

      {intro?.trim() ? <Paragraphs text={intro} className="pdf-report__text" /> : null}

      {showSummary && meta?.summary?.length ? (
        <div className="pdf-report__summary" data-pdf-block>
          {meta.summary.map((tile) => (
            <div className="pdf-report__tile" key={tile.label}>
              <div className="pdf-report__tile-label">{tile.label}</div>
              <div className="pdf-report__tile-value">{tile.value}</div>
            </div>
          ))}
        </div>
      ) : null}

      {(figures ?? []).map((figure, index) => (
        <div className="pdf-report__figure" data-pdf-block key={index}>
          <img src={figure.src} width={figure.width / 2} height={figure.height / 2} alt="" />
        </div>
      ))}

      {rows.length === 0 ? (
        <div className="pdf-report__empty" data-pdf-block>
          {t("لا توجد بيانات.", "No data.")}
        </div>
      ) : (
        <table className={columns.length > 8 ? "pdf-report__table pdf-report__table--dense" : "pdf-report__table"}>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.key} className={isNumeric(column) ? "is-num" : undefined}>
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                {columns.map((column) => {
                  const text = formatExportCell(column, row);
                  return (
                    <td key={column.key} className={cellClass(column, text)}>
                      <bdi>{text}</bdi>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {notes?.trim() ? <Paragraphs text={notes} className="pdf-report__text pdf-report__text--notes" /> : null}

      {meta?.truncated ? (
        <div className="pdf-report__note" data-pdf-block>
          {t("تم اقتطاع النتيجة عند الحد الأقصى لعدد الصفوف. قم بتضييق الفلاتر لتصدير الباقي.", "The result was cut at the row limit. Narrow the filters to export the rest.")}
        </div>
      ) : null}
    </div>
  );
}
