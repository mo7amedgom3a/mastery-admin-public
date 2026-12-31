import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  customersKeys,
  customersQueries,
  setCustomerStatus,
  updateCustomer,
  type AdminCustomerUpdateRequest,
  type AdminEntitlementRef,
  type AdminCustomer360,
  type AdminCustomerDetail,
  type AdminOrderRef,
} from "@/lib/api";
import { riyadhRange } from "@/lib/dates";
import { formatDateTime, formatMinor, formatNumber } from "@/lib/format";
import { formatUsd } from "@/lib/usd";
import { useLang, useT } from "@/lib/i18n";
import { customerStatusBadge, entitlementStatusBadge, orderStatusBadge, paymentProviderLabel, paymentStatusBadge } from "@/lib/status";
import { PaymentProvider } from "@/components/payments/payment-provider";
import { AppLink } from "@/components/ui/app-link";
import { Badge, Button, Card, Dl, Empty, ErrorAlert, Field, FormActions, Kpi, Loading, PageHead } from "@/components/ui/kit";
import { DataTable, type Column } from "@/components/ui/data-table";
import { PageState } from "@/components/ui/primitives";
import { SearchBox } from "@/components/ui/paged-list";
import { SelectField } from "@/components/ui/select";
import { SourceBadge } from "@/components/ui/source-badge";
import { toast } from "@/components/ui/toast";
import { OrderCoupon } from "@/features/sales/components/order-coupon";
import { useCan } from "@/lib/permissions";
import { CustomerRiskCard } from "@/features/iam/components/security-cards";
import { isLegacy, productHref } from "@/lib/refs";
import { CustomerEntitlementsCard } from "@/features/entitlements/components/entitlement-lists";
import { CustomerSubscriptionsCard } from "@/features/subscriptions/components/customer-subscriptions-card";
import {
  CustomerAvatarCard,
  CustomerGrantsCard,
  CustomerHistoryCard,
  CustomerNotesCard,
} from "@/features/customers/components/customer-management";
import { CustomerPointsCard } from "@/features/customers/components/customer-points-card";
import { AiChatsList } from "@/features/ai-insights/components/ai-chats-list";
import { CustomerPosthogCard } from "@/features/customers/components/customer-posthog-card";
import { CustomerReferralsCard } from "@/features/customers/components/customer-referrals-card";
import { CustomerQuizAttemptsCard } from "@/features/customers/components/customer-quiz-attempts-card";
import { CustomerDiagnosisPanel } from "@/features/customers/components/customer-diagnosis-panel";
import { LmsEmailConfirmationValue } from "@/features/customers/components/lms-email-confirmation";
import { CustomerActivityCard } from "@/features/observability/components/customer-activity-card";
import { CustomerEmailsCard } from "@/features/emails/components/customer-emails-card";
import { CustomerFlowCard } from "@/features/sales/automation/customer-flow";
import { CustomerWhatsappCard } from "@/features/whatsapp/components/customer-whatsapp";

const STATUS_OPTIONS: { value: string; ar: string; en: string }[] = [
  { value: "active", ar: "تفعيل", en: "Activate" },
  { value: "suspended", ar: "إيقاف", en: "Suspend" },
  { value: "blocked", ar: "حظر", en: "Block" },
];

