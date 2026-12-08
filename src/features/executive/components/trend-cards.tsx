import type { CSSProperties } from "react";
import { useQuery } from "@tanstack/react-query";

import { ErrorAlert, Loading } from "@/components/ui/kit";
import { MetricCard, type MetricCardLabels, type MetricPoint } from "@/components/ui/metric-card";
import { executiveQueries, type KpiSeries } from "@/lib/api/agents/executive";
import { useLang, useT } from "@/lib/i18n";
import { agentColor } from "@/features/agents/agent-theme";

/**
 * Daily trend of the headline KPIs: one Kokonut MetricCard per metric, each line in its
 * department's colour. The backend sends 180 days (90 + the 90 before), so every period
 * (7/30/90) has a previous period to compare with.
 */
export function TrendCards() {
  const t = useT();
  const lang = useLang();
  const locale = lang === "ar" ? "ar" : "en";
  const series = useQuery(executiveQueries.series(90, locale));

  const labels: MetricCardLabels = {
    previousDays: (n) => t(`مقارنة بالـ ${n} يومًا السابقة`, `vs previous ${n} days`),
    rangeVs: (from, to, n) => t(`${from} – ${to} مقارنة بالـ ${n} يومًا قبلها`, `${from} – ${to} vs prior ${n} days`),
    dayVs: (day, twin) => t(`${day} مقارنة بـ ${twin}`, `${day} vs ${twin}`),
    previousPeriod: t("الفترة السابقة", "Previous period"),
    fromZero: t("جديد (كانت صفرًا)", "new (was zero)"),
    clear: t("مسح التحديد", "Clear selection"),
    period: (n) => t(`${n} يومًا`, `${n}D`),
    chart: (label, n) => t(`الخط اليومي لـ ${label} لآخر ${n} يومًا مقابل الفترة السابقة`, `Daily ${label} for the last ${n} days vs the previous period`),
  };

  if (series.isLoading) return <Loading label={t("يحمّل الاتجاهات…", "Loading trends…")} />;
  if (series.error) return <ErrorAlert error={series.error} title={t("تعذر تحميل الاتجاهات", "Could not load the trends")} />;
  if (!series.data) return null;

  return (
    <section className="ma-exec-trends" aria-label={t("اتجاهات المؤشرات", "KPI trends")}>
      {series.data.series.map((item) => (
        <div key={item.metric} style={{ "--metric": agentColor(item.department) } as CSSProperties}>
          <MetricCard
            label={item.label}
            segments={[item.label]}
            data={points(series.data, item.values)}
            format={item.unit === "money" ? "currency" : "number"}
            currency={series.data.currency}
            direction={item.direction}
            locale={lang === "ar" ? "ar-EG-u-nu-latn" : "en-US"}
            labels={labels}
          />
        </div>
      ))}
    </section>
  );
}

function points(data: KpiSeries, values: number[]): MetricPoint[] {
  return data.dates.map((date, index) => ({ date, parts: [values[index] ?? 0] }));
}
