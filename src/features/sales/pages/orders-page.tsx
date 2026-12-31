import { listOrders, ordersKeys, type OrderFollowUpStatus, type AdminOrder } from "@/lib/api";
import { apiDate, riyadhBounds } from "@/lib/dates";
import { formatDateTime } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { badgeLabel } from "@/lib/export/columns";
import { customerHref, orderHref, shortRef } from "@/lib/refs";
import { PaymentProvider } from "@/components/payments/payment-provider";
import { SourceBadge } from "@/components/ui/source-badge";
import { initialsOf, orderKindBadge, orderStatusBadge, paymentProviderLabel, paymentStatusBadge } from "@/lib/status";
import { AppLink } from "@/components/ui/app-link";
import { type Column } from "@/components/ui/data-table";
import { Avatar, Badge, Button, PageHead } from "@/components/ui/kit";
import { PagedList, type ListFilter } from "@/components/ui/paged-list";

import { useCan } from "@/lib/permissions";
import { Acquired, acquiredLabel, givenBy } from "../components/acquired";
import { OrderCoupon } from "../components/order-coupon";
import { formatUsd, usdCurrency, usdMinor } from "@/lib/usd";
import { OrderCohorts } from "../live/cohort-link";
import { OrderFollowUp } from "../components/order-follow-up";
import { SalesPeriodFilter, useSalesPeriod } from "../components/sales-period";
import { FOLLOW_UP_STAGES } from "../follow-up-stages";

const STATUSES: { value: string; ar: string; en: string }[] = [
  { value: "pending_payment", ar: "بانتظار الدفع", en: "Pending payment" },
  { value: "paid", ar: "مدفوع", en: "Paid" },
  { value: "payment_failed", ar: "فشل الدفع", en: "Payment failed" },
  { value: "cancelled", ar: "ملغى", en: "Cancelled" },
  { value: "partially_refunded", ar: "مُسترد جزئيًا", en: "Partially refunded" },
  { value: "refunded", ar: "مُسترد", en: "Refunded" },
  { value: "expired", ar: "منتهي", en: "Expired" },
];

const PROVIDERS = ["stripe", "tamara", "free"];

const PLAN_TYPES: { value: string; ar: string; en: string }[] = [
  { value: "standard", ar: "قياسية", en: "Standard" },
  { value: "full_library", ar: "المكتبة الكاملة", en: "Full library" },
  { value: "choose_x", ar: "اختر عددًا من الدورات", en: "Choose X" },
];

const AUDIENCES: { value: string; ar: string; en: string }[] = [
  { value: "company", ar: "اشتراكات الشركات", en: "Company subscriptions" },
  { value: "individual", ar: "اشتراكات الأفراد", en: "Individual subscriptions" },
];

const PAYMENT_STATUSES: { value: string; ar: string; en: string }[] = [
  { value: "pending", ar: "بانتظار", en: "Pending" },
  { value: "succeeded", ar: "ناجح", en: "Succeeded" },
  { value: "failed", ar: "فاشل", en: "Failed" },
  { value: "refunded", ar: "مُسترد", en: "Refunded" },
  { value: "incomplete", ar: "غير مكتمل (قديم)", en: "Incomplete (legacy)" },
];