export default function CustomerDetailPage() {
  const t = useT();
  // A customer ref: `b2c:<uuid>` (or a bare UUID) or `legacy:user:<id>`.
  const { id: rawId = "" } = useParams<{ id: string }>();
  const id = decodeURIComponent(rawId);
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);

  const detail = useQuery(customersQueries.detail(id));
  const profile = detail.data;
  const customer360 = useQuery({ ...customersQueries.customer360(id), enabled: Boolean(id) });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: customersKeys.detail(id) });
    queryClient.invalidateQueries({ queryKey: customersKeys.customer360(id) });
    queryClient.invalidateQueries({ queryKey: customersKeys.all });
  };

  // Writes go to the profile's own ref: the URL may hold `legacy:user:N` for an imported account,
  // which the B2C-only write endpoints refuse (BUG-047).
  const writeRef = profile?.ref ?? id;

  const statusMutation = useMutation({
    mutationFn: (status: string) => setCustomerStatus(writeRef, { status }),
    onSuccess: invalidate,
  });

  const saveMutation = useMutation({
    mutationFn: (body: AdminCustomerUpdateRequest) => updateCustomer(writeRef, body),
    onSuccess: () => {
      setEditing(false);
      invalidate();
    },
  });

  const error = statusMutation.error ?? saveMutation.error;
  // Legacy accounts not imported yet are read-only: import them to edit (B2C customers only).
  const canEmail = useCan("emailCampaigns.write");
  const readOnly = !profile || isLegacy(profile);
  const canWrite = useCan("customers.write");
  const name = profile?.full_name || profile?.email || id;

  return (
    <>
      <PageHead
        back={{ href: "/customers", label: t("العملاء", "Customers") }}
        title={name}
        status={
          profile ? (
            <>
              <Badge def={customerStatusBadge(profile.status)} />
              <SourceBadge source={profile.source} />
            </>
          ) : null
        }
        sub={profile?.email}
        actions={
          <>
            {canEmail && profile?.email && !readOnly ? (
              <Button icon="mail" href={`/emails/campaigns?new=1&email=${encodeURIComponent(profile.email)}`} label={t("إرسال رسالة", "Send an e-mail")} />
            ) : null}
            {canWrite ? <Button kind="secondary" icon="edit" label={t("تعديل", "Edit")} disabled={readOnly} onClick={() => setEditing((value) => !value)} /> : null}
            {canWrite && STATUS_OPTIONS.map((option) => (
              <Button
                key={option.value}
                sm
                label={t(option.ar, option.en)}
                disabled={readOnly || profile?.status === option.value || statusMutation.isPending}
                onClick={() => statusMutation.mutate(option.value)}
              />
            ))}
          </>
        }
      />

      <ErrorAlert error={error} />

      {editing && profile ? (
        <EditCustomerForm
          initial={profile}
          pending={saveMutation.isPending}
          onCancel={() => setEditing(false)}
          onSave={(body) => saveMutation.mutate(body)}
        />
      ) : null}

      <PageState error={detail.error}>
        {profile ? (
          <>
            <OrderStatus360
              lifetimeMinor={customer360.data?.lifetime_paid_minor ?? 0}
              currency={customer360.data?.currency_code ?? profile.preferred_currency ?? "USD"}
              paidOrders={customer360.data?.paid_orders_count ?? 0}
              orders={customer360.data?.orders_count ?? 0}
              invoices={customer360.data?.invoice_count ?? 0}
              rewardPoints={customer360.data?.reward_points_balance ?? 0}
            />

            <CustomerTabs key={profile.ref} profile={profile} view={customer360.data} loading={customer360.isLoading} />
          </>
        ) : detail.isLoading ? (
          <Loading />
        ) : (
          <Empty icon="user" text={t("لم يُعثر على العميل.", "Customer not found.")} />
        )}
      </PageState>
    </>
  );
}

type CustomerTab = "diagnosis" | "info" | "orders" | "access" | "points" | "behaviour" | "activity" | "sessions" | "chats" | "follow" | "emails";

/**
 * The profile's sections, one at a time. The open one is in the address (`?tab=orders`), so a reload or a shared
 * link comes back to it. A section loads when first opened and then stays mounted, keeping its filters and drafts.
 */
