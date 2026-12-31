import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";

import { productSalesQueries, type ProductSalesSummary } from "@/lib/api";
import { foldSearchText, matchesTokens, searchTokens } from "@/lib/arabic-search";
import { riyadhBounds } from "@/lib/dates";
import { formatAmount, formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { productSalesHref } from "@/lib/refs";
import { AppLink } from "@/components/ui/app-link";
import { DataTable, type Column } from "@/components/ui/data-table";
import { ErrorAlert, PageHead } from "@/components/ui/kit";
import { SearchBox } from "@/components/ui/paged-list";
import { SearchSelect } from "@/components/ui/search-select";
import { SalesPeriodFilter, useSalesPeriod } from "../components/sales-period";
import { LiveKpis } from "../live/sales-stats";
import { typeLabel } from "./labels";

const SHOWN = 50;
const hasActivity = ({ stats }: ProductSalesSummary) => stats.seats_sold + stats.refunded_seats + stats.net_usd + stats.tried + stats.saved + stats.waiting > 0;

/** «مبيعات المنتجات»: find any product, and open everything about its sales. */
export default function ProductSalesListPage() {
  const t = useT();
  const [period, setPeriod] = useSalesPeriod();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [all, setAll] = useState(false);
  const list = useQuery(productSalesQueries.list(riyadhBounds(period)));
  const products = list.data?.products ?? [];
  const type = params.get("type") ?? "";
  const setType = (next: string) => setParams((current) => {
    const changed = new URLSearchParams(current);
    if (next) changed.set("type", next); else changed.delete("type");
    return changed;
  }, { replace: true });

  // Without a search only the products something happened to; a search looks through every one of them.
  const tokens = searchTokens(search);
  const found = products.filter((row) => (!type || row.product_type === type) && (tokens.length ? matchesTokens(foldSearchText(`${row.title} ${row.title_en ?? ""} ${row.slug}`), tokens) : hasActivity(row)));
  const rows = all ? found : found.slice(0, SHOWN);
  const types = [...new Set(products.map((row) => row.product_type))];
  const n = formatNumber;
  // The chosen period goes along to the product's page.
  const keep = params.get("period") ? `?period=${params.get("period")}` : period ? `?from=${period.from}&to=${period.to}` : "";

  const columns: Column<ProductSalesSummary>[] = [
    {
      key: "product",
      header: t("المنتج", "Product"),
      exportValue: (row) => row.title,
      cell: (row) => (
        <span className="block min-w-40">
          <AppLink className="ma-link ma-cell-main block" to={productSalesHref(row.product_id) + keep}><bdi>{row.title}</bdi></AppLink>
          <span className="ma-cell-sub block">{t(typeLabel(row.product_type).ar, typeLabel(row.product_type).en)}{row.status === "published" ? null : <> · {t("غير منشور", "Not published")}</>}</span>
        </span>
      ),
    },
    { key: "net", header: t("صافي المبيعات", "Net sales"), align: "end", sortable: true, sortValue: (row) => row.stats.net_usd, exportKind: "money", exportCurrency: () => "USD", cell: (row) => <span className="ma-num">{formatAmount(row.stats.net_usd)}</span> },
    {
      key: "sold",
      header: t("مرات البيع", "Units sold"),
      align: "end",
      sortable: true,
      sortValue: (row) => row.stats.seats_sold,
      cell: (row) => <span className="block"><span className="ma-num">{n(row.stats.seats_sold)}</span>{row.stats.given_seats ? <span className="ma-cell-sub block whitespace-nowrap">{t(`${n(row.stats.given_seats)} دون مقابل`, `${n(row.stats.given_seats)} free`)}</span> : null}</span>,
    },
    {
      key: "tried",
      header: t("لم يكملوا الدفع", "Didn't finish"),
      align: "end",
      sortable: true,
      sortValue: (row) => row.stats.tried,
      cell: (row) => <span className="block"><span className="ma-num">{n(row.stats.tried)}</span>{row.stats.completion_percent != null ? <span className="ma-cell-sub block whitespace-nowrap">{t(`أكمل ${n(row.stats.completion_percent)}%`, `${n(row.stats.completion_percent)}% finished`)}</span> : null}</span>,
    },
    { key: "saved", header: t("في السلة أو المفضلة", "In a cart or wishlist"), align: "end", sortable: true, sortValue: (row) => row.stats.saved, cell: (row) => <span className="ma-num">{n(row.stats.saved)}</span> },
    { key: "waiting", header: t("ينتظرون", "Waiting"), align: "end", sortable: true, sortValue: (row) => row.stats.waiting, cell: (row) => <span className="ma-num">{n(row.stats.waiting)}</span> },
  ];

  return (
    <>
      <PageHead
        title={t("مبيعات المنتجات", "Product sales")}
        sub={t("ابحث عن أي دورة أو دبلوم أو باقة أو اشتراك، وافتحه لترى طلباته ومدفوعاته وزياراته ومن وضعه في السلة أو المفضلة.", "Find any course, diploma, package or subscription, and open it to see its orders, payments, visits and who put it in a cart or wishlist.")}
        actions={<SalesPeriodFilter label={t("اليوم", "Today")} value={period} onChange={setPeriod} />}
      />
      <ErrorAlert error={list.error} title={t("تعذّر تحميل المبيعات", "Couldn't load the sales")} />
      <LiveKpis stats={list.data?.stats} live={false} />
      <div className="ma-section-gap">
        <DataTable
          rows={rows}
          columns={columns}
          loading={list.isLoading}
          showColumnToggle={false}
          toolbar={
            <>
              <SearchBox placeholder={t("ابحث باسم المنتج", "Search by product name")} value={search} onChange={setSearch} />
              <SearchSelect label={t("النوع", "Type")} value={type} onChange={setType} placeholder={t("كل الأنواع", "All types")} options={[{ value: "", label: t("كل الأنواع", "All types") }, ...types.map((value) => ({ value, label: t(typeLabel(value).ar, typeLabel(value).en) }))]} />
            </>
          }
          empty={tokens.length ? t("لا منتج بهذا الاسم.", "No product has this name.") : t("لا مبيعات ولا محاولات شراء هنا في هذه الفترة. ابحث بالاسم لفتح أي منتج.", "No sales or tries here in this period. Search by name to open any product.")}
          footer={found.length > SHOWN ? (
            <button type="button" className="ma-link" onClick={() => setAll(!all)}>{all ? t(`عرض أول ${n(SHOWN)} فقط`, `Show the first ${n(SHOWN)} only`) : t(`عرض الكل (${n(found.length)})`, `Show all (${n(found.length)})`)}</button>
          ) : undefined}
          exportConfig={{ filename: "product-sales", title: t("مبيعات المنتجات", "Product sales"), fetchAll: async (max) => ({ items: found.slice(0, max), truncated: found.length > max }), total: found.length, extraColumns: [
            { key: "type", header: t("النوع", "Type"), value: (row) => t(typeLabel(row.product_type).ar, typeLabel(row.product_type).en) },
            { key: "refunds", header: t("المبلغ المسترد", "Refunded"), kind: "money", value: (row) => row.stats.refunds_usd, currency: () => "USD" },
          ] }}
        />
      </div>
      <p className="ma-help">{t("المبالغ بالدولار بعد الكوبونات والاستردادات، من طلبات المتجر الجديد فقط. الدورة المباعة داخل باقة تُحسب للباقة.", "Amounts are in dollars after coupons and refunds, from the new store's orders only. A course sold inside a package counts for the package.")}</p>
    </>
  );
}
