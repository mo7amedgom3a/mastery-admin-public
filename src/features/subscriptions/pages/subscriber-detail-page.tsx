import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router-dom";

import { subscriptionQueries, type SubscriberDetail } from "@/lib/api";
import { formatAmount, formatDate, formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { subscriberStatusBadge } from "@/lib/status";
import { AppLink } from "@/components/ui/app-link";
import { Alert, Badge, Button, Card, Dl, Loading, PageHead } from "@/components/ui/kit";
import { DataTable, type Column } from "@/components/ui/data-table";
import { PageState } from "@/components/ui/primitives";

import { paidCurrency, paidPrice } from "../components/subscriber-columns";
import { SubscriberActionModal, SubscriberExtendModal, type SubscriberAction } from "../components/subscriber-lifecycle-dialogs";
import { INTERVAL_LABELS, PLAN_TYPE_LABELS, labelOf, toNumber } from "../lib";

type Selection = NonNullable<SubscriberDetail["selections"]>[number];
type Seat = NonNullable<SubscriberDetail["seats"]>[number];

/** One customer subscription: terms they bought (snapshot), Choose-X selections, seats, and the admin lifecycle actions. */
export default function SubscriberDetailPage() {
  const t = useT();
  const { id = "" } = useParams<{ id: string }>();
  const detail = useQuery(subscriptionQueries.subscriber(id));
  const s = detail.data;
  const [action, setAction] = useState<SubscriberAction | "extend" | null>(null);

  const selectionColumns: Column<Selection>[] = [
    { key: "course", header: t("الدورة", "Course"), cell: (r) => r.product_title ?? r.product_slug ?? r.product_id },
    { key: "status", header: t("الحالة", "Status"), cell: (r) => r.status },
    { key: "started", header: t("بدأ التعلم", "Learning started"), cell: (r) => (r.learning_started ? t("نعم", "Yes") : t("لا", "No")) },
    { key: "period", header: t("الفترة", "Period"), cell: (r) => `${formatDate(r.period_start)} → ${formatDate(r.period_end)}` },
  ];
  const seatColumns: Column<Seat>[] = [
    { key: "email", header: t("البريد", "Email"), cell: (r) => <bdi>{r.assigned_email}</bdi> },
    { key: "status", header: t("الحالة", "Status"), cell: (r) => r.status },
    { key: "assigned", header: t("أُسند", "Assigned"), cell: (r) => formatDateTime(r.assigned_at) },
  ];

  const snapshot = (s?.plan_snapshot ?? {}) as Record<string, unknown>;
  const discount = snapshot.discount as { label?: string | null; discount_type?: string; value?: string } | null | undefined;
  // A gift from another customer: paid once, ends on its date, and can't be resumed.
  const giftedOnce = snapshot.fixed_term === true;
  // Paid once for one or more years: nothing renews, so there is nothing to cancel at period end or resume.
  const prepaidUntil = s?.prepaid_until ?? null;
  const live = s && (s.status === "active" || s.status === "past_due");

  return (
    <>
      <PageHead
        back={{ href: "/subscriptions/subscribers", label: t("المشتركون", "Subscribers") }}
        title={s ? s.customer_name || s.customer_email || t("مشترك", "Subscriber") : t("مشترك", "Subscriber")}
        status={s ? <Badge def={subscriberStatusBadge(s.status)} /> : null}
        sub={s?.customer_email ? <bdi>{s.customer_email}</bdi> : undefined}
        actions={live && can("subscribersManage.manage") ? (
          <>
            {giftedOnce || prepaidUntil ? null : s.cancel_at_period_end ? (
              <Button sm kind="primary" label={t("استئناف", "Resume")} onClick={() => setAction("resume")} />
            ) : (
              <Button sm kind="soft" label={t("إلغاء بنهاية الفترة", "Cancel at period end")} onClick={() => setAction("cancel_period_end")} />
            )}
            <Button sm kind="soft" label={t("تمديد", "Extend")} onClick={() => setAction("extend")} />
            <Button sm kind="danger" label={t("إلغاء فوري", "Cancel now")} onClick={() => setAction("cancel_now")} />
            <Button sm kind="danger" label={t("سحب", "Revoke")} onClick={() => setAction("revoke")} />
          </>
        ) : null}
      />
      {s?.status === "past_due" ? (
        <Alert kind="warning" title={t("تعذّر تجديد الدفع", "Renewal payment failed")}>
          {t("وصول العميل لموارد الباقة موقوف حتى تنجح الدفعة في Stripe، ويعود تلقائياً بعدها.",
            "The customer's access to plan resources is suspended until Stripe collects the payment, then comes back automatically.")}
        </Alert>
      ) : null}
      {live && prepaidUntil ? (
        <Alert kind="info" title={t("مدفوع مقدماً", "Paid in advance")}>
          {t(`مدفوع حتى ${formatDate(prepaidUntil)} ولا يتجدد تلقائياً. نذكّر العميل قبل انتهائه ليدفع مدة جديدة.`,
            `Paid until ${formatDate(prepaidUntil)} and doesn't renew by itself. The customer is reminded before it ends to pay for more time.`)}
        </Alert>
      ) : null}
      {live && !prepaidUntil && s.cancel_at_period_end ? (
        <Alert kind="info" title={giftedOnce ? t("اشتراك هدية", "Gifted subscription") : t("إلغاء مجدول", "Cancellation scheduled")}>
          {giftedOnce
            ? t(`دفع ثمنه عميل آخر مرة واحدة. ينتهي في ${formatDate(s.current_period_end)} ولا يتجدد.`, `Paid once by another customer. It ends on ${formatDate(s.current_period_end)} and never renews.`)
            : t(`ينتهي الاشتراك في ${formatDate(s.current_period_end)} ما لم يُستأنف.`, `The subscription ends on ${formatDate(s.current_period_end)} unless it is resumed.`)}
        </Alert>
      ) : null}
      <PageState error={detail.error}>
        {detail.isLoading ? <Loading /> : null}
        {s ? (
          <>
            <div className="ma-cols ma-cols--2">
              <Card title={t("الاشتراك", "Subscription")}>
                <Dl rows={[
                  [t("الباقة", "Plan"), <AppLink key="p" className="ma-link" to={`/subscriptions/plans/${s.plan_id}`}>{s.plan_title ?? s.plan_slug}</AppLink>],
                  [t("العميل", "Customer"), <AppLink key="c" className="ma-link" to={`/customers/${s.customer_id}`}><bdi>{s.customer_email ?? s.customer_id}</bdi></AppLink>],
                  ...(s.company_name ? ([[t("الشركة", "Company"), s.company_name]] as [string, string][]) : []),
                  [t("الفترة الحالية", "Current period"), `${formatDate(s.current_period_start)} → ${formatDate(s.current_period_end)}`],
                  ...(prepaidUntil ? ([[t("مدفوع حتى", "Paid until"), formatDate(prepaidUntil)]] as [string, string][]) : []),
                  [t("التجديد التلقائي", "Auto-renew"), s.auto_renew && !s.cancel_at_period_end ? t("نعم", "Yes") : t("لا", "No")],
                  ...(s.canceled_at ? ([[t("أُلغي في", "Canceled at"), formatDateTime(s.canceled_at)]] as [string, string][]) : []),
                  [t("اشترك في", "Subscribed"), formatDateTime(s.created_at)],
                  [t("Stripe", "Stripe"), <bdi key="st">{s.stripe_subscription_id ?? "—"}</bdi>],
                ]} />
              </Card>
              <Card title={t("الشروط التي اشترك بها", "Terms they subscribed on")}>
                <Dl rows={[
                  [t("الإصدار", "Version"), `v${s.plan_version}`],
                  [t("النوع", "Type"), t(labelOf(PLAN_TYPE_LABELS, s.plan_type).ar, labelOf(PLAN_TYPE_LABELS, s.plan_type).en)],
                  [t("الفوترة", "Billing"), t(labelOf(INTERVAL_LABELS, s.billing_interval).ar, labelOf(INTERVAL_LABELS, s.billing_interval).en)],
                  [t("السعر الذي يدفعه", "Price they pay"), <strong key="pp">{formatAmount(paidPrice(s), paidCurrency(s))}</strong>],
                  ...(s.billing && toNumber(s.billing.discount) > 0 ? ([[t("خصم الكوبون", "Coupon discount"), <span key="cd"><bdi>{s.billing.coupon_code}</bdi> −{formatAmount(toNumber(s.billing.discount), paidCurrency(s))}</span>]] as [string, React.ReactNode][]) : []),
                  ...(s.billing ? ([[t("المحصّل", "Collected"), formatAmount(toNumber(s.billing.collected), paidCurrency(s))]] as [string, string][]) : []),
                  ...(s.billing?.installments_total ? ([[t("الأقساط", "Installments"), t(`${s.billing.installments_paid} من ${s.billing.installments_total} · متبقٍ ${formatAmount(toNumber(s.billing.outstanding), paidCurrency(s))}`, `${s.billing.installments_paid} of ${s.billing.installments_total} · ${formatAmount(toNumber(s.billing.outstanding), paidCurrency(s))} to come`)]] as [string, string][]) : []),
                  [t("السعر الأساسي وقتها", "List price then"), formatAmount(toNumber(snapshot.price as string | undefined), s.currency_code ?? "USD")],
                  ...(discount ? ([[t("الخصم", "Discount"), `${discount.label ?? ""} ${discount.discount_type === "percent" ? `${toNumber(discount.value)}%` : formatAmount(toNumber(discount.value), s.currency_code ?? "USD")}`.trim()]] as [string, string][]) : []),
                  ...(snapshot.selection_allowance != null ? ([[t("عدد الدورات المسموح", "Courses allowed"), String(snapshot.selection_allowance)]] as [string, string][]) : []),
                  [t("المقاعد", "Seats"), String(s.seat_limit)],
                ]} />
              </Card>
            </div>
            {s.selections?.length ? (
              <Card flush title={t("الدورات المختارة", "Selected courses")}>
                <DataTable columns={selectionColumns} rows={s.selections} />
              </Card>
            ) : null}
            {s.seats?.length ? (
              <Card flush title={t("المقاعد", "Seats")}>
                <DataTable columns={seatColumns} rows={s.seats} />
              </Card>
            ) : null}
          </>
        ) : null}
      </PageState>
      {s && action === "extend" ? <SubscriberExtendModal subscription={s} onClose={() => setAction(null)} /> : null}
      {s && action && action !== "extend" ? <SubscriberActionModal subscription={s} action={action} onClose={() => setAction(null)} /> : null}
    </>
  );
}