function CustomerTabs({ profile, view, loading }: { profile: AdminCustomerDetail; view?: AdminCustomer360; loading: boolean }) {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const canSeeSubscribers = useCan("subscribers.read");
  const canSeeAffiliates = useCan("affiliates.read");
  const canSeeEmails = useCan("emails.read");
  const canSeeFlow = useCan("abandoned.read");
  const canSeeSecurity = useCan("security.read");
  const canSeeActivity = useCan("obsCustomer.read");
  const canSeeChats = useCan("customers.read");

  const ref = profile.ref;
  const customerId = profile.customer_id;
  const readOnly = isLegacy(profile);
  const ownId = readOnly ? null : customerId;
  const name = profile.full_name || profile.email || ref;

  const tabs: { id: CustomerTab; label: string; show: boolean; content: () => ReactNode }[] = [
    { id: "diagnosis", label: t("تشخيص مشكلة العميل", "Diagnose a problem"), show: Boolean(ownId), content: () => <CustomerDiagnosisPanel customerRef={ref} /> },
    {
      id: "info",
      label: t("معلومات العميل", "Customer info"),
      show: true,
      content: () => (
        <>
          <CustomerInfo profile={profile} view={view} />
          {!readOnly ? (
            <div className="ma-cols ma-cols--2 ma-section-gap">
              <CustomerAvatarCard customerRef={ref} name={name} />
              <CustomerNotesCard customerRef={ref} />
            </div>
          ) : null}
          {ownId && canSeeAffiliates ? <div className="ma-section-gap"><CustomerReferralsCard customerId={ownId} /></div> : null}
          {!readOnly ? <div className="ma-section-gap"><CustomerHistoryCard customerRef={ref} /></div> : null}
        </>
      ),
    },
    { id: "orders", label: t("أحدث الطلبات", "Recent orders"), show: true, content: () => <RecentOrders customerRef={ref} name={name} orders={view?.recent_orders} loading={loading} /> },
    {
      id: "access",
      label: t("الوصول إلى المنتجات", "Product access"),
      show: true,
      content: () => (
        <>
          {!readOnly && canSeeSubscribers ? <CustomerEntitlementsCard customerRef={ref} /> : <Entitlements entitlements={view?.entitlements} loading={loading} />}
          {!readOnly ? <CustomerGrantsCard customerRef={ref} /> : null}
          {ownId && canSeeSubscribers ? <CustomerSubscriptionsCard customerId={ownId} /> : null}
          {ownId ? <CustomerQuizAttemptsCard customerRef={ref} /> : null}
        </>
      ),
    },
    { id: "points", label: t("نقاط ماستري الذكي", "Study agent points"), show: Boolean(ownId), content: () => (ownId ? <CustomerPointsCard customerId={ownId} /> : null) },
    { id: "behaviour", label: t("سلوك الحساب (30 يومًا)", "Account behaviour (30 days)"), show: Boolean(customerId) && canSeeSecurity, content: () => (customerId ? <CustomerRiskCard customerId={customerId} /> : null) },
    { id: "activity", label: t("نشاط العميل (360)", "Customer activity (360)"), show: Boolean(customerId) && canSeeActivity, content: () => (customerId ? <CustomerActivityCard customerId={customerId} /> : null) },
    { id: "sessions", label: t("الجلسات والجهاز", "Sessions and device"), show: Boolean(ownId) && canSeeActivity, content: () => (ownId ? <CustomerPosthogCard customerId={ownId} /> : null) },
    { id: "chats", label: t("محادثات الذكاء", "AI chats"), show: Boolean(ownId) && canSeeChats, content: () => (ownId ? <CustomerChats customerId={ownId} /> : null) },
    { id: "follow", label: t("المتابعة والوسوم", "Follow-up and tags"), show: Boolean(ownId) && canSeeFlow, content: () => (ownId ? <CustomerFlowCard customerId={ownId} /> : null) },
    { id: "emails", label: t("البريد وواتساب", "E-mail and WhatsApp"), show: Boolean(customerId) && canSeeEmails, content: () => (customerId ? <div className="ma-em-stack"><CustomerEmailsCard customerId={customerId} /><CustomerWhatsappCard customerId={customerId} /></div> : null) },
  ];
  const shown = tabs.filter((tab) => tab.show);
  const active = (shown.find((tab) => tab.id === params.get("tab")) ?? shown[0]).id;
  const [opened, setOpened] = useState<CustomerTab[]>([active]);
  if (!opened.includes(active)) setOpened([...opened, active]);

  // Phones scroll the tab row sideways: keep the open tab in sight, without moving the page.
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = row.current;
    const tab = list?.querySelector('[aria-selected="true"]')?.getBoundingClientRect();
    if (!list || !tab) return;
    const box = list.getBoundingClientRect();
    list.scrollLeft += tab.left + tab.width / 2 - (box.left + box.width / 2);
  }, [active, shown.length]);

  const open = (id: CustomerTab) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.set("tab", id);
      return next;
    }, { replace: true, preventScrollReset: true });

  return (
    <div className="ma-section-gap">
      <div ref={row} className="ma-pagetabs ma-pagetabs--wrap" role="tablist" aria-label={t("أقسام ملف العميل", "Customer profile sections")}>
        {shown.map((tab) => (
          <button key={tab.id} type="button" role="tab" id={`customer-tab-${tab.id}`} aria-selected={tab.id === active} aria-controls={`customer-panel-${tab.id}`} onClick={() => open(tab.id)}>
            {tab.label}
          </button>
        ))}
      </div>
      {shown.map((tab) => (
        <div key={tab.id} role="tabpanel" id={`customer-panel-${tab.id}`} aria-labelledby={`customer-tab-${tab.id}`} hidden={tab.id !== active}>
          {opened.includes(tab.id) ? tab.content() : null}
        </div>
      ))}
    </div>
  );
}

