import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";

import {
  customerAdminKeys,
  customersQueries,
  entitlementAdminKeys,
  listCustomerEntitlements,
  listCustomerGrants,
  listOrderTransactions,
  ordersKeys,
  type AdminEntitlement,
} from "@/lib/api";
import { badgeLabel, dateValue } from "@/lib/export/columns";
import { fetchAllPages } from "@/lib/export/fetch-all";
import { formatDate } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { chargedIn, formatUsd, usdCurrency, usdMinor } from "@/lib/usd";
import { customerHref, isLegacy, orderHref, productHref, shortRef } from "@/lib/refs";
import { entitlementStatusBadge, orderStatusBadge } from "@/lib/status";
import { AppLink } from "@/components/ui/app-link";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Badge, Button, Card, Dl, Empty, ErrorAlert, Loading, PageHead } from "@/components/ui/kit";
import { SearchBox } from "@/components/ui/paged-list";
import { GrantModal, useKindLabel } from "@/features/customers/components/customer-management";
import { ScheduledAccessCard } from "@/features/customers/components/scheduled-access-card";
import { useRefreshEntitlements, useSourceLabel } from "@/features/entitlements/components/entitlement-model";
import { Acquired, acquiredLabel, givenBy, givenReason } from "../components/acquired";
import { OrderCoupon } from "../components/order-coupon";
import { RemoveProductDialog, type ProductRemoval } from "../components/remove-product-dialog";
import { CohortLink } from "../live/cohort-link";
import { TodaySales } from "../components/today-sales";
import { buildSalesSummary, type SummaryRow } from "../sales-summary-rows";

const SEARCH_LIMIT = 10;

