import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useParams, useSearchParams } from "react-router-dom";

import { liveSalesQueries, productQueries, productSalesQueries, type LiveCohortSummary, type ProductSales } from "@/lib/api";
import { badgeLabel, dateValue } from "@/lib/export/columns";
import { formatAmount, formatDate, formatNumber } from "@/lib/format";
import { riyadhBounds } from "@/lib/dates";
import { useLang, useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { cohortSalesHref, productHref } from "@/lib/refs";
import { AppLink } from "@/components/ui/app-link";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Alert, Badge, Button, ErrorAlert, Loading, PageHead } from "@/components/ui/kit";
import { SearchSelect } from "@/components/ui/search-select";
import { CohortStatusBadge, cohortStatusBadge } from "@/features/learning/product-detail/components/cohort-enrollment";
import { SalesPeriodFilter, useSalesPeriod } from "../components/sales-period";
import { Breakdown, Buyers, Unfinished, WaitingList } from "../live/cohort-people";
import { LiveKpis, LiveSalesChart } from "../live/sales-stats";
import { BuyingPath } from "./buying-path";
import { typeLabel } from "./labels";
import { Interest, ProductOrders } from "./product-people";

/** «مبيعات منتج»: one product from the first visit to the money, with everyone behind the numbers. */
export default function ProductSalesPage() {
  const t = useT();
  const { productId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const [period, setPeriod] = useSalesPeriod();
  const cohort = params.get("cohort") ?? "";
  // The numbers stay while another period or cohort loads; another product starts empty.
  const sales = useQuery({
    ...productSalesQueries.one(productId, { ...riyadhBounds(period), ...(cohort ? { cohort_id: cohort } : {}) }),
    placeholderData: (previous, query) => (query?.queryKey.includes(productId) ? keepPreviousData(previous) : undefined),
  });
  const { data } = sales;
  const set = (key: string, value: string) => setParams((current) => {
    const changed = new URLSearchParams(current);
    if (value) changed.set(key, value); else changed.delete(key);
    return changed;
  }, { replace: true, preventScrollReset: true });

  const back = { href: "/sales/products", label: t("مبيعات المنتجات", "Product sales") };
  const type = data ? typeLabel(data.product_type) : null;
  return (
    <>
      <PageHead
        back={back}
        title={data ? <bdi>{data.title}</bdi> : t("مبيعات منتج", "Product sales")}
        status={data && data.status !== "published" ? <Badge def={{ label: { ar: "غير منشور", en: "Not published" }, tone: "neutral" }} /> : null}
        sub={type ? <>{t(type.ar, type.en)}{data?.price != null ? <> · <bdi>{formatAmount(data.price, data.currency_code)}</bdi></> : null}</> : undefined}
        actions={
          <>
            {data?.is_live && data.cohorts.length ? (
              <SearchSelect
                label={t("الدفعة", "Cohort")}
                size="md"
                value={cohort}
                onChange={(value) => set("cohort", value)}
                placeholder={t("كل الدفعات", "All cohorts")}
                options={[{ value: "", label: t("كل الدفعات", "All cohorts") }, ...data.cohorts.map((row) => ({ value: row.cohort_id, label: t(`الدفعة ${row.cohort_number}`, `Cohort ${row.cohort_number}`), description: `${badgeText(row, t)} · ${formatDate(row.starts_at)}` }))]}
              />
            ) : null}
            <SalesPeriodFilter label={t("اليوم", "Today")} value={period} onChange={setPeriod} />
          </>
        }
      />
      {sales.error ? <ErrorAlert error={sales.error} title={t("تعذّر تحميل مبيعات المنتج", "Couldn't load the product's sales")} /> : null}
      {sales.error && cohort ? <Button label={t("عرض كل الدفعات", "Show all cohorts")} onClick={() => set("cohort", "")} /> : null}
      {sales.isLoading ? <Loading /> : null}
      {data && !sales.error ? <Body key={productId} data={data} period={period} tab={params.get("tab")} onTab={(tab) => set("tab", tab)} onCohort={(id) => set("cohort", id)} busy={sales.isPlaceholderData} /> : null}
    </>
  );
}

const badgeText = (row: LiveCohortSummary, t: (ar: string, en: string) => string) => {
  const { label } = cohortStatusBadge(row);
  return t(label.ar, label.en);
};

type Tab = "buyers" | "orders" | "unfinished" | "interest" | "waiting" | "cohorts";

function Body({ data, period, tab: asked, onTab, onCohort, busy }: { data: ProductSales; period: { from: string; to: string } | null; tab: string | null; onTab: (tab: Tab) => void; onCohort: (id: string) => void; busy: boolean }) {
  const t = useT();
  const n = formatNumber;
  // The learning section opens for those who manage something in it, not for everyone who may read the catalog.
  const canOpenCatalog = useCan("liveDiplomas.update");
  const { stats, is_live: live } = data;
  const chosen = data.cohorts.find((row) => row.cohort_id === data.cohort_id);
  const visits = useQuery(productQueries.behavior(data.product_ref, { bucket: "day", ...(period ? { start: period.from, end: period.to } : {}) }));
  // Who to e-mail depends on the cohort's own page, so it is asked for only on its waiting list.
  const cohort = useQuery({ ...liveSalesQueries.cohort(chosen?.cohort_id ?? ""), enabled: Boolean(chosen) && asked === "waiting" });

  const sales = data.orders.filter((row) => row.sold);
  const name = chosen ? t(`الدفعة ${chosen.cohort_number}: ${data.title}`, `cohort ${chosen.cohort_number}: ${data.title}`) : data.title;
  const of = { file: `${data.slug}${chosen ? `-cohort-${chosen.cohort_number}` : ""}`, title: name };
  const tabs: { id: Tab; label: string }[] = [
    { id: "buyers", label: `${t("المشترون", "Buyers")} (${n(new Set(sales.map((row) => row.customer_id)).size)})` },
    { id: "orders", label: `${t("الطلبات والمدفوعات", "Orders & payments")} (${n(data.orders.length)})` },
    { id: "unfinished", label: `${t("لم يكملوا الدفع", "Didn't finish paying")} (${n(data.attempts.length)})` },
    ...(data.product_type === "subscription" ? [] : [{ id: "interest" as const, label: `${t("السلة والمفضلة", "Cart & wishlist")} (${n(data.interest.length)})` }]),
    ...(live ? [{ id: "waiting" as const, label: `${t("قائمة الانتظار", "Waiting list")} (${n(stats.waiting)})` }] : []),
    ...(live && !chosen ? [{ id: "cohorts" as const, label: `${t("الدفعات", "Cohorts")} (${n(data.cohorts.length)})` }] : []),
  ];
  const tab = tabs.find((item) => item.id === asked)?.id ?? "buyers";

  return (
    <div aria-busy={busy}>
      <p className="ma-live-facts">
        {chosen ? <span><CohortStatusBadge cohort={chosen} /></span> : null}
        {visits.data && !chosen ? <span>{t("زيارات الصفحة", "Page views")} <b>{n(visits.data.views)}</b></span> : null}
        {visits.data && !chosen ? <span>{t("زوار", "Visitors")} <b>{n(visits.data.unique_viewers)}</b></span> : null}
        {chosen ? <AppLink className="ma-link" to={cohortSalesHref(chosen.cohort_id)}>{t(`فتح الدفعة ${chosen.cohort_number} وإدارتها`, `Open and manage cohort ${chosen.cohort_number}`)}</AppLink> : null}
        {data.product_type === "subscription" ? <AppLink className="ma-link" to="/subscriptions">{t("التجديدات والمشتركون في صفحة الاشتراكات", "Renewals and subscribers are on the subscriptions page")}</AppLink> : null}
        {canOpenCatalog ? <AppLink className="ma-link" to={productHref(data.product_ref)}>{t("فتح في الكتالوج", "Open in the catalog")}</AppLink> : null}
      </p>
      <LiveKpis stats={stats} live={live} />
      {visits.error ? <div className="ma-section-gap"><Alert kind="warning" title={t("تعذّر تحميل زيارات الصفحة، وبقية الأرقام كاملة.", "The page views couldn't be loaded; the other numbers are complete.")} /></div> : null}
      <div className="ma-cols ma-cols--main-side ma-section-gap">
        <div className="ma-stack">
          <LiveSalesChart days={data.days} live={live} views={chosen ? undefined : visits.data?.points?.map((point) => ({ day: point.period, views: point.views }))} />
          <Breakdown sales={sales} attempts={data.attempts} />
        </div>
        <BuyingPath data={data} visitors={visits.data?.unique_viewers} cohort={Boolean(chosen)} />
      </div>

      <div className="ma-pagetabs ma-pagetabs--wrap ma-section-gap" role="tablist" aria-label={t("أقسام المنتج", "Product sections")}>
        {tabs.map(({ id, label }) => (
          <button key={id} type="button" role="tab" id={`product-tab-${id}`} aria-selected={tab === id} aria-controls="product-panel" onClick={() => onTab(id)}>{label}</button>
        ))}
      </div>
      <div id="product-panel" role="tabpanel" aria-labelledby={`product-tab-${tab}`}>
        {tab === "buyers" ? <Buyers sales={sales} of={of} /> : null}
        {tab === "orders" ? <ProductOrders orders={data.orders} of={of} /> : null}
        {tab === "unfinished" ? <Unfinished attempts={data.attempts} of={of} /> : null}
        {tab === "interest" ? <Interest rows={data.interest} of={of} /> : null}
        {tab === "waiting" ? <WaitingList rows={data.waitlist ?? []} slug={data.slug} cohort={chosen ? cohort.data?.cohort : undefined} of={of} /> : null}
        {tab === "cohorts" ? <Cohorts data={data} onCohort={onCohort} /> : null}
      </div>
    </div>
  );
}

/** A live diploma's cohorts side by side; choosing one narrows the whole page to it. */
function Cohorts({ data, onCohort }: { data: ProductSales; onCohort: (id: string) => void }) {
  const t = useT();
  const lang = useLang();
  const n = formatNumber;
  const columns: Column<LiveCohortSummary>[] = [
    { key: "cohort", header: t("الدفعة", "Cohort"), sortable: true, sortValue: (row) => row.cohort_number, cell: (row) => <button type="button" className="ma-link whitespace-nowrap" onClick={() => onCohort(row.cohort_id)}>{t(`الدفعة ${row.cohort_number}`, `Cohort ${row.cohort_number}`)}</button> },
    { key: "status", header: t("الحالة", "Status"), exportValue: (row) => badgeLabel(cohortStatusBadge(row), lang), cell: (row) => <CohortStatusBadge cohort={row} /> },
    { key: "starts", header: t("تبدأ", "Starts"), sortable: true, sortValue: (row) => row.starts_at, exportKind: "date", exportValue: (row) => dateValue(row.starts_at), cell: (row) => <span className="whitespace-nowrap">{formatDate(row.starts_at)}</span> },
    { key: "seats", header: t("مقاعد مباعة", "Seats sold"), align: "end", sortable: true, sortValue: (row) => row.stats.seats_sold, cell: (row) => <span className="ma-num">{n(row.stats.seats_sold)}</span> },
    { key: "net", header: t("صافي المبيعات", "Net sales"), align: "end", sortable: true, sortValue: (row) => row.stats.net_usd, exportKind: "money", exportCurrency: () => "USD", cell: (row) => <span className="ma-num">{formatAmount(row.stats.net_usd)}</span> },
    { key: "tried", header: t("لم يكملوا الدفع", "Didn't finish"), align: "end", sortable: true, sortValue: (row) => row.stats.tried, cell: (row) => <span className="ma-num">{n(row.stats.tried)}</span> },
    { key: "waiting", header: t("ينتظرون", "Waiting"), align: "end", sortable: true, sortValue: (row) => row.stats.waiting, cell: (row) => <span className="ma-num">{n(row.stats.waiting)}</span> },
  ];
  return <DataTable rows={data.cohorts} columns={columns} showColumnToggle={false} empty={t("لا دفعات بعد.", "No cohorts yet.")} exportConfig={{ filename: `${data.slug}-cohorts`, title: t(`الدفعات، ${data.title}`, `Cohorts, ${data.title}`) }} />;
}