/** The customer's chats with the AI assistants, over the longest period the API takes. */
function CustomerChats({ customerId }: { customerId: string }) {
  const { from, to } = riyadhRange(366);
  return <AiChatsList period={{ start: from, end: to }} customerId={customerId} />;
}

function CustomerInfo({ profile, view }: { profile: AdminCustomerDetail; view?: AdminCustomer360 }) {
  const t = useT();
  // The LMS account (= legacy user id): B2C customers carry it as lms_numeric_user_id, legacy accounts as legacy_user_id.
  const lmsUserId = Number(profile.lms_numeric_user_id ?? profile.legacy_user_id) || null;
  return (
    <div className="ma-cols ma-cols--2">
      <Card title={t("الملف الشخصي", "Profile")}>
        <Dl
          rows={[
            [t("الاسم", "Name"), profile.full_name || "—"],
            [t("البريد", "Email"), <bdi key="e">{profile.email}</bdi>],
            [t("الهاتف", "Phone"), <bdi key="p">{profile.phone || "—"}</bdi>],
            [t("الدولة", "Country"), profile.country_code || "—"],
            [t("العملة المفضلة", "Preferred currency"), profile.preferred_currency || "—"],
            [t("اللغة المفضلة", "Preferred locale"), profile.preferred_locale || "—"],
          ]}
        />
      </Card>

      <Card title={t("الحساب والتعلم", "Account & learning")}>
        <Dl
          rows={[
            [t("الحالة", "Status"), <Badge key="s" def={customerStatusBadge(profile.status)} />],
            [t("النظام", "System"), <SourceBadge key="src" source={profile.source} />],
            [t("معرّف العميل", "Customer id"), <bdi key="id" className="ma-num">{profile.customer_id ?? "—"}</bdi>],
            [t("رقم المستخدم القديم", "Legacy user id"), profile.legacy_user_id ?? "—"],
            [
              t("طلبات النظام القديم", "Legacy orders"),
              view?.legacy_orders_count
                ? `${formatNumber(view.legacy_orders_count)} · ${formatMinor(view.legacy_paid_minor ?? 0, view.legacy_currency_code ?? "SAR")}`
                : "—",
            ],
            [t("معرّف LMS", "LMS id"), profile.lms_user_id || "—"],
            [t("معرّف LMS الرقمي", "LMS numeric id"), profile.lms_numeric_user_id ?? "—"],
            ...(lmsUserId
              ? [[t("البريد في المنصة", "E-mail in LMS"), <LmsEmailConfirmationValue key="lms-email" lmsUserId={lmsUserId} />] as [string, ReactNode]]
              : []),
            [t("أُنشئ", "Created"), formatDateTime(profile.created_at)],
            [t("آخر تحديث", "Updated"), formatDateTime(profile.updated_at)],
          ]}
        />
      </Card>
    </div>
  );
}

