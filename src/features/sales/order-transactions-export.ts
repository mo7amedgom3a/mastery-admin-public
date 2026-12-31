import { listOrderTransactions, type AdminOrder, type AdminOrderTransactions } from "@/lib/api";
import { badgeLabel, dateValue } from "@/lib/export/columns";
import { excelSheet, exportSheetsToExcel, type ExcelSheet } from "@/lib/export/excel";
import { fetchAllPages } from "@/lib/export/fetch-all";
import { saveReportCopy, stampedName } from "@/lib/export/save-copy";
import type { ExportColumn, ExportKind } from "@/lib/export/types";
import { localeOf, translate, type Lang } from "@/lib/i18n";
import { shortRef } from "@/lib/refs";
import { orderStatusBadge, paymentProviderLabel, paymentStatusBadge } from "@/lib/status";
import { chargedIn, usdCurrency, usdMinor, type Priced } from "@/lib/usd";
import { acquiredLabel, givenBy, givenReason } from "./components/acquired";

/** In dollars, from minor units; a missing amount stays an empty cell, not a zero. */
const major = (minor: number | null | undefined, row: Priced) => (minor == null ? null : usdMinor(minor, row));
/** A line, attempt or refund is worth what its order was priced at. */
const at = (row: { currency_code: string }, order: AdminOrder): Priced => ({ currency_code: row.currency_code, usd_rate: order.usd_rate });

const idOf = ({ order }: AdminOrderTransactions) => String(order.legacy_order_id ?? order.order_id ?? order.ref);

type PaymentRow = {
  id: string; at: string | null; provider: string; status: string; amount: number; priced: Priced;
  reference?: string | null; session?: string | null; code?: string | null; message?: string | null;
};

/**
 * The workbook of a customer's orders: one sheet each for the orders, what they bought, every payment attempt and
 * every refund. The full order id is on all of them, so rows can be matched across sheets.
 */