export default function OrdersPage() {
  const t = useT();
  const canRemind = useCan("emailCampaigns.write");
  const lang = useLang();
  const [period, setPeriod] = useSalesPeriod();

  const followUpColumns = FOLLOW_UP_STAGES.map((stage) => ({ value: stage.value, label: t(stage.ar, stage.en) }));
  const columns: Column<AdminOrder>[] = [
    { key: "follow_up_status", header: t("حالة المتابعة", "Follow-up status"),
      exportValue: (row) => followUpColumns.find((stage) => stage.value === row.follow_up_status)?.label ?? row.follow_up_status,
      cell: (row) => <OrderFollowUp orderRef={row.ref} value={row.follow_up_status} /> },
    {
      key: "order",
      header: t("الطلب", "Order"),
      sortable: true,
      sortValue: (row) => row.created_at,
      exportValue: (row) => shortRef(row.ref),
      cell: (row) => (
        <>
        <AppLink className="ma-link ma-link--plain" to={orderHref(row.ref)}>
          <span className="ma-cell-main"><bdi>{shortRef(row.ref)}</bdi></span>
          <span className="ma-cell-sub">{formatDateTime(row.created_at)}</span>
        </AppLink>
        <OrderCohorts order={row} />
        </>
      ),
    },
    {
      key: "customer",
      header: t("العميل", "Customer"),
      sortable: true,
      sortValue: (row) => row.customer_email ?? "",
      cell: (row) => (
        row.customer_ref ? (
          <AppLink className="ma-cell-flex ma-link ma-link--plain" to={customerHref(row.customer_ref)}>
            <Avatar initials={initialsOf(row.customer_email ?? "?")} color="var(--sky)" />
            <span className="ma-cell-main"><bdi>{row.customer_email ?? "—"}</bdi></span>
          </AppLink>
        ) : (
          "—"
        )
      ),
    },
    { key: "source", header: t("النظام", "System"), exportValue: (row) => row.source, cell: (row) => <SourceBadge source={row.source} /> },
    {
      key: "status",
      header: t("الحالة", "Status"),
      sortable: true,
      exportValue: (row) => badgeLabel(orderStatusBadge(row.status), lang),
      cell: (row) => (
        <>
          <Badge def={orderStatusBadge(row.status)} />
          {orderKindBadge(row.checkout_kind) ? <span className="ma-cell-sub"><Badge def={orderKindBadge(row.checkout_kind)} /></span> : null}
        </>
      ),
    },
    {
      key: "payment",
      header: t("الدفع", "Payment"),
      exportValue: (row) => [badgeLabel(paymentStatusBadge(row.payment_status), lang), row.payment_provider ? paymentProviderLabel(row.payment_provider, lang) : null].filter(Boolean).join(" · "),
      cell: (row) => (
        <>
          <Badge def={paymentStatusBadge(row.payment_status)} />
          {row.acquired_via && row.acquired_via !== "paid" ? <Acquired order={row} /> : row.payment_provider ? <span className="ma-cell-sub"><PaymentProvider provider={row.payment_provider} /></span> : null}
        </>
      ),
    },
    {
      key: "coupon",
      header: t("الكوبون", "Coupon"),
      exportHeader: t("كود الكوبون", "Coupon code"),
      exportValue: (row) => row.coupon_code ?? row.coupon_name,
      cell: (row) => <OrderCoupon order={row} />,
    },
    {
      key: "total",
      header: t("الإجمالي", "Total"),
      align: "end",
      sortable: true,
      sortValue: (row) => usdMinor(row.amount_minor, row),
      exportKind: "money",
      exportValue: (row) => usdMinor(row.amount_minor, row),
      exportCurrency: usdCurrency,
      cell: (row) => <span className="ma-num">{formatUsd(row.amount_minor, row)}</span>,
    },
  ];

  const filters: ListFilter[] = [
    { key: "follow_up_status", label: t("كل حالات المتابعة", "All follow-up stages"), options: followUpColumns },
    {
      key: "source",
      label: t("كل الأنظمة", "All systems"),
      options: [
        { value: "b2c", label: t("المتجر (B2C)", "B2C") },
        { value: "legacy", label: t("النظام القديم", "Legacy") },
      ],
    },
    { key: "status", label: t("كل الحالات", "All statuses"), options: STATUSES.map((item) => ({ value: item.value, label: t(item.ar, item.en) })) },
    { key: "payment_status", label: t("كل حالات الدفع", "All payments"), options: PAYMENT_STATUSES.map((item) => ({ value: item.value, label: t(item.ar, item.en) })) },
    { key: "provider", label: t("كل البوابات", "All gateways"), options: PROVIDERS.map((value) => ({ value, label: paymentProviderLabel(value, lang) })) },
    {
      key: "audience_type",
      label: t("كل أنواع المشتركين", "All subscribers"),
      options: AUDIENCES.map((item) => ({ value: item.value, label: t(item.ar, item.en) })),
    },
    {
      key: "plan_type",
      label: t("كل أنواع الباقات", "All plan types"),
      options: PLAN_TYPES.map((item) => ({ value: item.value, label: t(item.ar, item.en) })),
    },
  ];

  return (
    <>
      <PageHead
        title={t("الطلبات", "Orders")}
        sub={t("طلبات المتجر الجديد والنظام القديم مع الفلاتر والبحث وفترة التاريخ.", "Orders of B2C and the legacy platform, with filters and date range.")}
        actions={
          canRemind ? <Button icon="mail" href="/emails/campaigns?new=1&status=pending_payment,payment_failed,cancelled" label={t("ذكّر من لم يدفع", "Remind who hasn't paid")} /> : null
        }
      />

      <PagedList
        queryKeyBase={ordersKeys.all}
        scope={period}
        fetchPage={({ query, offset, limit, filters: selected }) =>
          listOrders({
            source: (selected.source || "all") as "all" | "b2c" | "legacy",
            status: selected.status || undefined,
            payment_status: selected.payment_status || undefined,
            follow_up_status: (selected.follow_up_status || undefined) as OrderFollowUpStatus | undefined,
            provider: selected.provider || undefined,
            plan_type: (selected.plan_type || undefined) as "standard" | "full_library" | "choose_x" | undefined,
            audience_type: (selected.audience_type || undefined) as "individual" | "company" | undefined,
            ...riyadhBounds(period),
            query,
            limit,
            offset,
          })
        }
        toolbar={<SalesPeriodFilter label={t("طلبات اليوم", "Today's orders")} value={period} onChange={setPeriod} />}
        columns={columns}
        searchPlaceholder={t("ابحث ببريد العميل…", "Search customer email…")}
        filters={filters}
        empty={t("لا طلبات.", "No orders.")}
        exportConfig={{
          filename: "orders",
          title: t("الطلبات", "Orders"),
          pdf: true,
          fetchSize: 200,
          extraColumns: [
            { key: "created", header: t("تاريخ الإنشاء", "Created"), kind: "datetime", value: (row) => (row.created_at ? apiDate(row.created_at) : null) },
            { key: "kind", header: t("نوع الطلب", "Order kind"), value: (row) => badgeLabel(orderKindBadge(row.checkout_kind), lang) },
            { key: "products", header: t("المنتجات", "Products"), value: (row) => (row.product_titles ?? []).join(" · ") },
            { key: "coupon_name", header: t("اسم الكوبون", "Coupon name"), value: (row) => row.coupon_name },
            { key: "discount", header: t("خصم الكوبون", "Coupon discount"), kind: "money", value: (row) => (row.discount_minor == null ? null : usdMinor(row.discount_minor, row)), currency: usdCurrency },
            { key: "acquired", header: t("كيف حصل عليه", "How they got it"), value: (row) => acquiredLabel(row, lang) },
            { key: "given_by", header: t("أضافه الموظف", "Added by"), value: (row) => givenBy(row) },
          ],
          describe: () => (period ? [`${t("الفترة", "Period")}: ${period.from} → ${period.to}`] : []),
        }}
      />

    </>
  );
}
