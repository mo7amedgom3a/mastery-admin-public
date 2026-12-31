import { useQuery } from "@tanstack/react-query";

import { listOrders, ordersKeys, type AdminOrder } from "@/lib/api";
import { localTime, riyadhBounds, riyadhToday } from "@/lib/dates";
import { dateValue } from "@/lib/export/columns";
import { fetchAllPages } from "@/lib/export/fetch-all";
import { formatNumber } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { formatUsd, totalUsd, usdCurrency, usdMinor } from "@/lib/usd";
import { AppLink } from "@/components/ui/app-link";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Kpi } from "@/components/ui/kit";
import { BOUGHT } from "../sales-summary-rows";
import { Acquired, acquiredLabel, givenBy } from "./acquired";
import { OrderCoupon } from "./order-coupon";

const REFRESH_MS = 60_000;

/** What was sold today (the Riyadh day), for the sales team. Unpaid tries are left out. */
export function TodaySales() {
  const t = useT();
  const lang = useLang();
  const today = riyadhToday();
  const orders = useQuery({
    queryKey: [...ordersKeys.all, "today", today],
    queryFn: () => fetchAllPages((offset, limit) => listOrders({ ...riyadhBounds({ from: today, to: today }), offset, limit })),
    refetchInterval: REFRESH_MS,
  });
  const sold = (orders.data?.items ?? []).filter((order) => BOUGHT.has(order.status));
  const paid = sold.filter((order) => order.amount_minor > 0);
  const given = sold.filter((order) => order.acquired_via === "team").length;

  const columns: Column<AdminOrder>[] = [
    { key: "time", header: t("الوقت", "Time"), exportKind: "datetime", exportValue: (row) => dateValue(row.created_at), cell: (row) => <span className="ma-num">{localTime(row.created_at)}</span> },
    {
      key: "customer",
      header: t("العميل", "Customer"),
      exportValue: (row) => row.customer_email,
      cell: (row) =>
        row.customer_ref ? (
          <AppLink className="ma-link" to={`/sales/summary?customer=${encodeURIComponent(row.customer_ref)}`}>
            <bdi>{row.customer_email ?? "—"}</bdi>
          </AppLink>
        ) : (
          <bdi>{row.customer_email ?? "—"}</bdi>
        ),
    },
    { key: "products", header: t("المنتج", "Product"), exportValue: (row) => (row.product_titles ?? []).join(" · "), cell: (row) => <bdi>{(row.product_titles ?? []).join(" · ") || "—"}</bdi> },
    { key: "provider", header: t("كيف حصل عليه", "How they got it"), exportValue: (row) => acquiredLabel(row, lang), cell: (row) => <Acquired order={row} /> },
    { key: "coupon", header: t("الكوبون", "Coupon"), exportValue: (row) => row.coupon_code ?? row.coupon_name, cell: (row) => <OrderCoupon order={row} /> },
    { key: "amount", header: t("المبلغ", "Amount"), align: "end", exportKind: "money", exportValue: (row) => usdMinor(row.amount_minor, row), exportCurrency: usdCurrency, cell: (row) => <span className="ma-num">{formatUsd(row.amount_minor, row)}</span> },
  ];

  return (
    <section className="ma-section-gap" aria-label={t("مبيعات اليوم", "Today's sales")}>
      <div className="ma-cols ma-cols--3">
        <Kpi label={t("مبيعات اليوم", "Today's sales")} value={<bdi>{orders.data ? totalUsd(paid, (order) => order.amount_minor) : "—"}</bdi>} meta={t("بالدولار، قبل خصم أي استرداد", "In dollars, before any refund")} icon="card" field="var(--coral)" />
        <Kpi label={t("طلبات مدفوعة", "Paid orders")} value={orders.data ? formatNumber(paid.length) : "—"} icon="check" field="var(--teal)" />
        <Kpi label={t("تسجيلات مجانية", "Free enrolments")} value={orders.data ? formatNumber(sold.length - paid.length) : "—"} meta={given ? t(`منها ${formatNumber(given)} أضافها الفريق`, `${formatNumber(given)} of them added by staff`) : undefined} icon="star" field="var(--yellow)" />
      </div>
      <div className="ma-section-gap">
        <DataTable
          columns={columns}
          rows={sold}
          loading={orders.isLoading}
          error={orders.error}
          empty={t("لا مبيعات اليوم حتى الآن.", "No sales yet today.")}
          exportConfig={{ filename: `sales-${today}`, title: t("مبيعات اليوم", "Today's sales"), extraColumns: [{ key: "given_by", header: t("أضافه الموظف", "Added by"), value: (row) => givenBy(row) }] }}
        />
      </div>
    </section>
  );
}
