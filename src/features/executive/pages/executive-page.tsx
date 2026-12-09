import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useLocation, useSearchParams } from "react-router-dom";

import { Alert, ErrorAlert, Loading, PageHead } from "@/components/ui/kit";
import { executiveQueries, type KpiPeriod, type KpiValue } from "@/lib/api/agents/executive";
import { ApiError } from "@/lib/api/client";
import { useLang, useT } from "@/lib/i18n";
import { CeoChat } from "../components/ceo-chat";
import { ExecTabs, type ExecTab } from "../components/exec-tabs";
import { DepartmentsCard } from "../components/departments";
import { KpiBoard } from "../components/kpi-board";
import { KpiChangeChart } from "../components/kpi-charts";
import { CyclesCard } from "../components/cycles";
import { MemoryCard } from "../components/memory";
import { InvestigationsCard, ReportsCard } from "../components/missions";
import { AlertsCard, MessagesCard } from "../components/org-feed";
import { PerformanceCard } from "../components/performance";
import { StrategyBoard } from "../components/strategy-board";
import { TrendCards } from "../components/trend-cards";

const TABS = ["overview", "ceo", "strategy", "operations", "performance", "memory"] as const;
type TabKey = (typeof TABS)[number];
const isTab = (value: string | null): value is TabKey => TABS.includes(value as TabKey);
/** Old links (the inbox points at #reports) still land on the right tab. */
const HASH_TABS: Record<string, TabKey> = { "#reports": "operations", "#strategy": "strategy", "#performance": "performance" };

/**
 * The Executive room: company KPIs, the CEO agent, and the strategy it proposes for approval.
 * Sections are tabs (`?tab=`); reports stay here and in the admin inbox.
 * Access: `admin:ai:executive` (granted in IAM).
 */
export default function ExecutivePage() {
  const t = useT();
  const locale = useLang() === "ar" ? "ar" : "en";
  const { hash } = useLocation();
  const [params, setParams] = useSearchParams();
  const fromUrl = params.get("tab");
  const tab: TabKey = isTab(fromUrl) ? fromUrl : (HASH_TABS[hash] ?? "overview");
  const [period, setPeriod] = useState<KpiPeriod>("30d");
  const chart = useQuery(executiveQueries.org(locale));
  const kpis = useQuery({ ...executiveQueries.kpis(period, locale), enabled: chart.isSuccess });
  const alerts = useQuery({ ...executiveQueries.alerts(), enabled: chart.isSuccess });
  const strategies = useQuery({ ...executiveQueries.strategies(), enabled: chart.isSuccess });

  const metrics = useMemo(
    () => new Map<string, KpiValue>((kpis.data?.values ?? []).map((value) => [value.metric, value])),
    [kpis.data],
  );
  const currency = kpis.data?.currency ?? "USD";
  const drafts = (strategies.data ?? []).filter((strategy) => strategy.status === "draft").length;

  const tabs: ExecTab<TabKey>[] = [
    { key: "overview", label: t("نظرة عامة", "Overview"), icon: "chart" },
    { key: "ceo", label: t("الرئيس التنفيذي", "CEO"), icon: "sparkle" },
    { key: "strategy", label: t("الاستراتيجية", "Strategy"), icon: "layers", badge: drafts },
    { key: "operations", label: t("التشغيل", "Operations"), icon: "refresh" },
    { key: "performance", label: t("الأداء", "Performance"), icon: "award" },
    { key: "memory", label: t("الذاكرة والتنبيهات", "Memory & alerts"), icon: "bell", badge: alerts.data?.alerts.length },
  ];

  function select(next: TabKey) {
    setParams(
      (current) => {
        const copy = new URLSearchParams(current);
        if (next === "overview") copy.delete("tab");
        else copy.set("tab", next);
        return copy;
      },
      { replace: true },
    );
  }

  return (
    <div className="ma-exec">
      <PageHead
        title={t("الغرفة التنفيذية", "Executive room")}
        sub={t(
          "مؤشرات الشركة من محرك المؤشرات، والرئيس التنفيذي (وكيل) يحلّل ويقترح. القرار لكم.",
          "Company KPIs from the KPI engine; the CEO agent analyses and proposes. You decide.",
        )}
      />
      {chart.isLoading ? <Loading /> : null}
      {chart.error ? (
        chart.error instanceof ApiError && chart.error.status === 404 ? (
          <Alert kind="info" title={t("الغرفة التنفيذية غير مفعّلة", "The Executive room is switched off")}>
            {t("فعّلها على الخادم (ADMIN_ORG_ENABLED) ثم أعد تحميل الصفحة.", "Enable it on the API (ADMIN_ORG_ENABLED), then reload.")}
          </Alert>
        ) : (
          <ErrorAlert error={chart.error} />
        )
      ) : null}
      {chart.data ? (
        <>
          <ExecTabs tabs={tabs} active={tab} onChange={select} label={t("أقسام الغرفة التنفيذية", "Executive room sections")} />
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={tab}
              role="tabpanel"
              id={`exec-panel-${tab}`}
              aria-labelledby={`exec-tab-${tab}`}
              className="ma-exec__panel"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18 }}
            >
              {tab === "overview" ? (
                <>
                  <TrendCards />
                  <DepartmentsCard chart={chart.data} />
                  <KpiBoard chart={chart.data} period={period} onPeriod={setPeriod} />
                  {kpis.data ? <KpiChangeChart values={kpis.data.values} currency={currency} period={period} /> : null}
                </>
              ) : null}
              {tab === "ceo" ? <CeoChat chart={chart.data} /> : null}
              {tab === "strategy" ? <StrategyBoard chart={chart.data} metrics={metrics} currency={currency} /> : null}
              {tab === "operations" ? (
                <>
                  <CyclesCard chart={chart.data} />
                  <div className="ma-exec__grid ma-exec__grid--feed" id="reports">
                    <ReportsCard chart={chart.data} />
                    <InvestigationsCard chart={chart.data} />
                  </div>
                </>
              ) : null}
              {tab === "performance" ? <PerformanceCard chart={chart.data} /> : null}
              {tab === "memory" ? (
                <>
                  <div className="ma-exec__grid ma-exec__grid--feed">
                    <AlertsCard metrics={metrics} currency={currency} />
                    <MemoryCard chart={chart.data} />
                  </div>
                  <MessagesCard chart={chart.data} />
                </>
              ) : null}
            </motion.div>
          </AnimatePresence>
        </>
      ) : null}
    </div>
  );
}
