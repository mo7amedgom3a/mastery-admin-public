import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";

import { liveSalesQueries, type LiveCohortSummary, type LiveDiplomaSales } from "@/lib/api";
import { apiDate, riyadhBounds } from "@/lib/dates";
import { badgeLabel, dateValue } from "@/lib/export/columns";
import { formatAmount, formatDate, formatNumber } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { cohortSalesHref, productSalesHref } from "@/lib/refs";
import { AppLink } from "@/components/ui/app-link";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Badge, Bars, Button, Card, Empty, ErrorAlert, Loading, PageHead } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { CohortStatusBadge, cohortStatusBadge } from "@/features/learning/product-detail/components/cohort-enrollment";
import { NewCohortForm } from "@/features/learning/product-detail/components/cohort-forms";
import { SalesPeriodFilter, useSalesPeriod } from "../components/sales-period";
import { LiveKpis, LiveSalesChart } from "./sales-stats";

/** «الدبلومات المباشرة»: what each live diploma and each of its cohorts sold, and who is still to be won. */
export default function LiveDiplomaSalesPage() {
  const t = useT();
  const [period, setPeriod] = useSalesPeriod();
  const overview = useQuery(liveSalesQueries.overview(riyadhBounds(period)));
  const data = overview.data;
  const earning = (data?.diplomas ?? []).filter((item) => item.stats.net_usd > 0);

  return (
    <>
      <PageHead
        title={t("الدبلومات المباشرة", "Live diplomas")}
        sub={t("مبيعات كل دبلوم وكل دفعة، ومن اشترى ومن ينتظر ومن لم يكمل الدفع. افتح أي دفعة لترى عملاءها وتديرها.", "Sales of every diploma and cohort: who bought, who waits and who didn't finish paying. Open a cohort to see its customers and manage it.")}
        actions={<SalesPeriodFilter label={t("اليوم", "Today")} value={period} onChange={setPeriod} />}
      />
      <ErrorAlert error={overview.error} title={t("تعذّر تحميل مبيعات الدبلومات", "Couldn't load the diplomas' sales")} />
      {overview.isLoading ? <Loading /> : null}
      {data ? (
        <>
          <LiveKpis stats={data.stats} />
          <div className={earning.length > 1 ? "ma-cols ma-cols--main-side ma-section-gap" : "ma-section-gap"}>
            <LiveSalesChart days={data.days} />
            {earning.length > 1 ? (
              <Card title={t("صافي المبيعات حسب الدبلوم", "Net sales by diploma")}>
                <Bars rows={earning.map((item) => ({ label: <bdi>{item.title}</bdi>, value: item.stats.net_usd }))} fmt={(value) => formatAmount(value)} />
              </Card>
            ) : null}
          </div>
          <p className="ma-help ma-section-gap">
            {t("المبالغ بالدولار من طلبات المتجر الجديد فقط. الدفعات التي بيعت على النظام القديم يظهر عدد طلابها دون مبيعات.", "Amounts are in dollars and come from the new store's orders only. Cohorts sold on the old system show their students, without sales.")}
          </p>
          {data.diplomas.map((item) => <DiplomaCard key={item.product_id} diploma={item} />)}
          {data.diplomas.length ? null : <Empty text={t("لا دبلومات مباشرة بعد.", "No live diplomas yet.")} />}
        </>
      ) : null}
    </>
  );
}

/** Over, with nothing sold in the new store: kept out of the way. */
const isPast = (cohort: LiveCohortSummary) => (cohort.status === "ended" || apiDate(cohort.ends_at) < new Date()) && cohort.status !== "open" && cohort.stats.seats_sold === 0;

