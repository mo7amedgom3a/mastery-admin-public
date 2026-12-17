import { useQuery } from "@tanstack/react-query";

import { aiPointsQueries } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { DateRange, ErrorAlert, Loading, PageHead, PageTabs } from "@/components/ui/kit";
import { PageState } from "@/components/ui/primitives";

import { AiBillingChecksCard, AiBillingProblems } from "../components/ai-billing-checks";
import { AiBillingReport } from "../components/ai-billing-report";
import { AiBillingSimulator } from "../components/ai-billing-simulator";
import { useStatsWindow } from "../lib";
import { studyUsageTabs, USAGE_PATH } from "../study-usage";

/** What «ماستري الذكي» costs against its points and sales, a simulator, and the daily check (`/admin/ai-points/*`). */
export default function StudyBillingPage() {
  const t = useT();
  const seesStudents = useCan("customers.read");
  const { from, to, setFrom, setTo } = useStatsWindow(30);
  const report = useQuery(aiPointsQueries.report({ start: from, end: to }));
  const checks = useQuery(aiPointsQueries.checks());
  return (
    <>
      <PageHead
        title={t("استخدام ماستري الذكي", "Study agent usage")}
        sub={t("كم يكلّف، وكم تغطي النقاط والحزم والباقات من هذه التكلفة.", "What it costs, and how much of that points, packs and plans cover.")}
        actions={<DateRange from={from} to={to} onFrom={setFrom} onTo={setTo} />}
      />
      <PageTabs base={USAGE_PATH} list={studyUsageTabs(t)} active="billing" />
      {checks.data ? <AiBillingProblems data={checks.data} /> : null}
      <PageState error={report.error}>
        {report.data ? <AiBillingReport report={report.data} /> : <Loading />}
      </PageState>
      <AiBillingSimulator />
      <ErrorAlert error={checks.error} title={t("تعذّر تحميل الفحص اليومي", "Couldn't load the daily check")} />
      {checks.data ? <AiBillingChecksCard data={checks.data} seesStudents={seesStudents} /> : null}
    </>
  );
}
