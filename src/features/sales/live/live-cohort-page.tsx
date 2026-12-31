import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams, useSearchParams } from "react-router-dom";

import { liveSalesQueries, type LiveCohortSales } from "@/lib/api";
import { formatAmount, formatDate, formatDateTime, formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { cohortStudioHref, productHref, productSalesHref } from "@/lib/refs";
import { AppLink } from "@/components/ui/app-link";
import { Alert, Button, Card, Dl, ErrorAlert, Loading, PageHead } from "@/components/ui/kit";
import { CohortStatusBadge, EnrollmentActions } from "@/features/learning/product-detail/components/cohort-enrollment";
import { CohortEditor } from "@/features/learning/product-detail/components/cohort-forms";
import { CohortMessageButton } from "@/features/whatsapp/components/cohort-message";
import { storefrontUrl } from "@/features/learning/labs/model";
import { Breakdown, Buyers, Saved, Unfinished, WaitingList } from "./cohort-people";
import { LiveKpis, LiveSalesChart } from "./sales-stats";

type Tab = "buyers" | "unfinished" | "waiting" | "saved" | "manage";

/** One live cohort as the sales team needs it: its money, its customers, who to call next, and its registration. */
export default function LiveCohortSalesPage() {
  const t = useT();
  const { cohortId = "" } = useParams();
  const cohort = useQuery(liveSalesQueries.cohort(cohortId));
  const back = { href: "/sales/live-diplomas", label: t("الدبلومات المباشرة", "Live diplomas") };
  if (cohort.data) return <Cohort key={cohortId} data={cohort.data} back={back} />;
  return (
    <>
      <PageHead back={back} title={t("الدفعة", "Cohort")} />
      {cohort.isLoading ? <Loading /> : <ErrorAlert error={cohort.error} title={t("تعذّر تحميل الدفعة", "Couldn't load the cohort")} />}
    </>
  );
}

function Cohort({ data, back }: { data: LiveCohortSales; back: { href: string; label: string } }) {
  const t = useT();
  const canManage = useCan("liveDiplomas.update");
  const [params, setParams] = useSearchParams();
  const { cohort, stats } = data;
  const n = formatNumber;
  const of = { file: `cohort-${cohort.cohort_number}`, title: t(`الدفعة ${cohort.cohort_number}: ${data.title}`, `cohort ${cohort.cohort_number}: ${data.title}`) };

  const tabs: { id: Tab; label: string }[] = [
    { id: "buyers", label: `${t("المشترون", "Buyers")} (${n(new Set(data.sales.map((row) => row.customer_id)).size)})` },
    { id: "unfinished", label: `${t("لم يكملوا الدفع", "Didn't finish paying")} (${n(data.attempts.length)})` },
    { id: "waiting", label: `${t("قائمة الانتظار", "Waiting list")} (${n(stats.waiting)})` },
    { id: "saved", label: `${t("السلة والمفضلة", "Cart & wishlist")} (${n(data.saved.length)})` },
    ...(canManage ? [{ id: "manage" as const, label: t("إدارة الدفعة", "Manage the cohort") }] : []),
  ];
  const tab = tabs.find((item) => item.id === params.get("tab"))?.id ?? "buyers";
  const open = (id: Tab) => setParams({ tab: id }, { replace: true, preventScrollReset: true });

  const dates = `${formatDate(cohort.starts_at)} → ${formatDate(cohort.ends_at)}`;
  const onSite = data.published && cohort.status !== "draft";

  return (
    <>
      <PageHead
        back={back}
        title={<bdi>{data.title}</bdi>}
        status={<CohortStatusBadge cohort={cohort} />}
        sub={t(`الدفعة ${cohort.cohort_number}`, `Cohort ${cohort.cohort_number}`)}
        actions={
          <>
            {onSite ? <Button icon="link" label={t("صفحة البيع", "Sales page")} href={storefrontUrl(`/live/${data.slug}/${cohort.cohort_number}`)} target="_blank" rel="noopener noreferrer" /> : null}
            {canManage ? <EnrollmentActions slug={data.slug} cohort={cohort} published={data.published} waiting={stats.waiting} onEdit={() => open("manage")} /> : null}
          </>
        }
      />
      {stats.awaiting_course_seats ? (
        <Alert kind="warning" title={t(`${n(stats.awaiting_course_seats)} من المقاعد المدفوعة بانتظار دورة LMS`, `${n(stats.awaiting_course_seats)} paid seats wait for the LMS course`)}>
          {t("تواصل معهم على واتساب قبل البداية. يُسجَّلون تلقائيًا عند ربط الدورة من «إدارة الدفعة».", "Write to them on WhatsApp before it starts. They are enrolled by themselves once the course is linked under “Manage the cohort”.")}
        </Alert>
      ) : null}
      <div className="ma-section-gap"><LiveKpis stats={stats} /></div>

      <div className="ma-cols ma-cols--main-side ma-section-gap">
        <div className="ma-stack">
          <LiveSalesChart days={data.days} />
          <Breakdown sales={data.sales} attempts={data.attempts} />
        </div>
        <Card title={t("بيانات الدفعة", "About the cohort")}>
          <Dl rows={[
            [cohort.dates_confirmed ? t("الموعد", "Dates") : t("الموعد المتوقع (لا يراه العملاء)", "Expected dates (hidden from customers)"), <bdi key="dates" dir="ltr">{dates}</bdi>],
            [t("السعر", "Price"), <bdi key="price">{cohort.price_usd == null ? "—" : formatAmount(Number(cohort.price_usd))}</bdi>],
            [t("المقاعد المحجوزة", "Seats taken"), cohort.seat_capacity == null ? t(`${n(cohort.seats_taken)} (بلا حد)`, `${n(cohort.seats_taken)} (no limit)`) : t(`${n(cohort.seats_taken)} من ${n(cohort.seat_capacity)}`, `${n(cohort.seats_taken)} of ${n(cohort.seat_capacity)}`)],
            ...(cohort.enrollment_opens_at ? [[t("يفتح التسجيل", "Registration opens"), formatDateTime(cohort.enrollment_opens_at)] as [string, string]] : []),
            [t("يغلق التسجيل", "Registration closes"), cohort.enrollment_closes_at ? formatDateTime(cohort.enrollment_closes_at) : t("حتى تغلقه بنفسك", "When you close it")],
            [t("دورة LMS", "LMS course"), cohort.lms_reference_id ? <bdi key="lms">{cohort.lms_reference_id}</bdi> : t("غير مرتبطة بعد", "Not linked yet")],
            ...(canManage ? [[t("الدبلوم", "Diploma"), <AppLink key="product" className="ma-link" to={productHref(data.product_ref)}>{t("فتح في الكتالوج", "Open in the catalog")}</AppLink>] as [string, ReactNode]] : []),
            [t("كل الدفعات", "All cohorts"), <AppLink key="sales" className="ma-link" to={productSalesHref(data.product_id)}>{t("مبيعات الدبلوم كاملًا", "The whole diploma's sales")}</AppLink>],
            ...(canManage ? [[t("محتوى الصفحة", "Page content"), <AppLink key="studio" className="ma-link" to={cohortStudioHref(data.product_ref, cohort.cohort_id)}>{t("فتح الاستوديو", "Open the studio")}</AppLink>] as [string, ReactNode]] : []),
          ]} />
        </Card>
      </div>

      <div className="ma-pagetabs ma-pagetabs--wrap ma-section-gap" role="tablist" aria-label={t("أقسام الدفعة", "Cohort sections")}>
        {tabs.map(({ id, label }) => (
          <button key={id} type="button" role="tab" id={`cohort-tab-${id}`} aria-selected={tab === id} aria-controls="cohort-panel" onClick={() => open(id)}>{label}</button>
        ))}
      </div>
      <div id="cohort-panel" role="tabpanel" aria-labelledby={`cohort-tab-${tab}`}>
        {tab === "buyers" ? <Buyers sales={data.sales} of={of} toolbar={<CohortMessageButton cohortId={cohort.cohort_id} disabled={!stats.seats_sold} />} /> : null}
        {tab === "unfinished" ? <Unfinished attempts={data.attempts} of={of} /> : null}
        {tab === "waiting" ? <WaitingList rows={data.waitlist} slug={data.slug} cohort={cohort} of={of} /> : null}
        {tab === "saved" ? <Saved saved={data.saved} of={of} /> : null}
        {tab === "manage" ? <CohortEditor key={[cohort.starts_at, cohort.ends_at, cohort.seat_capacity, cohort.status, cohort.enrollment_closes_at, cohort.lms_reference_id, cohort.dates_confirmed].join()} slug={data.slug} cohort={cohort} /> : null}
      </div>
    </>
  );
}