export function orderTransactionSheets(rows: AdminOrderTransactions[], lang: Lang): ExcelSheet[] {
  const t = (ar: string, en: string) => translate(lang, ar, en);
  const column = <T,>(key: string, header: string, value: ExportColumn<T>["value"], kind?: ExportKind): ExportColumn<T> => ({ key, header, value, kind });
  const orderId = t("رقم الطلب", "Order ID");
  const currency = t("العملة", "Currency");

  const lines = rows.flatMap((row) => (row.lines ?? []).map((line) => ({ id: idOf(row), line, priced: at(line, row.order) })));
  // An order that never had an attempt (legacy or free) still gets a row, from the payment itself.
  const payments = rows.flatMap((row): PaymentRow[] => {
    const { payment } = row;
    if (!payment) return [];
    const attempts = (payment.attempts ?? []).map((attempt) => ({
      id: idOf(row), at: attempt.created_at, provider: attempt.provider, status: attempt.status, amount: attempt.amount_minor, priced: at(attempt, row.order),
      reference: attempt.provider_payment_id, session: attempt.provider_session_id, code: attempt.failure_code, message: attempt.failure_message,
    }));
    return attempts.length ? attempts : [{
      id: idOf(row), at: payment.created_at, provider: payment.provider, status: payment.status, amount: payment.amount_minor, priced: at(payment, row.order),
      reference: payment.provider_reference,
    }];
  });
  const refunds = rows.flatMap((row) => (row.payment?.refunds ?? []).map((refund) => ({ id: idOf(row), refund, priced: at(refund, row.order) })));

  const sheets = [
    excelSheet<AdminOrderTransactions>({
      name: t("الطلبات", "Orders"),
      title: t("الطلبات", "Orders"),
      rows,
      columns: [
        column("id", orderId, idOf),
        column("created", t("تاريخ الإنشاء", "Created"), ({ order }) => dateValue(order.created_at), "datetime"),
        column("placed", t("تاريخ الدفع", "Paid on"), ({ order }) => dateValue(order.placed_at), "datetime"),
        column("email", t("بريد العميل", "Customer email"), ({ order }) => order.customer_email),
        column("products", t("المنتجات", "Products"), ({ order }) => (order.product_titles ?? []).join(" · ")),
        column("status", t("حالة الطلب", "Order status"), ({ order }) => badgeLabel(orderStatusBadge(order.status), lang)),
        column("used", t("استخدم كوبونًا؟", "Coupon used?"), ({ order }) => (order.coupon_code || order.coupon_name ? t("نعم", "Yes") : t("لا", "No"))),
        column("code", t("كود الكوبون", "Coupon code"), ({ order }) => order.coupon_code),
        column("coupon", t("اسم الكوبون", "Coupon name"), ({ order }) => order.coupon_name),
        column("subtotal", t("قبل الخصم", "Before discount"), ({ order }) => major(order.subtotal_minor, order), "money"),
        column("discount", t("خصم الكوبون", "Coupon discount"), ({ order }) => major(order.discount_minor, order), "money"),
        column("voucher", t("مدفوع بقسيمة", "Paid by voucher"), ({ order }) => major(order.voucher_minor, order), "money"),
        column("tax", t("الضريبة", "Tax"), ({ order }) => major(order.tax_minor, order), "money"),
        column("total", t("الإجمالي", "Total"), ({ order }) => major(order.amount_minor, order), "money"),
        column("refunded", t("المُسترد", "Refunded"), ({ order, payment }) => major(payment?.refunded_minor, order), "money"),
        column("currency", currency, ({ order }) => usdCurrency(order)),
        column("payment", t("حالة الدفع", "Payment status"), ({ order }) => badgeLabel(paymentStatusBadge(order.payment_status), lang)),
        column("method", t("طريقة الدفع", "Payment method"), ({ order }) => paymentProviderLabel(order.payment_provider, lang)),
        column("acquired", t("كيف حصل عليه", "How they got it"), ({ order }) => acquiredLabel(order, lang)),
        column("given_by", t("أضافه الموظف", "Added by"), ({ order }) => givenBy(order)),
        column("given_reason", t("سبب الإضافة", "Reason added"), ({ order }) => givenReason(order)),
        column("invoices", t("أرقام الفواتير", "Invoice numbers"), ({ invoices }) => (invoices ?? []).map((invoice) => invoice.invoice_number ?? invoice.provider_invoice_id).filter(Boolean).join(", ")),
        column("source", t("النظام", "System"), ({ order }) => (order.source === "legacy" ? t("النظام القديم", "Legacy") : t("المتجر", "Store"))),
      ],
    }),
    excelSheet<(typeof lines)[number]>({
      name: t("المنتجات", "Products"),
      title: t("المنتجات في كل طلب", "Products in each order"),
      rows: lines,
      columns: [
        column("id", orderId, (row) => row.id),
        column("title", t("المنتج", "Product"), ({ line }) => line.title ?? line.slug),
        column("type", t("النوع", "Type"), ({ line }) => line.product_type),
        column("quantity", t("الكمية", "Quantity"), ({ line }) => line.quantity, "number"),
        column("unit", t("سعر الوحدة", "Unit price"), ({ line, priced }) => major(line.unit_amount_minor, priced), "money"),
        column("total", t("قبل الخصم", "Before discount"), ({ line, priced }) => major(line.total_amount_minor, priced), "money"),
        column("discount", t("الخصم والقسائم", "Coupon and voucher"), ({ line, priced }) => major(line.discount_minor, priced), "money"),
        column("net", t("الصافي", "Net"), ({ line, priced }) => major(line.total_amount_minor - (line.discount_minor ?? 0), priced), "money"),
        column("currency", currency, ({ priced }) => usdCurrency(priced)),
      ],
    }),
    excelSheet<PaymentRow>({
      name: t("المدفوعات", "Payments"),
      title: t("محاولات الدفع", "Payment attempts"),
      rows: payments,
      columns: [
        column("id", orderId, (row) => row.id),
        column("at", t("التاريخ", "Date"), (row) => dateValue(row.at), "datetime"),
        column("method", t("طريقة الدفع", "Payment method"), (row) => paymentProviderLabel(row.provider, lang)),
        column("status", t("الحالة", "Status"), (row) => badgeLabel(paymentStatusBadge(row.status), lang)),
        column("amount", t("المبلغ", "Amount"), (row) => major(row.amount, row.priced), "money"),
        column("currency", currency, (row) => usdCurrency(row.priced)),
        column("charged", t("المبلغ كما دُفع", "As charged"), (row) => chargedIn(row.amount, row.priced)),
        column("reference", t("مرجع العملية لدى البوابة", "Gateway payment ID"), (row) => row.reference),
        column("session", t("جلسة الدفع", "Gateway session ID"), (row) => row.session),
        column("code", t("رمز الفشل", "Failure code"), (row) => row.code),
        column("message", t("سبب الفشل", "Failure reason"), (row) => row.message),
      ],
    }),
  ];
  if (refunds.length) {
    sheets.push(excelSheet<(typeof refunds)[number]>({
      name: t("الاستردادات", "Refunds"),
      title: t("الاستردادات", "Refunds"),
      rows: refunds,
      columns: [
        column("id", orderId, (row) => row.id),
        column("at", t("التاريخ", "Date"), ({ refund }) => dateValue(refund.created_at), "datetime"),
        column("amount", t("المبلغ", "Amount"), ({ refund, priced }) => major(refund.amount_minor, priced), "money"),
        column("currency", currency, ({ priced }) => usdCurrency(priced)),
        column("charged", t("المبلغ كما استُرد", "As refunded"), ({ refund, priced }) => chargedIn(refund.amount_minor, priced)),
        column("status", t("الحالة", "Status"), ({ refund }) => badgeLabel(paymentStatusBadge(refund.status), lang)),
        column("reason", t("السبب", "Reason"), ({ refund }) => refund.reason),
        column("reference", t("مرجع الاسترداد لدى البوابة", "Gateway refund ID"), ({ refund }) => refund.provider_refund_id),
      ],
    }));
  }
  return sheets;
}

/** Downloads every order of a customer with its details, and keeps a copy in the reports library. */
export async function exportCustomerOrders({ customerRef, name, lang }: { customerRef: string; name: string; lang: Lang }): Promise<{ orders: number; saved: boolean }> {
  const t = (ar: string, en: string) => translate(lang, ar, en);
  const { items } = await fetchAllPages((offset, limit) => listOrderTransactions({ customer_ref: customerRef, offset, limit }));
  const filename = stampedName(`customer-orders-${shortRef(customerRef).replace("#", "")}`, "xlsx");
  const blob = await exportSheetsToExcel(orderTransactionSheets(items, lang), {
    filename,
    rtl: lang === "ar",
    generatedAtLabel: `${t("تاريخ التصدير", "Generated")}: ${new Intl.DateTimeFormat(localeOf(lang), { dateStyle: "medium", timeStyle: "short" }).format(new Date())}`,
    meta: { filters: [`${t("العميل", "Customer")}: ${name}`] },
  });
  const saved = await saveReportCopy({ blob, filename, title: `${t("طلبات العميل", "Customer orders")}: ${name}`, source: "table_export", meta: { rows: items.length } });
  return { orders: items.length, saved };
}