function OrderStatus360({
  lifetimeMinor,
  currency,
  paidOrders,
  orders,
  invoices,
  rewardPoints,
}: {
  lifetimeMinor: number;
  currency: string;
  paidOrders: number;
  orders: number;
  invoices: number;
  rewardPoints: number;
}) {
  const t = useT();
  return (
    <div className="ma-kpis ma-section-gap">
      <Kpi label={t("إجمالي المدفوع", "Lifetime paid")} value={<span className="ma-num">{formatMinor(lifetimeMinor, currency)}</span>} icon="card" field="var(--coral)" />
      <Kpi label={t("طلبات مدفوعة", "Paid orders")} value={<span className="ma-num">{formatNumber(paidOrders)}</span>} icon="check" field="var(--yellow)" />
      <Kpi label={t("إجمالي الطلبات", "Orders")} value={<span className="ma-num">{formatNumber(orders)}</span>} icon="cart" field="var(--purple)" />
      <Kpi label={t("الفواتير", "Invoices")} value={<span className="ma-num">{formatNumber(invoices)}</span>} icon="receipt" field="var(--sky)" />
      <Kpi label={t("نقاط المكافآت", "Reward points")} value={<span className="ma-num">{formatNumber(rewardPoints)}</span>} icon="star" field="var(--teal)" />
    </div>
  );
}

/** The statuses an order can have, for the filter. */
const ORDER_STATUSES = ["paid", "pending_payment", "payment_failed", "partially_refunded", "refunded", "cancelled", "expired"];