function DiplomaCard({ diploma }: { diploma: LiveDiplomaSales }) {
  const t = useT();
  const lang = useLang();
  const navigate = useNavigate();
  const canManage = useCan("liveDiplomas.update");
  const [all, setAll] = useState(false);
  const [adding, setAdding] = useState(false);
  const past = diploma.cohorts.filter(isPast);
  const { stats } = diploma;
  const n = formatNumber;

  const priceOf = (row: LiveCohortSummary) => row.price_usd ?? diploma.price_usd;

  const columns: Column<LiveCohortSummary>[] = [
    {
      key: "cohort",
      header: t("الدفعة", "Cohort"),
      exportValue: (row) => row.cohort_number,
      cell: (row) => (
        <span className="block min-w-28">
          <AppLink className="ma-link ma-cell-main block" to={cohortSalesHref(row.cohort_id)}>{t(`الدفعة ${row.cohort_number}`, `Cohort ${row.cohort_number}`)}</AppLink>
          {row.title ? <span className="ma-cell-sub block"><bdi>{row.title}</bdi></span> : null}
          {priceOf(row) == null ? null : <span className="ma-cell-sub block">{t("السعر", "Price")} <bdi>{formatAmount(priceOf(row)!)}</bdi></span>}
        </span>
      ),
    },
    { key: "status", header: t("الحالة", "Status"), exportValue: (row) => badgeLabel(cohortStatusBadge(row), lang), cell: (row) => <CohortStatusBadge cohort={row} /> },
    {
      key: "dates",
      header: t("تبدأ", "Starts"),
      sortable: true,
      sortValue: (row) => row.starts_at,
      exportKind: "date",
      exportValue: (row) => dateValue(row.starts_at),
      cell: (row) => (
        <span className="block whitespace-nowrap">
          {formatDate(row.starts_at)}
          {row.dates_confirmed ? null : <span className="ma-cell-sub block">{t("موعد متوقع", "expected")}</span>}
        </span>
      ),
    },
    {
      key: "seats",
      header: t("مقاعد مباعة", "Seats sold"),
      align: "end",
      sortable: true,
      sortValue: (row) => row.stats.seats_sold,
      cell: (row) => (
        <span className="block">
          <span className="ma-num">{n(row.stats.seats_sold)}</span>
          {row.seat_capacity == null ? null : <span className="ma-cell-sub block whitespace-nowrap">{t(`محجوز ${n(row.seats_taken)} من ${n(row.seat_capacity)}`, `${n(row.seats_taken)} of ${n(row.seat_capacity)} taken`)}</span>}
        </span>
      ),
    },
    { key: "net", header: t("صافي المبيعات", "Net sales"), align: "end", sortable: true, sortValue: (row) => row.stats.net_usd, exportKind: "money", exportCurrency: () => "USD", exportValue: (row) => row.stats.net_usd, cell: (row) => <span className="ma-num">{formatAmount(row.stats.net_usd)}</span> },
    {
      key: "tried",
      header: t("لم يكملوا الدفع", "Didn't finish"),
      align: "end",
      sortable: true,
      sortValue: (row) => row.stats.tried,
      cell: (row) => (
        <span className="block">
          <span className="ma-num">{n(row.stats.tried)}</span>
          {row.stats.completion_percent != null ? <span className="ma-cell-sub block whitespace-nowrap">{t(`أكمل ${n(row.stats.completion_percent)}%`, `${n(row.stats.completion_percent)}% finished`)}</span> : null}
        </span>
      ),
    },
    { key: "waiting", header: t("ينتظرون", "Waiting"), align: "end", sortable: true, sortValue: (row) => row.stats.waiting, cell: (row) => <span className="ma-num">{n(row.stats.waiting)}</span> },
  ];

  return (
    <Card
      className="ma-section-gap"
      title={<><AppLink className="ma-link ma-link--plain" to={productSalesHref(diploma.product_id)}><bdi>{diploma.title}</bdi></AppLink>{diploma.status === "published" ? null : <> <Badge def={{ label: { ar: "غير منشور", en: "Not published" }, tone: "neutral" }} /></>}</>}
      actions={canManage ? <Button sm icon="plus" label={t("إضافة دفعة", "Add a cohort")} onClick={() => setAdding(true)} /> : null}
    >
      <p className="ma-live-facts">
        <span>{t("صافي المبيعات", "Net sales")} <b><bdi>{formatAmount(stats.net_usd)}</bdi></b></span>
        <span>{t("مقاعد مباعة", "Seats sold")} <b>{n(stats.seats_sold)}</b></span>
        {stats.average_usd == null ? null : <span>{t("متوسط المقعد", "Average seat")} <b><bdi>{formatAmount(stats.average_usd)}</bdi></b></span>}
        <span>{t("لم يكملوا الدفع", "Didn't finish paying")} <b>{n(stats.tried)}</b></span>
        <span>{t("ينتظرون", "Waiting")} <b>{n(stats.waiting)}</b></span>
        <span>{t("في السلة أو المفضلة", "In a cart or wishlist")} <b>{n(stats.saved)}</b></span>
        {diploma.imported_students ? <span>{t("طلاب من النظام القديم", "Students from the old system")} <b>{n(diploma.imported_students)}</b></span> : null}
      </p>
      <DataTable
        rows={all ? diploma.cohorts : diploma.cohorts.filter((cohort) => !isPast(cohort))}
        columns={columns}
        showColumnToggle={false}
        empty={past.length ? t("لا دفعات حالية أو قادمة.", "No current or coming cohorts.") : t("لا دفعات بعد.", "No cohorts yet.")}
        exportConfig={{ filename: `live-${diploma.slug}`, title: diploma.title, extraColumns: [{ key: "price", header: t("السعر", "Price"), kind: "money", value: priceOf, currency: () => "USD" }] }}
      />
      {past.length ? <Button sm kind="ghost" label={all ? t("إخفاء الدفعات السابقة", "Hide past cohorts") : t(`عرض الدفعات السابقة (${n(past.length)})`, `Show past cohorts (${n(past.length)})`)} aria-expanded={all} onClick={() => setAll(!all)} /> : null}
      <Modal open={adding} onOpenChange={setAdding} size="lg" title={t(`دفعة جديدة: ${diploma.title}`, `New cohort: ${diploma.title}`)}>
        <p className="ma-help">{t("تُضاف كمسودة بنسخة من صفحة الدبلوم الحالية، ولا يراها العملاء حتى تنشرها.", "It is added as a draft with a copy of the diploma's current page. Customers don't see it until you publish it.")}</p>
        <NewCohortForm slug={diploma.slug} nextNumber={Math.max(0, ...diploma.cohorts.map((cohort) => cohort.cohort_number)) + 1} onCreated={(cohort) => navigate(cohortSalesHref(cohort.cohort_id))} />
      </Modal>
    </Card>
  );
}
