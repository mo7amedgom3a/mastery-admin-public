import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Button, Card, ErrorAlert, Loading } from "@/components/ui/kit";
import { SelectField } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import {
  executiveKeys,
  executiveQueries,
  takeKpiSnapshot,
  type KpiPeriod,
  type KpiValue,
  type OrgChart,
} from "@/lib/api/agents/executive";
import { cn } from "@/lib/cn";
import { formatPercent, formatRangeLabel } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { formatKpi } from "../format";

const PERIODS: { value: KpiPeriod; label: [string, string] }[] = [
  { value: "yesterday", label: ["أمس", "Yesterday"] },
  { value: "7d", label: ["آخر 7 أيام", "Last 7 days"] },
  { value: "30d", label: ["آخر 30 يومًا", "Last 30 days"] },
  { value: "90d", label: ["آخر 90 يومًا", "Last 90 days"] },
  { value: "mtd", label: ["منذ بداية الشهر", "Month to date"] },
];

/** Company KPIs per department, computed by the backend's KPI engine (never by the model). */
export function KpiBoard({ chart, period, onPeriod }: { chart: OrgChart; period: KpiPeriod; onPeriod: (period: KpiPeriod) => void }) {
  const t = useT();
  const lang = useLang();
  const queryClient = useQueryClient();
  const kpis = useQuery(executiveQueries.kpis(period, lang === "ar" ? "ar" : "en"));
  const snapshot = useMutation({
    mutationFn: takeKpiSnapshot,
    onSuccess: (result) => {
      toast.success(
        t(`حُفظت ${result.stored} قيمة لمؤشرات يوم ${result.day}.`, `Stored ${result.stored} KPI values for ${result.day}.`),
      );
      void queryClient.invalidateQueries({ queryKey: executiveKeys.alerts() });
      void queryClient.invalidateQueries({ queryKey: executiveKeys.messages() });
    },
    onError: () => toast.error(t("تعذر حفظ لقطة المؤشرات.", "Could not store the KPI snapshot.")),
  });

  const byMetric = new Map<string, KpiValue>((kpis.data?.values ?? []).map((value) => [value.metric, value]));
  const currency = kpis.data?.currency ?? "USD";

  return (
    <section className="ma-exec__kpis" aria-label={t("مؤشرات الشركة", "Company KPIs")}>
      <div className="ma-exec__toolbar">
        <SelectField<KpiPeriod>
          label={t("الفترة", "Period")}
          value={period}
          onChange={onPeriod}
          options={PERIODS.map((item) => ({ value: item.value, label: t(item.label[0], item.label[1]) }))}
        />
        {kpis.data ? (
          <span className="ma-exec__muted">
            {formatRangeLabel(kpis.data.window.start, kpis.data.window.end)} · UTC · {currency}
          </span>
        ) : null}
        <Button
          kind="soft"
          sm
          icon="history"
          label={t("حفظ لقطة اليوم", "Store today's snapshot")}
          disabled={snapshot.isPending}
          onClick={() => snapshot.mutate()}
        />
      </div>
      {kpis.isLoading ? <Loading label={t("يحسب المؤشرات…", "Computing KPIs…")} /> : null}
      {kpis.error ? <ErrorAlert error={kpis.error} title={t("تعذر حساب المؤشرات", "Could not compute the KPIs")} /> : null}
      {kpis.data ? (
        <div className="ma-exec__depts">
          {chart.departments.map((department) => (
            <Card key={department.key} title={department.title} className="ma-exec__dept">
              <ul className="ma-exec__metrics">
                {department.kpis.map((key) => {
                  const value = byMetric.get(key);
                  return value ? <MetricRow key={key} value={value} currency={currency} /> : null;
                })}
              </ul>
            </Card>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function MetricRow({ value, currency }: { value: KpiValue; currency: string }) {
  const t = useT();
  const isAr = useLang() === "ar";
  const trendLabel =
    value.trend === "better" ? t("أفضل", "better") : value.trend === "worse" ? t("أسوأ", "worse") : t("ثابت", "flat");
  return (
    <li className="ma-exec__metric">
      <span className="ma-exec__metric-label">{value.label}</span>
      <span className="ma-exec__metric-value ma-num">{value.error ? "—" : formatKpi(value.value, value.unit, currency, isAr)}</span>
      <span className="ma-exec__metric-meta">
        {value.error ? (
          <span className="ma-exec__muted">{t("تعذر الحساب", "Unavailable")}</span>
        ) : value.previous == null ? (
          <span className="ma-exec__muted">{t("قيمة لحظية", "Point in time")}</span>
        ) : (
          <>
            <span className={cn("ma-exec__trend", value.trend && `is-${value.trend}`)}>
              {(value.change ?? 0) > 0 ? "▲" : (value.change ?? 0) < 0 ? "▼" : "•"}{" "}
              {value.change_pct == null ? "" : formatPercent(Math.abs(value.change_pct))} {trendLabel}
            </span>
            <span className="ma-exec__muted">
              {t("السابقة", "prev")} {formatKpi(value.previous, value.unit, currency, isAr)}
            </span>
          </>
        )}
      </span>
    </li>
  );
}