function RecentOrders({ customerRef, name, orders, loading }: { customerRef: string; name: string; orders?: AdminOrderRef[]; loading: boolean }) {
  const t = useT();
  const lang = useLang();
  const canReadOrders = useCan("orders.read");
  const canReadPayments = useCan("payments.read");
  // Every order of the customer, not only the latest ones listed here.
  const exportAll = useMutation({
    mutationFn: async () => (await import("@/features/sales/order-transactions-export")).exportCustomerOrders({ customerRef, name, lang }),
    onSuccess: ({ orders: count, saved }) =>
      toast.success(t("تم التصدير", "Export ready"), `${formatNumber(count)} ${t("طلب", "orders")}${saved ? ` · ${t("حُفظت نسخة في مكتبة التقارير", "A copy was saved to the reports library")}` : ""}`),
    onError: (error) => toast.error(t("تعذّر التصدير", "Export failed"), error.message),
  });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const raw = orders ?? [];
  const filtered = useMemo(() => {
    return raw.filter((row) => {
      const q = search.toLowerCase();
      const matchSearch = !search || row.ref.toLowerCase().includes(q) || [...(row.product_titles ?? []), row.coupon_code, row.coupon_name].some((text) => text?.toLowerCase().includes(q));
      const matchStatus = statusFilter === "all" || row.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [raw, search, statusFilter]);

  const columns: Column<AdminOrderRef>[] = [
    {
      key: "order",
      header: t("الطلب", "Order"),
      cell: (row) => (
        <AppLink to={`/sales/orders/${encodeURIComponent(row.ref)}`} className="ma-link ma-link--plain">
          <span className="ma-cell-main block"><bdi>#{row.legacy_order_id ?? row.order_id?.slice(0, 8)}</bdi></span>
          <span className="ma-cell-sub block">{formatDateTime(row.created_at)}</span>
        </AppLink>
      ),
    },
    { key: "products", header: t("المنتج", "Product"), cell: (row) => <OrderProducts titles={row.product_titles ?? []} /> },
    { key: "coupon", header: t("الكوبون", "Coupon"), cell: (row) => <OrderCoupon order={row} /> },
    { key: "source", header: t("النظام", "System"), cell: (row) => <SourceBadge source={row.source} /> },
    { key: "status", header: t("الحالة", "Status"), cell: (row) => <Badge def={orderStatusBadge(row.status)} /> },
    { key: "payment", header: t("الدفع", "Payment"), cell: (row) => <Badge def={paymentStatusBadge(row.payment_status)} /> },
    { key: "method", header: t("طريقة الدفع", "Payment method"), exportValue: (row) => paymentProviderLabel(row.payment_provider, lang), cell: (row) => <PaymentProvider provider={row.payment_provider} /> },
    { key: "total", header: t("الإجمالي", "Total"), align: "end", cell: (row) => <span className="ma-num">{formatUsd(row.amount_minor, row)}</span> },
  ];

  const toolbar = (
    <>
      <SearchBox placeholder={t("ابحث برقم الطلب أو المنتج أو الكوبون…", "Search order id, product or coupon…")} value={search} onChange={setSearch} />
      <SelectField
        label={t("الحالة", "Status")}
        value={statusFilter}
        onChange={setStatusFilter}
        options={[
          { value: "all", label: t("كل الحالات", "All states") },
          ...ORDER_STATUSES.map((value) => {
            const label = orderStatusBadge(value)?.label;
            return { value, label: label ? t(label.ar, label.en) : value };
          }),
        ]}
      />
    </>
  );

  return (
    <Card
      title={t("أحدث الطلبات", "Recent orders")}
      className="ma-section-gap"
      actions={canReadOrders && canReadPayments && raw.length ? (
        <Button
          kind="soft"
          icon={exportAll.isPending ? "refresh" : "download"}
          label={exportAll.isPending ? t("جارٍ التصدير…", "Exporting…") : t("تصدير كل الطلبات بالتفاصيل", "Export all orders with details")}
          disabled={exportAll.isPending}
          onClick={() => exportAll.mutate()}
        />
      ) : undefined}
    >
      <DataTable rows={filtered} columns={columns} toolbar={toolbar} loading={loading} empty={t("لا طلبات مطابقة.", "No matching orders.")} />
    </Card>
  );
}

/** What an order bought: the first two titles, then how many more. */
function OrderProducts({ titles }: { titles: string[] }) {
  const t = useT();
  if (!titles.length) return "—";
  const more = titles.length - 2;
  return (
    <span className="block min-w-28" title={titles.join("\n")}>
      {titles.slice(0, 2).map((title, index) => <span key={index} className="ma-cell-main block"><bdi>{title}</bdi></span>)}
      {more > 0 ? <span className="ma-cell-sub block">{t(`+ ${formatNumber(more)} أخرى`, `+ ${formatNumber(more)} more`)}</span> : null}
    </span>
  );
}

function Entitlements({ entitlements, loading }: { entitlements?: AdminEntitlementRef[]; loading: boolean }) {
  const t = useT();
  const [search, setSearch] = useState("");

  const raw = entitlements ?? [];
  const filtered = useMemo(() => {
    return raw.filter((row) => {
      const q = search.toLowerCase();
      return !search || (row.product_title?.toLowerCase().includes(q) ?? false) || row.product_id.toLowerCase().includes(q);
    });
  }, [raw, search]);

  const columns: Column<AdminEntitlementRef>[] = [
    {
      key: "product",
      header: t("المنتج", "Product"),
      cell: (row) => (
        <AppLink to={productHref(`b2c:${row.product_id}`)} className="ma-link ma-link--plain">
          {row.product_title || <bdi>{row.product_id.slice(0, 8)}</bdi>}
        </AppLink>
      ),
    },
    { key: "source", header: t("المصدر", "Source"), cell: (row) => row.source_type },
    { key: "status", header: t("الحالة", "Status"), cell: (row) => <Badge def={entitlementStatusBadge(row.status)} /> },
    { key: "starts", header: t("البداية", "Starts"), cell: (row) => formatDateTime(row.starts_at) },
    { key: "expires", header: t("الانتهاء", "Expires"), cell: (row) => formatDateTime(row.expires_at) },
  ];

  const toolbar = (
    <SearchBox placeholder={t("ابحث باسم المنتج…", "Search product title…")} value={search} onChange={setSearch} />
  );

  return (
    <Card title={t("الاستحقاقات والدورات المشترك بها", "Entitlements & enrolled products")} className="ma-section-gap">
      <DataTable rows={filtered} columns={columns} toolbar={toolbar} loading={loading} empty={t("لا استحقاقات مطابقة.", "No matching entitlements.")} />
    </Card>
  );
}

function EditCustomerForm({
  initial,
  pending,
  onCancel,
  onSave,
}: {
  initial: AdminCustomerUpdateRequest;
  pending: boolean;
  onCancel: () => void;
  onSave: (body: AdminCustomerUpdateRequest) => void;
}) {
  const t = useT();
  const [fullName, setFullName] = useState(initial.full_name || "");
  const [phone, setPhone] = useState(initial.phone || "");
  const [countryCode, setCountryCode] = useState(initial.country_code || "");
  // b2c.locales stores ar-EG / en / en-US: a bare "ar" broke the save (FK_customers_locale).
  const [locale, setLocale] = useState(initial.preferred_locale?.toLowerCase().startsWith("en") ? "en" : "ar-EG");
  const [currency, setCurrency] = useState(initial.preferred_currency || "USD");
  const [submitted, setSubmitted] = useState(false);

  // The API takes an ISO country code (2 letters) and currency (3 letters); anything else is a 422.
  const country = countryCode.trim().toUpperCase();
  const currencyCode = currency.trim().toUpperCase();
  const errors = {
    country: country && !/^[A-Z]{2}$/.test(country) ? t("حرفان إنجليزيان فقط، مثل SA أو EG.", "Two letters only, e.g. SA or EG.") : null,
    currency: currencyCode && !/^[A-Z]{3}$/.test(currencyCode) ? t("ثلاثة أحرف إنجليزية، مثل SAR أو USD.", "Three letters, e.g. SAR or USD.") : null,
  };
  const invalid = Boolean(errors.country || errors.currency);

  return (
    <Card title={t("تعديل بيانات العميل", "Edit customer")}>
      <form
        className="ma-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setSubmitted(true);
          if (invalid) return;
          onSave({
            full_name: fullName.trim(),
            phone: phone.trim() || null,
            country_code: country || null,
            preferred_locale: locale || null,
            preferred_currency: currencyCode || null,
          });
        }}
      >
        <div className="ma-cols ma-cols--2">
          <Field id="customer-name" label={t("الاسم الكامل", "Full name")} value={fullName} onChange={setFullName} maxLength={300} />
          <Field id="customer-phone" dir="ltr" label={t("الهاتف", "Phone")} value={phone} onChange={setPhone} maxLength={80} />
          <Field
            id="customer-country"
            dir="ltr"
            label={t("رمز الدولة", "Country code")}
            value={countryCode}
            onChange={(next: string) => setCountryCode(next.toUpperCase())}
            maxLength={2}
            placeholder="SA"
            error={submitted ? errors.country : null}
          />
          <Field
            id="customer-currency"
            dir="ltr"
            label={t("العملة المفضلة", "Preferred currency")}
            value={currency}
            onChange={(next: string) => setCurrency(next.toUpperCase())}
            maxLength={3}
            error={submitted ? errors.currency : null}
          />
          <Field
            id="customer-locale"
            label={t("اللغة المفضلة", "Preferred locale")}
            options={[
              ["ar-EG", "العربية"],
              ["en", "English"],
            ]}
            value={locale}
            onChange={setLocale}
          />
        </div>
        <FormActions>
          <Button type="submit" kind="primary" label={pending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ التغييرات", "Save changes")} disabled={pending} />
          <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={onCancel} />
        </FormActions>
      </form>
    </Card>
  );
}
