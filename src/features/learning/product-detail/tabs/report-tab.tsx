import { useQuery } from "@tanstack/react-query";

import { apiDate } from "@/lib/dates";
import {
  listResourceLearners,
  resourceReportKeys,
  type AccessState,
  type ResourceLearner,
} from "@/lib/api";
import { formatAmount, formatDateTime, formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { customerHref } from "@/lib/refs";
import { AppLink } from "@/components/ui/app-link";
import { type Column } from "@/components/ui/data-table";
import { Badge, ErrorAlert, Kpi, type BadgeDef } from "@/components/ui/kit";
import { PagedList, type ListFilter } from "@/components/ui/paged-list";

const STATE_BADGE: Record<AccessState, BadgeDef> = {
  active: { label: { ar: "نشط", en: "Active" }, tone: "success" },
  expired: { label: { ar: "منتهٍ", en: "Expired" }, tone: "neutral" },
  suspended: { label: { ar: "موقوف", en: "Suspended" }, tone: "warning" },
  revoked: { label: { ar: "مسحوب", en: "Revoked" }, tone: "danger" },
};

const ACCESS_LABEL: Record<ResourceLearner["access_kind"], { ar: string; en: string }> = {
  purchase: { ar: "شراء", en: "Purchase" },
  admin_grant: { ar: "منح إداري", en: "Admin grant" },
  gift: { ar: "هدية", en: "Gift" },
  free: { ar: "مجاني", en: "Free" },
  subscription: { ar: "اشتراك", en: "Subscription" },
  lms_import: { ar: "من منصة التعلم", en: "LMS import" },
};

const pct = (value?: number | null) => (value == null ? "—" : `${formatNumber(Math.round(value))}%`);

/**
 * The learning report of one product: summary figures plus every learner (contact, access state and
 * kind, progress, certificate, payment). Filter by state or search, then export the rows to Excel/PDF.
 */
export function ReportTab({ productId, productTitle }: { productId: string; productTitle?: string | null }) {
  const t = useT();
  const summary = useQuery({
    queryKey: [...resourceReportKeys.learners(productId), "summary"],
    queryFn: () => listResourceLearners(productId, { limit: 1 }),
  });
  const s = summary.data?.summary;
  const accessLabel = (kind: ResourceLearner["access_kind"]) => {
    const label = ACCESS_LABEL[kind];
    return label ? t(label.ar, label.en) : kind;
  };
  const stateLabel = (state: AccessState) => t(STATE_BADGE[state].label.ar, STATE_BADGE[state].label.en);

  const columns: Column<ResourceLearner>[] = [
    {
      key: "learner",
      header: t("المتعلم", "Learner"),
      exportValue: (row) => row.full_name ?? "",
      cell: (row) => (
        <AppLink to={customerHref(row.customer_ref)} className="ma-link ma-link--plain">
          <span className="ma-cell-main">{row.full_name || "—"}</span>
          <span className="ma-cell-sub"><bdi>{row.email ?? "—"}</bdi></span>
        </AppLink>
      ),
    },
    { key: "phone", header: t("الهاتف", "Phone"), exportValue: (row) => row.phone ?? "", cell: (row) => <bdi className="ma-num">{row.phone || "—"}</bdi> },
    { key: "state", header: t("الحالة", "State"), exportValue: (row) => stateLabel(row.state), cell: (row) => <Badge def={STATE_BADGE[row.state]} /> },
    { key: "access", header: t("نوع الوصول", "Access"), exportValue: (row) => accessLabel(row.access_kind), cell: (row) => <span className="ma-cell-sub">{accessLabel(row.access_kind)}</span> },
    {
      key: "progress",
      header: t("التقدم", "Progress"),
      align: "end",
      exportKind: "number",
      exportValue: (row) => (row.progress_pct == null ? null : Math.round(row.progress_pct)),
      cell: (row) => <span className="ma-num">{pct(row.progress_pct)}</span>,
    },
    {
      key: "certificate",
      header: t("الشهادة", "Certificate"),
      exportValue: (row) => row.certificate_code ?? "",
      cell: (row) =>
        row.certificate_code ? (
          <span>
            <span className="ma-cell-main"><bdi>{row.certificate_code}</bdi></span>
            <span className="ma-cell-sub">{formatDateTime(row.certificate_issued_at)}</span>
          </span>
        ) : (
          "—"
        ),
    },
    {
      key: "certificate_date",
      header: t("تاريخ الشهادة", "Certificate date"),
      exportKind: "datetime",
      exportValue: (row) => (row.certificate_issued_at ? apiDate(row.certificate_issued_at) : null),
      cell: (row) => <span className="ma-cell-sub">{formatDateTime(row.certificate_issued_at)}</span>,
    },
    {
      key: "paid",
      header: t("المدفوع", "Paid"),
      align: "end",
      exportKind: "number",
      exportValue: (row) => row.paid_amount ?? null,
      cell: (row) => <span className="ma-num">{row.paid_amount != null ? formatAmount(row.paid_amount, row.currency_code ?? "USD") : "—"}</span>,
    },
    {
      key: "payment_method",
      header: t("طريقة الدفع", "Payment method"),
      exportValue: (row) => [row.payment_provider, row.payment_method].filter(Boolean).join(" · "),
      cell: (row) => <span className="ma-cell-sub">{[row.payment_provider, row.payment_method].filter(Boolean).join(" · ") || "—"}</span>,
    },
    {
      key: "enrolled",
      header: t("تاريخ الانضمام", "Enrolled"),
      exportKind: "datetime",
      exportValue: (row) => (row.enrolled_at ? apiDate(row.enrolled_at) : null),
      cell: (row) => formatDateTime(row.enrolled_at),
    },
    {
      key: "expires",
      header: t("ينتهي", "Expires"),
      exportKind: "datetime",
      exportValue: (row) => (row.expires_at ? apiDate(row.expires_at) : null),
      cell: (row) => <span className="ma-cell-sub">{row.expires_at ? formatDateTime(row.expires_at) : t("دائم", "Lifetime")}</span>,
    },
  ];

  const filters: ListFilter[] = [
    {
      key: "state",
      label: t("كل الحالات", "All states"),
      options: (Object.keys(STATE_BADGE) as AccessState[]).map((value) => ({ value, label: stateLabel(value) })),
    },
  ];

  const revenue = s ? Object.entries(s.revenue).map(([currency, amount]) => formatAmount(amount, currency)).join(" · ") : "";
  const title = productTitle || summary.data?.product.title || summary.data?.product.slug || "";

  return (
    <>
      <ErrorAlert error={summary.error} />
      <div className="ma-kpis">
        <Kpi icon="users" label={t("المتعلمون", "Learners")} value={s ? formatNumber(s.learners) : "…"} meta={s ? `${formatNumber(s.active)} ${t("نشط", "active")}` : undefined} />
        <Kpi icon="chart" label={t("متوسط التقدم", "Avg progress")} value={s ? pct(s.avg_progress_pct) : "…"} meta={s ? `${formatNumber(s.completed)} ${t("أكملوا", "completed")}` : undefined} />
        <Kpi icon="award" label={t("الشهادات", "Certificates")} value={s ? formatNumber(s.certificates) : "…"} />
        <Kpi
          icon="clock"
          label={t("منتهٍ / موقوف / مسحوب", "Expired / suspended / revoked")}
          value={s ? `${formatNumber(s.expired)} / ${formatNumber(s.suspended)} / ${formatNumber(s.revoked)}` : "…"}
        />
        <Kpi icon="card" label={t("الإيراد", "Revenue")} value={s ? revenue || "—" : "…"} />
      </div>
      <PagedList
        queryKeyBase={[...resourceReportKeys.learners(productId), "paged"]}
        fetchPage={({ query, offset, limit, filters: selected }) =>
          listResourceLearners(productId, {
            query,
            offset,
            limit,
            state: (selected.state || undefined) as AccessState | undefined,
          }).then((page) => ({ ...page, offset, limit }))
        }
        columns={columns}
        filters={filters}
        searchPlaceholder={t("ابحث بالاسم أو البريد أو الهاتف…", "Search name, email or phone…")}
        empty={t("لا متعلمين لهذا المنتج.", "No learners for this product.")}
        exportConfig={{
          filename: `learners-${summary.data?.product.slug ?? productId}`,
          title: t(`تقرير المتعلمين — ${title}`, `Learners report — ${title}`),
          pdf: true,
          fetchSize: 100,
          extraColumns: [{ key: "email", header: t("البريد", "Email"), value: (row) => row.email ?? "" }],
        }}
      />
    </>
  );
}
