import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";

import { downloadInstallmentsCsv, installmentsKeys, installmentsQueries, listInstallmentContracts, type InstallmentContract, type InstallmentFilters, type InstallmentTotals } from "@/lib/api";
import { riyadhBounds } from "@/lib/dates";
import { formatDate, formatMinor, formatNumber } from "@/lib/format";
import { formatUsd } from "@/lib/usd";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { customerHref } from "@/lib/refs";
import { AppLink } from "@/components/ui/app-link";
import { Badge, Button, Card, ErrorAlert, Kpi, PageHead } from "@/components/ui/kit";
import type { Column } from "@/components/ui/data-table";
import { PagedList, type ListFilter } from "@/components/ui/paged-list";

import { SalesPeriodFilter, useSalesPeriod } from "../components/sales-period";
import { DefaultPlansCard } from "../installments/plans";
import { InstallmentPolicyCard } from "../installments/policy-card";
import { InstallmentProductsList } from "../installments/products-list";
import { CONTRACT_STATUS, FILTER_STATUSES } from "../installments/labels";

const percent = (rate: number) => `${Math.round(rate * 1000) / 10}%`;

/** The money in dollars, each contract at the rate it was signed at. Per currency only when a rate is missing. */
function Totals({ data }: { data: InstallmentTotals }) {
  const t = useT();
  const amounts = data.usd ? (data.usd.contracts ? [data.usd] : []) : data.currencies;
  const expected = data.expected_usd ?? data.expected;
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label={t("عقود مفتوحة", "Open contracts")} value={formatNumber(data.open_contracts)} />
        <Kpi label={t("عقود متأخرة", "Late contracts")} value={formatNumber(data.late_contracts)} />
        <Kpi label={t("نسبة التأخر", "Late rate")} value={percent(data.late_rate)} meta={t("من العقود المفتوحة", "of open contracts")} />
        <Kpi label={t("نسبة التحصيل", "Collection rate")} value={percent(data.collection_rate)} meta={t("مما حلّ موعده", "of what is due")} />
      </div>
      {amounts.length ? (
        <Card flush title={t("المبالغ", "Amounts")}>
          <div className="ma-table-wrap">
            <table className="ma-table">
              <thead>
                <tr>
                  {data.usd ? null : <th>{t("العملة", "Currency")}</th>}<th>{t("العقود", "Contracts")}</th><th>{t("قيمة العقود", "Contracted")}</th><th>{t("المحصّل", "Collected")}</th>
                  <th>{t("المسترد", "Refunded")}</th><th>{t("الصافي", "Net")}</th><th>{t("المتبقي", "Remaining")}</th><th>{t("المتأخر", "Overdue")}</th>
                </tr>
              </thead>
              <tbody>
                {amounts.map((row) => (
                  <tr key={row.currency_code}>
                    {data.usd ? null : <td>{row.currency_code}</td>}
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
      {expected.length ? (
        <Card flush title={t("المتوقع تحصيله كل شهر", "Expected each month")}>
          <div className="ma-table-wrap">
            <table className="ma-table">
              <thead><tr><th>{t("الشهر", "Month")}</th><th>{t("المبلغ", "Amount")}</th></tr></thead>
              <tbody>
                {expected.map((row) => (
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

/** Installments: the contracts, which products offer them, and the plans and rules of all of them. */
export default function InstallmentsPage() {
  const t = useT();
  const canSeePlans = useCan("installments.plans");
  const [params] = useSearchParams();
  const wanted = params.get("tab");
  const tab = canSeePlans && (wanted === "products" || wanted === "settings") ? wanted : "contracts";
  const tabs = [["contracts", t("العقود", "Contracts")], ["products", t("المنتجات", "Products")], ["settings", t("الخطط والإعدادات", "Plans and settings")]] as const;
  return (
    <>
      <PageHead
        title={t("التقسيط المباشر", "Installments")}
        sub={t("دفعات شهرية بالبطاقة عبر Stripe. متاح لكل المنتجات ما لم توقفه، وتتحمل ماستري مخاطر التحصيل.", "Monthly card payments through Stripe. Every product has them unless you switch them off. Mastery carries the collection risk.")}
      />
      {canSeePlans ? (
        <nav className="ma-pagetabs" aria-label={t("أقسام الصفحة", "Page sections")}>
          {tabs.map(([key, label]) => (
            <AppLink key={key} to={key === "contracts" ? "/sales/installments" : `/sales/installments?tab=${key}`} aria-current={tab === key ? "page" : undefined}>
              {label}
            </AppLink>
          ))}
        </nav>
      ) : null}
      {tab === "contracts" ? <Contracts /> : null}
      {tab === "products" ? <InstallmentProductsList /> : null}
      {tab === "settings" ? (
        <div className="grid gap-6">
          <DefaultPlansCard />
          <InstallmentPolicyCard />
        </div>
      ) : null}
    </>
  );
}

/** Contracts paid monthly by card: what was collected, what is due and who is late. */
function Contracts() {
  const t = useT();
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
          <span className="ma-num">{formatUsd(row.paid_minor, row)}</span>
          <span className="ma-cell-sub">{t(`${row.paid_count} من ${row.payments_count} دفعات`, `${row.paid_count} of ${row.payments_count} payments`)}</span>
        </>
      ),
    },
    { key: "remaining", header: t("المتبقي", "Remaining"), cell: (row) => <span className="ma-num">{formatUsd(row.remaining_minor, row)}</span> },
    {
      key: "next", header: t("الدفعة القادمة", "Next payment"),
      cell: (row) =>
        row.next_due_at && row.next_amount_minor ? (
          <>
            {formatDate(row.next_due_at)}
            <span className="ma-cell-sub ma-num">{formatUsd(row.next_amount_minor, row)}</span>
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
      <ErrorAlert error={csv.error} title={t("تعذّر تنزيل الملف", "Could not download the file")} />
      <ErrorAlert error={totals.error} />
      {totals.data ? <Totals data={totals.data} /> : null}
      <div className="ma-section-gap">
        <PagedList
          queryKeyBase={installmentsKeys.lists}
          scope={period}
          toolbar={
            <>
              <SalesPeriodFilter label={t("عقود اليوم", "Bought today")} value={period} onChange={setPeriod} />
              <Button sm icon="download" label={csv.isPending ? t("جارٍ التجهيز…", "Preparing…") : t("تنزيل CSV", "Download CSV")} disabled={csv.isPending} onClick={() => csv.mutate()} />
            </>
          }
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
    </>
  );
}