/** One simple screen for the sales team: find a customer by email, see what they bought, add or remove a product. */
export default function SalesSummaryPage() {
  const t = useT();
  const canReadCustomers = useCan("customers.read");
  const canReadOrders = useCan("orders.read");
  const [params, setParams] = useSearchParams();
  const customerRef = params.get("customer");
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [submitted, setSubmitted] = useState("");
  const typed = text.trim();
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(typed), 350);
    return () => window.clearTimeout(timer);
  }, [typed]);

  const searching = search.length >= 3 && !customerRef;
  const found = useQuery({ ...customersQueries.list({ query: search, limit: SEARCH_LIMIT }), enabled: searching && canReadCustomers });
  const results = found.data?.items ?? [];

  // A complete email opens its customer at once; so does Enter when only one customer matches.
  const exact = results.filter((item) => item.email?.toLowerCase() === search.toLowerCase());
  const match = exact.length === 1 ? exact[0] : submitted === search && results.length === 1 ? results[0] : null;
  const matchRef = searching && typed === search ? match?.ref : undefined;
  useEffect(() => {
    if (matchRef) setParams({ customer: matchRef }, { replace: true });
  }, [matchRef, setParams]);

  const type = (value: string) => {
    setText(value);
    if (customerRef) setParams({}, { replace: true });
  };

  return (
    <>
      <PageHead
        title={t("الملخص", "Customer summary")}
        sub={t("ابحث ببريد العميل لترى ما اشتراه وما أضافه له الفريق ومن أضافه، وأضف له منتجًا أو احذفه.", "Search a customer's email to see what they paid for, what the team added and who added it, and add or remove a product.")}
      />
      {canReadCustomers ? (
        <SearchBox label={t("بحث عن عميل", "Find a customer")} placeholder={t("بريد العميل أو رقم جواله…", "Customer email or phone…")} value={text} onChange={type}
          onSubmit={(value) => { setSearch(value.trim()); setSubmitted(value.trim()); }} />
      ) : (
        <Empty icon="shield" text={t("تحتاج هذه الصفحة إلى صلاحية عرض العملاء.", "This page needs permission to view customers.")} />
      )}
      {customerRef && canReadCustomers ? <CustomerSummary key={customerRef} customerRef={customerRef} /> : null}
      {!customerRef && canReadCustomers ? (
        <div className="ma-section-gap">
          <ErrorAlert error={found.error} />
          {!typed && canReadOrders ? <TodaySales /> : !searching ? <Empty icon="search" text={t("اكتب بريد العميل للبدء.", "Type a customer's email to start.")} /> : null}
          {searching && found.isLoading ? <Loading /> : null}
          {searching && found.isSuccess && !results.length ? <Empty text={t("لا يوجد عميل بهذا البريد أو الرقم.", "No customer with this email or phone.")} /> : null}
          {searching && results.length && !matchRef ? (
            <Card title={t("اختر العميل", "Pick the customer")}>
              <ul className="ma-list">
                {results.map((item) => (
                  <li key={item.ref}>
                    <span className="ma-list__main">
                      <span className="ma-list__title"><bdi>{item.email ?? "—"}</bdi></span>
                      <span className="ma-list__sub"><bdi>{item.full_name || "—"}</bdi>{item.phone ? <> · <bdi dir="ltr">{item.phone}</bdi></> : null}</span>
                    </span>
                    <Button sm label={t("عرض", "Open")} aria-label={`${t("عرض", "Open")} ${item.email ?? item.full_name ?? ""}`} onClick={() => setParams({ customer: item.ref })} />
                  </li>
                ))}
              </ul>
              {(found.data?.total ?? 0) > results.length ? <p className="ma-help">{t("هناك نتائج أخرى: اكتب البريد كاملًا.", "There are more results: type the full email.")}</p> : null}
            </Card>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function CustomerSummary({ customerRef }: { customerRef: string }) {
  const t = useT();
  const lang = useLang();
  const kindLabel = useKindLabel();
  const sourceLabel = useSourceLabel();
  const queryClient = useQueryClient();
  const refreshAccess = useRefreshEntitlements();
  const legacyOnly = customerRef.startsWith("legacy:");
  const canGive = useCan("customers.grant") && !legacyOnly;
  const canEndGivenPlan = useCan("customers.revoke_grant");
  const canRemove = useCan("subscribersManage.manage");
  const canSeeAccess = useCan("subscribers.read") || canRemove;
  const [giving, setGiving] = useState(false);
  const [removing, setRemoving] = useState<ProductRemoval | null>(null);

  const profile = useQuery(customersQueries.detail(customerRef));
  const orders = useQuery({
    queryKey: [...ordersKeys.all, "summary", customerRef],
    queryFn: ({ signal }) => fetchAllPages((offset, limit) => { signal.throwIfAborted(); return listOrderTransactions({ customer_ref: customerRef, offset, limit }); }),
  });
  const access = useQuery({
    queryKey: [...entitlementAdminKeys.all, "summary", customerRef],
    queryFn: ({ signal }) => fetchAllPages((offset, limit) => { signal.throwIfAborted(); return listCustomerEntitlements(customerRef, { offset, limit }); }),
    enabled: canSeeAccess && !legacyOnly,
  });
  const grants = useQuery({ queryKey: customerAdminKeys.grants(customerRef), queryFn: () => listCustomerGrants(customerRef), enabled: !legacyOnly });
  const { rows, otherAccess } = useMemo(
    () => buildSalesSummary(orders.data?.items ?? [], access.data?.items ?? [], grants.data ?? []),
    [orders.data, access.data, grants.data],
  );

  const refresh = () => {
    refreshAccess();
    void queryClient.cancelQueries({ queryKey: ordersKeys.all }).then(() => queryClient.invalidateQueries({ queryKey: ordersKeys.all }));
  };
  if (profile.isLoading) return <div className="ma-section-gap"><Loading /></div>;
  if (profile.error) return <div className="ma-section-gap"><ErrorAlert error={profile.error} /></div>;
  const customer = profile.data;
  const email = customer?.email ?? null;

  // A subscription has no access record of its own: a given one shows the grant's state.
  const statusOf = (row: SummaryRow) => entitlementStatusBadge(row.access?.status ?? row.grant?.status);
  /** The last day of access that is still open; nothing for access without an end. */
  const endOf = (row: SummaryRow) => (row.access ? row.access.status === "active" && row.access.expires_at : row.grant?.status === "active" && row.grant.expires_at) || null;
  const untilLine = (end: string | null) => (end ? <span className="ma-cell-sub block whitespace-nowrap">{t("حتى", "until")} <bdi>{formatDate(end)}</bdi></span> : null);
  const dateOf = (row: SummaryRow) => row.order.placed_at ?? row.order.created_at;

  const columns: Column<SummaryRow>[] = [
    {
      key: "product",
      header: t("المنتج", "Product"),
      exportValue: (row) => row.title,
      cell: (row) => (
        <span className="block min-w-28">
          <span className="ma-cell-main block">
            {row.productRef ? <AppLink className="ma-link ma-link--plain" to={productHref(row.productRef)}><bdi>{row.title}</bdi></AppLink> : <bdi>{row.title}</bdi>}
          </span>
          {row.productType ? <span className="ma-cell-sub block">{kindLabel(row.productType)}{row.cohort ? <> · <CohortLink {...row.cohort} /></> : null}</span> : null}
        </span>
      ),
    },
    {
      key: "method",
      header: t("كيف حصل عليه", "How they got it"),
      exportValue: (row) => acquiredLabel(row.order, lang, row.grant),
      cell: (row) => <Acquired order={row.order} grant={row.grant} />,
    },
    {
      key: "date",
      header: t("تاريخ الشراء", "Purchase date"),
      sortable: true,
      sortValue: dateOf,
      exportKind: "date",
      exportValue: (row) => dateValue(dateOf(row)),
      cell: (row) => (
        <span className="block">
          <span className="block whitespace-nowrap">{formatDate(dateOf(row))}</span>
          <AppLink className="ma-link ma-cell-sub block" to={orderHref(row.order.ref)}>{t("الطلب", "Order")} <bdi>{shortRef(row.order.ref)}</bdi></AppLink>
        </span>
      ),
    },
    {
      key: "paid",
      header: t("المبلغ المدفوع", "Paid"),
      align: "end",
      exportKind: "money",
      exportValue: (row) => usdMinor(row.paidMinor, row.order),
      exportCurrency: (row) => usdCurrency(row.order),
      cell: (row) => (
        <span className="block">
          <span className="ma-num block">{formatUsd(row.paidMinor, row.order)}</span>
          {row.orderTotalMinor != null ? <span className="ma-cell-sub block">{t("إجمالي الطلب", "Order total")} <bdi className="ma-num">{formatUsd(row.orderTotalMinor, row.order)}</bdi></span> : null}
          {row.order.status === "refunded" || row.order.status === "partially_refunded" ? (
            <span className="block"><Badge def={orderStatusBadge(row.order.status)} />{row.refundedMinor ? <> <bdi className="ma-num ma-cell-sub">{formatUsd(row.refundedMinor, row.order)}</bdi></> : null}</span>
          ) : null}
        </span>
      ),
    },
    { key: "coupon", header: t("الكوبون", "Coupon"), exportHeader: t("كود الكوبون", "Coupon code"), exportValue: (row) => row.order.coupon_code ?? row.order.coupon_name, cell: (row) => <OrderCoupon order={row.order} /> },
    ...(canSeeAccess && !legacyOnly ? [{
      key: "access",
      header: t("الوصول", "Access"),
      exportValue: (row: SummaryRow) => badgeLabel(statusOf(row), lang),
      cell: (row: SummaryRow) => (statusOf(row) ? <span className="block"><Badge def={statusOf(row)} />{untilLine(endOf(row))}</span> : <span className="ma-cell-sub">—</span>),
    }] : []),
    ...((canRemove || canEndGivenPlan) && !legacyOnly ? [{
      key: "actions",
      header: "",
      align: "end" as const,
      cell: (row: SummaryRow) => {
        const label = t("حذف", "Remove");
        if (canRemove && row.productId && row.removable.length) return <Button sm kind="ghost" icon="trash" label={label} aria-label={`${label} ${row.title}`} onClick={() => setRemoving({ title: row.title, productId: row.productId!, items: row.removable })} />;
        if (canEndGivenPlan && row.productId && row.productType === "subscription" && row.grant?.status === "active") return <Button sm kind="ghost" icon="trash" label={label} aria-label={`${label} ${row.title}`} onClick={() => setRemoving({ title: row.title, productId: row.productId!, items: [], givenPlanOrderId: row.grant!.order_id })} />;
        return null;
      },
    }] : []),
  ];

  return (
    <>
      <Card className="ma-section-gap" title={<bdi>{customer?.full_name || email || t("عميل", "Customer")}</bdi>}
        actions={
          <span className="ma-cell-flex" style={{ gap: "var(--space-2)", flexWrap: "wrap" }}>
            <Button icon="user" label={t("ملف العميل", "Full profile")} href={customerHref(customerRef)} />
            {canGive ? <Button kind="primary" icon="plus" label={t("إضافة منتج", "Add a product")} onClick={() => setGiving(true)} /> : null}
          </span>
        }>
        <Dl rows={[
          [t("البريد الإلكتروني", "Email"), <bdi key="email">{email ?? "—"}</bdi>],
          [t("رقم الجوال", "Phone"), <bdi key="phone" dir="ltr">{customer?.phone || "—"}</bdi>],
        ]} />
        {isLegacy(customer) ? (
          <p className="ma-help">{t("هذا حساب من النظام القديم لم يُنقل بعد إلى المتجر: يمكن عرض مشترياته فقط، دون إضافة منتجات أو حذفها.", "This account is still on the old system: its purchases can be seen, but products can't be added or removed here.")}</p>
        ) : null}
      </Card>

      {legacyOnly ? null : <ScheduledAccessCard customerRef={customerRef} />}

      <Card className="ma-section-gap" title={t("المشتريات والمنتجات المضافة", "Purchases and added products")}>
        <ErrorAlert error={access.error ?? grants.error} title={t("تعذّر تحميل حالة الوصول", "Couldn't load the access status")} />
        <DataTable rows={rows} columns={columns} showColumnToggle={false} error={orders.error}
          loading={orders.isLoading || access.isLoading || grants.isLoading}
          empty={t("لم يشترِ هذا العميل شيئًا بعد.", "This customer has not bought anything yet.")}
          exportConfig={{
            filename: `customer-summary-${shortRef(customerRef).replace("#", "")}`,
            title: `${t("ملخص العميل", "Customer summary")}: ${email ?? customer?.full_name ?? shortRef(customerRef)}`,
            pdf: true,
            extraColumns: [
              { key: "cohort", header: t("الدفعة", "Cohort"), kind: "number", value: (row) => row.cohort?.number },
              { key: "access_until", header: t("ينتهي الوصول في", "Access ends"), kind: "date", value: (row) => dateValue(endOf(row)) },
              { key: "discount", header: t("خصم الكوبون على الطلب", "Coupon discount on the order"), kind: "money", value: (row) => (row.order.discount_minor == null ? null : usdMinor(row.order.discount_minor, row.order)), currency: (row) => usdCurrency(row.order) },
              { key: "given_by", header: t("أضافه الموظف", "Added by"), value: (row) => givenBy(row.order, row.grant) },
              { key: "given_reason", header: t("سبب الإضافة", "Reason added"), value: (row) => givenReason(row.order, row.grant) },
              { key: "charged", header: t("المبلغ كما دُفع", "As charged"), value: (row) => chargedIn(row.paidMinor, row.order) },
              { key: "order_status", header: t("حالة الطلب", "Order status"), value: (row) => badgeLabel(orderStatusBadge(row.order.status), lang) },
              { key: "order_id", header: t("رقم الطلب", "Order ID"), value: (row) => String(row.order.legacy_order_id ?? row.order.order_id ?? row.order.ref) },
              { key: "email", header: t("البريد الإلكتروني", "Email"), value: () => email },
              { key: "phone", header: t("رقم الجوال", "Phone"), value: () => customer?.phone },
            ],
          }} />
      </Card>

      {otherAccess.length ? (
        <Card className="ma-section-gap" title={t("وصول من مصادر أخرى", "Access from other sources")}>
          <p className="ma-help">{t("منتجات يصل إليها العميل دون طلب شراء هنا: من اشتراك، أو منقولة من منصة التعلم. المنقول لا يحفظ هل دُفع أم أضافه موظف.", "Products the customer can open without an order listed above: through a subscription, or carried over from the LMS. What was carried over does not record whether it was paid or added by staff.")}</p>
          <DataTable<AdminEntitlement> rows={otherAccess} exportConfig={false} columns={[
            { key: "product", header: t("المنتج", "Product"), cell: (row) => <AppLink className="ma-link ma-link--plain" to={productHref(`b2c:${row.product_id}`)}><bdi>{row.product_title || row.product_slug || row.product_id.slice(0, 8)}</bdi></AppLink> },
            { key: "source", header: t("المصدر", "Source"), cell: (row) => sourceLabel(row.source_type) },
            { key: "starts", header: t("البداية", "Starts"), cell: (row) => <span className="whitespace-nowrap">{formatDate(row.starts_at)}</span> },
            { key: "status", header: t("الوصول", "Access"), cell: (row) => <span className="block"><Badge def={entitlementStatusBadge(row.status)} />{row.status === "active" ? untilLine(row.expires_at ?? null) : null}</span> },
            {
              key: "actions", header: "", align: "end",
              cell: (row) => {
                const title = row.product_title || row.product_slug || "—";
                return canRemove && (row.status === "active" || row.status === "suspended")
                  ? <Button sm kind="ghost" icon="trash" label={t("حذف", "Remove")} aria-label={`${t("حذف", "Remove")} ${title}`} onClick={() => setRemoving({ title, productId: row.product_id, items: [row] })} />
                  : null;
              },
            },
          ]} />
        </Card>
      ) : null}

      {giving ? <GrantModal customerRef={customerRef} onClose={() => setGiving(false)} onGranted={(list) => { queryClient.setQueryData(customerAdminKeys.grants(customerRef), list); refresh(); }} /> : null}
      {removing ? <RemoveProductDialog {...removing} customerRef={customerRef} onClose={() => setRemoving(null)} onChanged={refresh} /> : null}
    </>
  );
}
