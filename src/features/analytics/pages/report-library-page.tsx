import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { apiDate } from "@/lib/dates";
import {
  ApiError,
  deleteReportFile,
  getReportFileLink,
  listReportFiles,
  reportLibraryKeys,
  type ReportFile,
  type ReportFileKind,
  type ReportFileSource,
} from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { type Column } from "@/components/ui/data-table";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { Badge, Button, ErrorAlert, PageHead, type BadgeDef } from "@/components/ui/kit";
import { PagedList, type ListFilter } from "@/components/ui/paged-list";
import { toast } from "@/components/ui/toast";

const SOURCE_BADGE: Record<ReportFileSource, BadgeDef> = {
  agent: { label: { ar: "الوكيل الذكي", en: "AI agent" }, tone: "info" },
  table_export: { label: { ar: "تصدير جدول", en: "Table export" }, tone: "neutral" },
  report_editor: { label: { ar: "محرر التقارير", en: "Report editor" }, tone: "success" },
  resource_report: { label: { ar: "تقرير مورد", en: "Resource report" }, tone: "warning" },
};

const KIND_LABEL: Record<ReportFileKind, string> = { xlsx: "Excel", pdf: "PDF", csv: "CSV" };

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${formatNumber(Math.round(bytes / 102.4) / 10)} KB`;
  return `${formatNumber(Math.round(bytes / (1024 * 102.4)) / 10)} MB`;
}

/** Opens a saved report through a short-lived private link. */
async function downloadReportFile(fileId: string) {
  const link = await getReportFileLink(fileId);
  const anchor = document.createElement("a");
  anchor.href = link.url;
  anchor.download = link.filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

/**
 * Every exported report (table exports, the PDF editor, product reports and AI agent files), stored
 * privately and kept 90 days. Admins see their own files; report readers see the whole team's.
 */
export default function ReportLibraryPage() {
  const t = useT();
  const queryClient = useQueryClient();
  const [deleting, setDeleting] = useState<ReportFile | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<unknown>(null);

  const remove = useMutation({
    mutationFn: (file: ReportFile) => deleteReportFile(file.file_id),
    onSuccess: () => {
      setDeleting(null);
      toast.success(t("تم حذف التقرير", "Report deleted"));
      void queryClient.invalidateQueries({ queryKey: reportLibraryKeys.all });
    },
  });

  const download = async (file: ReportFile) => {
    setDownloading(file.file_id);
    setDownloadError(null);
    try {
      await downloadReportFile(file.file_id);
    } catch (error) {
      // 404: the file expired or you may no longer open it (SEC-03).
      setDownloadError(
        error instanceof ApiError && error.status === 404
          ? new Error(t("التقرير غير متاح: انتهت مدته أو لم تعد تملك صلاحية فتحه.", "This report is unavailable: it expired or you may no longer open it."))
          : error,
      );
    } finally {
      setDownloading(null);
    }
  };

  const columns: Column<ReportFile>[] = [
    {
      key: "title",
      header: t("التقرير", "Report"),
      cell: (row) => (
        <span>
          <span className="ma-cell-main">{row.title}</span>
          <span className="ma-cell-sub"><bdi>{row.filename}</bdi></span>
        </span>
      ),
      exportValue: (row) => row.title,
    },
    { key: "kind", header: t("الصيغة", "Format"), cell: (row) => <span className="ma-badge ma-badge--neutral">{KIND_LABEL[row.kind] ?? row.kind}</span>, exportValue: (row) => KIND_LABEL[row.kind] ?? row.kind },
    { key: "source", header: t("المصدر", "Source"), cell: (row) => <Badge def={SOURCE_BADGE[row.source]} />, exportValue: (row) => row.source },
    { key: "by", header: t("أنشأه", "Created by"), cell: (row) => (row.mine ? t("أنت", "You") : row.created_by || "—"), exportValue: (row) => row.created_by ?? "" },
    {
      key: "scopes",
      header: t("يراه من يملك", "Visible to holders of"),
      exportValue: (row) => (row.required_scopes ?? []).join(", "),
      cell: (row) =>
        row.required_scopes == null ? (
          <span className="ma-help">{t("أنت والمشرف العام", "You and super admins")}</span>
        ) : row.required_scopes.includes("*") ? (
          <Badge def={{ label: { ar: "المشرف العام فقط", en: "Super admins only" }, tone: "warning" }} />
        ) : (
          <span className="ma-cell-flex" style={{ gap: 4, flexWrap: "wrap" }}>
            {row.required_scopes.slice(0, 4).map((scope) => (
              <Badge key={scope} def={{ label: { ar: scope, en: scope }, tone: "neutral" }} />
            ))}
            {row.required_scopes.length > 4 ? <span className="ma-help" title={row.required_scopes.join(", ")}>+{row.required_scopes.length - 4}</span> : null}
          </span>
        ),
    },
    { key: "size", header: t("الحجم", "Size"), align: "end", cell: (row) => <span className="ma-num">{formatSize(row.size_bytes)}</span>, exportKind: "number", exportValue: (row) => row.size_bytes },
    {
      key: "created",
      header: t("التاريخ", "Created"),
      cell: (row) => formatDateTime(row.created_at),
      exportKind: "datetime",
      exportValue: (row) => (row.created_at ? apiDate(row.created_at) : null),
    },
    {
      key: "expires",
      header: t("يُحذف في", "Deleted on"),
      cell: (row) => <span className="ma-cell-sub">{formatDateTime(row.expires_at)}</span>,
      exportKind: "datetime",
      exportValue: (row) => (row.expires_at ? apiDate(row.expires_at) : null),
    },
    {
      key: "actions",
      header: "",
      align: "end",
      exportable: false,
      cell: (row) => (
        <span className="ma-cell-flex">
          <Button
            sm
            kind="soft"
            icon="download"
            label={t("تنزيل", "Download")}
            disabled={downloading === row.file_id}
            onClick={() => void download(row)}
          />
          {row.can_delete ?? row.mine ? (
            <Button sm kind="ghost" icon="trash" label={t("حذف", "Delete")} onClick={() => setDeleting(row)} />
          ) : null}
        </span>
      ),
    },
  ];

  const filters: ListFilter[] = [
    {
      key: "source",
      label: t("كل المصادر", "All sources"),
      options: (Object.keys(SOURCE_BADGE) as ReportFileSource[]).map((value) => ({ value, label: t(SOURCE_BADGE[value].label.ar, SOURCE_BADGE[value].label.en) })),
    },
    {
      key: "kind",
      label: t("كل الصيغ", "All formats"),
      options: (Object.keys(KIND_LABEL) as ReportFileKind[]).map((value) => ({ value, label: KIND_LABEL[value] })),
    },
    {
      key: "mine",
      label: t("كل الفريق", "Whole team"),
      options: [{ value: "true", label: t("تقاريري فقط", "Only mine") }],
    },
  ];

  return (
    <>
      <PageHead
        title={t("مكتبة التقارير", "Reports library")}
        sub={t(
          "كل ملف Excel أو PDF يُصدَّر من الجداول أو محرر التقارير أو الوكيل الذكي يُحفظ هنا بشكل خاص لمدة 90 يوماً.",
          "Every Excel or PDF exported from tables, the report editor or the AI agents is kept here privately for 90 days.",
        )}
      />
      <ErrorAlert error={downloadError ?? remove.error} />
      <PagedList
        queryKeyBase={[...reportLibraryKeys.all, "paged"]}
        fetchPage={({ query, offset, limit, filters: selected }) =>
          listReportFiles({
            query,
            offset,
            limit,
            source: (selected.source || undefined) as ReportFileSource | undefined,
            kind: (selected.kind || undefined) as ReportFileKind | undefined,
            mine: selected.mine === "true" ? true : undefined,
          }).then((page) => ({ ...page, offset, limit }))
        }
        columns={columns}
        filters={filters}
        searchPlaceholder={t("ابحث باسم التقرير أو الملف…", "Search report or file name…")}
        empty={t("لا تقارير محفوظة بعد. صدّر أي جدول وسيظهر هنا.", "No saved reports yet. Export any table and it shows up here.")}
        refreshOnFocus
      />
      <ConfirmModal
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("حذف التقرير؟", "Delete this report?")}
        message={deleting?.title ?? ""}
        description={t("يُحذف الملف من التخزين نهائياً.", "The file is removed from storage for good.")}
        confirmLabel={t("حذف", "Delete")}
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </>
  );
}
