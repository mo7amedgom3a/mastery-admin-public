import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";

import { downloadInstallmentsCsv, installmentsKeys, installmentsQueries, listInstallmentContracts, type InstallmentContract, type InstallmentFilters, type InstallmentTotals } from "@/lib/api";
import { riyadhBounds } from "@/lib/dates";
import { formatDate, formatMinor, formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { customerHref } from "@/lib/refs";
import { AppLink } from "@/components/ui/app-link";
import { Alert, Badge, Button, Card, ErrorAlert, Kpi, PageHead } from "@/components/ui/kit";
import type { Column } from "@/components/ui/data-table";
import { PagedList, type ListFilter } from "@/components/ui/paged-list";

import { SalesPeriodFilter, useSalesPeriod } from "../components/sales-period";
import { InstallmentPolicyCard } from "../installments/policy-card";
import { CONTRACT_STATUS, FILTER_STATUSES } from "../installments/labels";

const percent = (rate: number) => `${Math.round(rate * 1000) / 10}%`;

/** Money per currency. Amounts of different currencies are never added together. */
function Totals({ data }: { data: InstallmentTotals }) {
  const t = useT();
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label={t("عقود مفتوحة", "Open contracts")} value={formatNumber(data.open_contracts)} />
        <Kpi label={t("عقود متأخرة", "Late contracts")} value={formatNumber(data.late_contracts)} />
        <Kpi label={t("نسبة التأخر", "Late rate")} value={percent(data.late_rate)} meta={t("من العقود المفتوحة", "of open contracts")} />
        <Kpi label={t("نسبة التحصيل", "Collection rate")} value={percent(data.collection_rate)} meta={t("مما حلّ موعده", "of what is due")} />
      </div>
      {data.currencies.length ? (
        <Card flush title={t("المبالغ حسب العملة", "Amounts by currency")}>
          <div className="ma-table-wrap">
            <table className="ma-table">
              <thead>
                <tr>
                  <th>{t("العملة", "Currency")}</th><th>{t("العقود", "Contracts")}</th><th>{t("قيمة العقود", "Contracted")}</th><th>{t("المحصّل", "Collected")}</th>
                  <th>{t("المسترد", "Refunded")}</th><th>{t("الصافي", "Net")}</th><th>{t("المتبقي", "Remaining")}</th><th>{t("المتأخر", "Overdue")}</th>
                </tr>
              </thead>
              <tbody>
                {data.currencies.map((row) => (
                  <tr key={row.currency_code}>
                    <td>{row.currency_code}</td>
                    <td className="ma-num">{formatNumber(row.contracts)}</td>
                    {[row.contracted_minor, row.collected_minor, row.refunded_minor, row.net_minor, row.remaining_minor, row.overdue_minor].map((value, index) => (
                      <td key={index} className="ma-num">{formatMinor(value, row.currency_code)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}
      {data.expected.length ? (
        <Card flush title={t("المتوقع تحصيله كل شهر", "Expected each month")}>
          <div className="ma-table-wrap">
            <table className="ma-table">
              <thead><tr><th>{t("الشهر", "Month")}</th><th>{t("المبلغ", "Amount")}</th></tr></thead>
              <tbody>
                {data.expected.map((row) => (
                  <tr key={`${row.month}-${row.currency_code}`}><td className="ma-num">{row.month}</td><td className="ma-num">{formatMinor(row.amount_minor, row.currency_code)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}
    </div>
  );
}

/** Contracts paid monthly by card: what was collected, what is due and who is late. */
export default function InstallmentsPage() {
  const t = useT();
  const canSeePolicy = useCan("installments.plans");
  // What the list shows now: the figures and the CSV follow the same filters.
  const [shown, setShown] = useState<InstallmentFilters>({});
  const [period, setPeriod] = useSalesPeriod();
  const totals = useQuery(installmentsQueries.totals(shown));
  const csv = useMutation({ mutationFn: () => downloadInstallmentsCsv(shown) });

  const columns: Column<InstallmentContract>[] = [
    {
      key: "contract", header: t("العقد", "Contract"),
      cell: (row) => (
        <AppLink className="ma-link ma-link--plain" to={`/sales/installments/${row.contract_id}`}>
          <span className="ma-cell-main"><bdi>{row.title}</bdi></span>
          <span className="ma-cell-sub"><bdi className="ma-num">{row.contract_number}</bdi></span>
        </AppLink>
      ),
    },
    {
      key: "customer", header: t("العميل", "Customer"),
      cell: (row) => (
        <AppLink className="ma-link ma-link--plain" to={customerHref(`b2c:${row.customer_id}`)}>
          <span className="ma-cell-main"><bdi>{row.customer_name ?? "—"}</bdi></span>
          <span className="ma-cell-sub"><bdi>{row.customer_email ?? "—"}</bdi></span>
        </AppLink>
      ),
    },
    {
      key: "status", header: t("الحالة", "Status"),
      cell: (row) => (
        <span className="flex flex-wrap gap-2">
          <Badge def={CONTRACT_STATUS[row.status]} />
          {row.has_alert ? <Badge def={{ label: { ar: "يحتاج متابعة", en: "Needs attention" }, tone: "danger" }} /> : null}
        </span>
      ),
    },
    {
      key: "paid", header: t("المدفوع", "Paid"),
      cell: (row) => (
        <>
          <span className="ma-num">{formatMinor(row.paid_minor, row.currency_code)}</span>
          <span className="ma-cell-sub">{t(`${row.paid_count} من ${row.payments_count} دفعات`, `${row.paid_count} of ${row.payments_count} payments`)}</span>
        </>
      ),
    },
    { key: "remaining", header: t("المتبقي", "Remaining"), cell: (row) => <span className="ma-num">{formatMinor(row.remaining_minor, row.currency_code)}</span> },
    {
      key: "next", header: t("الدفعة القادمة", "Next payment"),
      cell: (row) =>
        row.next_due_at && row.next_amount_minor ? (
          <>
            {formatDate(row.next_due_at)}
            <span className="ma-cell-sub ma-num">{formatMinor(row.next_amount_minor, row.currency_code)}</span>
          </>
        ) : "—",
    },
    { key: "created", header: t("تاريخ الشراء", "Bought"), cell: (row) => formatDate(row.created_at) },
  ];

  const filters: ListFilter[] = [
    { key: "status", label: t("كل الحالات", "All statuses"), options: FILTER_STATUSES.map((value) => ({ value, label: t(CONTRACT_STATUS[value].label.ar, CONTRACT_STATUS[value].label.en) })) },
    { key: "late", label: t("كل المواعيد", "Late or on time"), options: [{ value: "true", label: t("المتأخر فقط", "Late only") }] },
  ];

  return (
    <>
      <PageHead
        title={t("التقسيط المباشر", "Installments")}
        sub={t("عقود تُدفع شهريًا بالبطاقة عبر Stripe، وتتحمل ماستري مخاطر تحصيلها.", "Contracts paid monthly by card through Stripe. Mastery carries the collection risk.")}
        actions={<Button icon="download" label={csv.isPending ? t("جارٍ التجهيز…", "Preparing…") : t("تنزيل CSV", "Download CSV")} disabled={csv.isPending} onClick={() => csv.mutate()} />}
      />
      <ErrorAlert error={csv.error} title={t("تعذّر تنزيل الملف", "Could not download the file")} />
      <ErrorAlert error={totals.error} />
      {totals.data ? <Totals data={totals.data} /> : null}
      <div className="ma-section-gap">
        <PagedList
          queryKeyBase={installmentsKeys.lists}
          scope={period}
          toolbar={<SalesPeriodFilter label={t("عقود اليوم", "Bought today")} value={period} onChange={setPeriod} />}
          refreshOnFocus
          fetchPage={({ query, offset, limit, filters: selected }) => {
            const next: InstallmentFilters = {
              query: query || undefined,
              status: (selected.status || undefined) as InstallmentFilters["status"],
              late: selected.late === "true" ? true : undefined,
              ...riyadhBounds(period),
            };
            setShown((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
            return listInstallmentContracts({ ...next, limit, offset });
          }}
          columns={columns}
          searchPlaceholder={t("ابحث برقم العقد أو العميل أو المنتج…", "Search contract, customer or product…")}
          filters={filters}
          empty={t("لا عقود تقسيط. تظهر هنا بعد دفع أول قسط.", "No contracts. They appear here once the first payment is made.")}
        />
      </div>
      {totals.data && !totals.data.currencies.length && !Object.values(shown).some(Boolean) ? (
        <Alert kind="info" title={t("كيف يبدأ التقسيط؟", "How do installments start?")}>
          {t("افتح منتجًا سعره عند الحد الأدنى أو أعلى، أو باقة سنوية، ثم أضف خطة من تبويب «التقسيط» وفعّلها.", "Open a product priced at the minimum or above, or an annual plan, go to its Installments tab, then add a plan and switch it on.")}
        </Alert>
      ) : null}
      {canSeePolicy ? <InstallmentPolicyCard /> : null}
    </>
  );
}
