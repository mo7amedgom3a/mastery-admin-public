import { apiDate } from "@/lib/dates";
import {
  listResourceReports,
  resourceReportKeys,
  type ResourceProductType,
  type ResourceReportRow,
} from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { productTabHref } from "@/lib/refs";
import { AppLink } from "@/components/ui/app-link";
import { type Column } from "@/components/ui/data-table";
import { PageHead } from "@/components/ui/kit";
import { PagedList, type ListFilter } from "@/components/ui/paged-list";

const TYPE_LABEL: Record<ResourceProductType, { ar: string; en: string }> = {
  course: { ar: "دورة", en: "Course" },
  diploma: { ar: "دبلومة", en: "Diploma" },
  live_diploma: { ar: "دبلوم مباشر", en: "Live diploma" },
  package: { ar: "حزمة", en: "Package" },
  bundle: { ar: "باقة", en: "Bundle" },
};

const pct = (value?: number | null) => (value == null ? "—" : `${formatNumber(Math.round(value))}%`);

/**
 * The learning report of every resource (course, diploma, package…): who holds it, in which state,
 * average progress, completions and certificates. A row opens the product's own report tab, where
 * its learners can be filtered and exported.
 */
export default function ResourcesReportPage() {
  const t = useT();
  const typeLabel = (type: string) => {
    const label = TYPE_LABEL[type as ResourceProductType];
    return label ? t(label.ar, label.en) : type;
  };

  const columns: Column<ResourceReportRow>[] = [
    {
      key: "title",
      header: t("المورد", "Resource"),
      exportValue: (row) => row.title || row.slug,
      cell: (row) => (
        <AppLink to={productTabHref(`b2c:${row.product_id}`, "report")} className="ma-link ma-link--plain">
          <span className="ma-cell-main">{row.title || row.slug}</span>
          <span className="ma-cell-sub">{typeLabel(row.product_type)}</span>
        </AppLink>
      ),
    },
    { key: "type", header: t("النوع", "Type"), exportValue: (row) => typeLabel(row.product_type), cell: (row) => <span className="ma-badge ma-badge--neutral">{typeLabel(row.product_type)}</span> },
    { key: "learners", header: t("المتعلمون", "Learners"), align: "end", exportKind: "number", exportValue: (row) => row.learners, cell: (row) => <span className="ma-num">{formatNumber(row.learners)}</span> },
    { key: "active", header: t("نشط", "Active"), align: "end", exportKind: "number", exportValue: (row) => row.active, cell: (row) => <span className="ma-num">{formatNumber(row.active)}</span> },
    { key: "expired", header: t("منتهٍ", "Expired"), align: "end", exportKind: "number", exportValue: (row) => row.expired, cell: (row) => <span className="ma-num">{formatNumber(row.expired)}</span> },
    {
      key: "stopped",
      header: t("موقوف / مسحوب", "Suspended / revoked"),
      align: "end",
      exportKind: "number",
      exportValue: (row) => row.suspended + row.revoked,
      cell: (row) => <span className="ma-num">{formatNumber(row.suspended + row.revoked)}</span>,
    },
    { key: "progress", header: t("متوسط التقدم", "Avg progress"), align: "end", exportKind: "number", exportValue: (row) => (row.avg_progress_pct == null ? null : Math.round(row.avg_progress_pct)), cell: (row) => <span className="ma-num">{pct(row.avg_progress_pct)}</span> },
    { key: "completed", header: t("أكملوا", "Completed"), align: "end", exportKind: "number", exportValue: (row) => row.completed, cell: (row) => <span className="ma-num">{formatNumber(row.completed)}</span> },
    { key: "certificates", header: t("الشهادات", "Certificates"), align: "end", exportKind: "number", exportValue: (row) => row.certificates, cell: (row) => <span className="ma-num">{formatNumber(row.certificates)}</span> },
    {
      key: "last",
      header: t("آخر انضمام", "Last enrolled"),
      exportKind: "datetime",
      exportValue: (row) => (row.last_enrolled_at ? apiDate(row.last_enrolled_at) : null),
      cell: (row) => <span className="ma-cell-sub">{formatDateTime(row.last_enrolled_at)}</span>,
    },
  ];

  const filters: ListFilter[] = [
    {
      key: "product_type",
      label: t("كل الأنواع", "All types"),
      options: (Object.keys(TYPE_LABEL) as ResourceProductType[]).map((value) => ({ value, label: t(TYPE_LABEL[value].ar, TYPE_LABEL[value].en) })),
    },
  ];

  return (
    <>
      <PageHead
        title={t("الموارد", "Resources")}
        sub={t(
          "تقرير التعلّم لكل دورة ودبلومة وحزمة: المتعلمون وحالاتهم والتقدم والإكمال والشهادات. افتح أي مورد لتقرير متعلميه وتصديره.",
          "The learning report of every course, diploma and package: learners by state, progress, completions and certificates. Open a resource for its learners report and exports.",
        )}
      />
      <PagedList
        queryKeyBase={[...resourceReportKeys.overview(), "paged"]}
        fetchPage={({ query, offset, limit, filters: selected }) =>
          listResourceReports({
            query,
            offset,
            limit,
            product_type: (selected.product_type || undefined) as ResourceProductType | undefined,
          }).then((page) => ({ ...page, offset, limit }))
        }
        columns={columns}
        filters={filters}
        searchPlaceholder={t("ابحث باسم المورد…", "Search resources…")}
        empty={t("لا موارد.", "No resources.")}
        exportConfig={{
          filename: "resources-report",
          title: t("تقرير الموارد", "Resources report"),
          pdf: true,
          fetchSize: 100,
        }}
      />
    </>
  );
}
