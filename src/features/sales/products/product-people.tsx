import type { ProductInterest, ProductSalesOrder } from "@/lib/api";
import { badgeLabel, dateValue } from "@/lib/export/columns";
import { formatDate, formatDateTime } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { orderHref, shortRef } from "@/lib/refs";
import { orderStatusBadge, paymentProviderLabel, paymentStatusBadge } from "@/lib/status";
import { formatUsd, usdCurrency, usdMinor } from "@/lib/usd";
import { AppLink } from "@/components/ui/app-link";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/kit";
import { refusalLabel } from "../abandoned/labels";
import { acquiredLabel } from "../components/acquired";
import { CohortLink } from "../live/cohort-link";
import { Money, useContactColumns, useFollowUpColumn, type Subject } from "../live/cohort-people";
import { kindLabel } from "../live/labels";
import { outcomeBadge } from "./labels";

/** Every order with the product in it, and what became of its payment. */
export function ProductOrders({ orders, of }: { orders: ProductSalesOrder[]; of: Subject }) {
  const t = useT();
  const lang = useLang();
  const contact = useContactColumns<ProductSalesOrder>();
  const followUp = useFollowUpColumn<ProductSalesOrder>();
  const kind = (row: ProductSalesOrder) => t(kindLabel(row.kind).ar, kindLabel(row.kind).en);
  const refusal = (row: ProductSalesOrder) => {
    const why = row.failure_code && !row.sold ? refusalLabel(row.failure_code, null) : null;
    return why ? t(why.ar, why.en) : null;
  };
  // Nothing was charged for what staff added or a coupon covered, so say that instead of a payment company.
  const provider = (row: ProductSalesOrder) => (row.sold && row.acquired_via !== "paid" ? acquiredLabel(row, lang) : row.payment_provider ? paymentProviderLabel(row.payment_provider, lang) : t("لم يصل إلى الدفع", "Didn't reach payment"));
  const columns: Column<ProductSalesOrder>[] = [
    {
      key: "order",
      header: t("الطلب", "Order"),
      sortable: true,
      sortValue: (row) => row.sold_at,
      exportValue: (row) => row.order_id,
      cell: (row) => (
        <span className="block whitespace-nowrap">
          <AppLink className="ma-link block" to={orderHref(row.order_ref)}><bdi>{shortRef(row.order_ref)}</bdi></AppLink>
          <span className="ma-cell-sub block">{formatDateTime(row.sold_at)}</span>
          {row.cohort_id && row.cohort_number != null ? <span className="ma-cell-sub block"><CohortLink id={row.cohort_id} number={row.cohort_number} /></span> : null}
        </span>
      ),
    },
    ...contact.columns,
    { key: "status", header: t("حالة الطلب", "Order status"), exportValue: (row) => badgeLabel(orderStatusBadge(row.status), lang), cell: (row) => <span className="block"><Badge def={orderStatusBadge(row.status)} />{row.kind === "purchase" || row.kind === "seat" ? null : <span className="ma-cell-sub block">{kind(row)}</span>}</span> },
    {
      key: "payment",
      header: t("الدفع", "Payment"),
      exportValue: provider,
      cell: (row) => (
        <span className="block min-w-28">
          <span className="block">{provider(row)}</span>
          {row.payment_status && !row.sold ? <span className="ma-cell-sub block">{badgeLabel(paymentStatusBadge(row.payment_status), lang)}</span> : null}
          {refusal(row) ? <span className="ma-cell-sub block">{refusal(row)}</span> : null}
        </span>
      ),
    },
    {
      key: "amount",
      header: t("المبلغ", "Amount"),
      align: "end",
      sortable: true,
      sortValue: (row) => usdMinor(row.amount_minor, row),
      exportKind: "money",
      exportCurrency: usdCurrency,
      cell: (row) => (
        <Money minor={row.amount_minor} row={row}>
          {row.refunded_minor ? <span className="ma-cell-sub block">{t("استُرد", "Refunded")} <bdi>{formatUsd(row.refunded_minor, row)}</bdi></span> : null}
          {row.coupon_code ? <span className="ma-cell-sub block"><bdi>{row.coupon_code}</bdi></span> : null}
        </Money>
      ),
    },
    followUp,
  ];
  return (
    <DataTable
      rows={orders}
      columns={columns}
      showColumnToggle={false}
      empty={t("لا طلبات في هذه الفترة.", "No orders in this period.")}
      exportConfig={{ filename: `${of.file}-orders`, title: t(`الطلبات والمدفوعات، ${of.title}`, `Orders and payments, ${of.title}`), extraColumns: [
        ...contact.extra,
        { key: "date", header: t("التاريخ", "Date"), kind: "datetime", value: (row) => dateValue(row.sold_at) },
        { key: "kind", header: t("النوع", "Kind"), value: kind },
        { key: "cohort", header: t("الدفعة", "Cohort"), value: (row) => row.cohort_number },
        { key: "payment_status", header: t("حالة الدفع", "Payment status"), value: (row) => badgeLabel(paymentStatusBadge(row.payment_status), lang) },
        { key: "refusal", header: t("سبب الرفض", "Refusal"), value: refusal },
        { key: "coupon", header: t("الكوبون", "Coupon"), value: (row) => row.coupon_code },
        { key: "refunded", header: t("المبلغ المسترد", "Refunded"), kind: "money", value: (row) => usdMinor(row.refunded_minor, row), currency: usdCurrency },
      ] }}
    />
  );
}

/** Who put it in the cart or the wishlist, when, and what they did about it. */
export function Interest({ rows, of }: { rows: ProductInterest[]; of: Subject }) {
  const t = useT();
  const lang = useLang();
  const contact = useContactColumns<ProductInterest>();
  const place = (at: string | null | undefined, still: boolean | undefined) => !at ? "—" : (
    <span className="block whitespace-nowrap">{formatDate(at)}<span className="ma-cell-sub block">{still ? t("ما زال فيها", "still there") : t("لم يعد فيها", "no longer there")}</span></span>
  );
  const columns: Column<ProductInterest>[] = [
    ...contact.columns,
    { key: "cart", header: t("السلة", "Cart"), sortable: true, sortValue: (row) => row.cart_at ?? "", exportKind: "date", exportValue: (row) => (row.cart_at ? dateValue(row.cart_at) : null), cell: (row) => place(row.cart_at, row.in_cart) },
    { key: "wishlist", header: t("المفضلة", "Wishlist"), sortable: true, sortValue: (row) => row.wishlist_at ?? "", exportKind: "date", exportValue: (row) => (row.wishlist_at ? dateValue(row.wishlist_at) : null), cell: (row) => place(row.wishlist_at, row.in_wishlist) },
    { key: "outcome", header: t("ماذا فعل بعدها", "What they did next"), sortable: true, sortValue: (row) => row.outcome, exportValue: (row) => badgeLabel(outcomeBadge(row), lang), cell: (row) => <span className="block"><Badge def={outcomeBadge(row)} />{row.cohort_number != null ? <span className="ma-cell-sub block">{t(`الدفعة ${row.cohort_number}`, `Cohort ${row.cohort_number}`)}</span> : null}</span> },
  ];
  return (
    <DataTable
      rows={rows}
      columns={columns}
      showColumnToggle={false}
      empty={t("لم يضعه أحد في السلة أو المفضلة في هذه الفترة.", "Nobody put it in a cart or wishlist in this period.")}
      exportConfig={{ filename: `${of.file}-cart-wishlist`, title: t(`السلة والمفضلة، ${of.title}`, `Cart and wishlist, ${of.title}`), extraColumns: contact.extra }}
    />
  );
}
