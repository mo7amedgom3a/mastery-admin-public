import { useQuery } from "@tanstack/react-query";

import { listOrders, ordersKeys, type AdminOrder } from "@/lib/api";
import { riyadhBounds, riyadhTime, riyadhToday } from "@/lib/dates";
import { dateValue } from "@/lib/export/columns";
import { fetchAllPages } from "@/lib/export/fetch-all";
import { formatMinor, formatNumber } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { paymentProviderLabel } from "@/lib/status";
import { PaymentProvider } from "@/components/payments/payment-provider";
import { AppLink } from "@/components/ui/app-link";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Kpi } from "@/components/ui/kit";
import { BOUGHT } from "../sales-summary-rows";
import { OrderCoupon } from "./order-coupon";

const REFRESH_MS = 60_000;

/** `SAR 1,200 + USD 90`: what today's orders come to in each currency, as they were paid. */
function totals(orders: AdminOrder[]): string {
  const sums = new Map<string, number>();
  for (const order of orders) sums.set(order.currency_code, (sums.get(order.currency_code) ?? 0) + order.amount_minor);
  const paid = [...sums].filter(([, minor]) => minor > 0);
  return paid.length ? paid.map(([currency, minor]) => formatMinor(minor, currency)).join(" + ") : "—";
}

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

  const columns: Column<AdminOrder>[] = [
    { key: "time", header: t("الوقت", "Time"), exportKind: "datetime", exportValue: (row) => dateValue(row.created_at), cell: (row) => <span className="ma-num">{riyadhTime(row.created_at)}</span> },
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
    { key: "provider", header: t("طريقة الدفع", "Payment method"), exportValue: (row) => paymentProviderLabel(row.payment_provider, lang), cell: (row) => <PaymentProvider provider={row.payment_provider} /> },
    { key: "coupon", header: t("الكوبون", "Coupon"), exportValue: (row) => row.coupon_code ?? row.coupon_name, cell: (row) => <OrderCoupon order={row} /> },
    { key: "amount", header: t("المبلغ", "Amount"), align: "end", exportKind: "money", exportValue: (row) => row.amount_minor / 100, exportCurrency: (row) => row.currency_code, cell: (row) => <span className="ma-num">{formatMinor(row.amount_minor, row.currency_code)}</span> },
  ];

  return (
    <section className="ma-section-gap" aria-label={t("مبيعات اليوم", "Today's sales")}>
      <div className="ma-cols ma-cols--3">
        <Kpi label={t("مبيعات اليوم", "Today's sales")} value={<bdi>{orders.data ? totals(paid) : "—"}</bdi>} meta={t("قبل خصم أي استرداد", "Before any refund")} icon="card" field="var(--coral)" />
        <Kpi label={t("طلبات مدفوعة", "Paid orders")} value={orders.data ? formatNumber(paid.length) : "—"} icon="check" field="var(--teal)" />
        <Kpi label={t("تسجيلات مجانية", "Free enrolments")} value={orders.data ? formatNumber(sold.length - paid.length) : "—"} icon="star" field="var(--yellow)" />
      </div>
      <div className="ma-section-gap">
        <DataTable
          columns={columns}
          rows={sold}
          loading={orders.isLoading}
          error={orders.error}
          empty={t("لا مبيعات اليوم حتى الآن.", "No sales yet today.")}
          exportConfig={{ filename: `sales-${today}`, title: t("مبيعات اليوم", "Today's sales") }}
        />
      </div>
    </section>
  );
}
