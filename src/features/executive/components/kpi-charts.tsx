import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, XAxis, YAxis } from "recharts";

import { Card } from "@/components/ui/kit";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import type { KpiPeriod, KpiValue } from "@/lib/api/agents/executive";
import { formatPercent } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { formatKpi } from "../format";

const TREND_FILL = { better: "var(--success)", worse: "var(--danger)", flat: "var(--line-strong)" } as const;
const GRADE_FILL = { good: "var(--success)", watch: "var(--warning)", poor: "var(--danger)" } as const;

type ChangeRow = { metric: string; label: string; pct: number; trend: keyof typeof TREND_FILL; value: KpiValue };

/**
 * Every KPI's change against the previous period as one diverging bar chart: right of zero is up,
 * left is down, and the colour says whether that is good for this metric (fewer tickets is better).
 */
export function KpiChangeChart({ values, currency, period }: { values: KpiValue[]; currency: string; period: KpiPeriod }) {
  const t = useT();
  const isAr = useLang() === "ar";
  const rows: ChangeRow[] = values
    .filter((value) => !value.error && value.change_pct != null)
    .map((value) => ({
      metric: value.metric,
      label: value.label,
      pct: Number((value.change_pct ?? 0).toFixed(1)),
      trend: value.trend ?? "flat",
      value,
    }))
    .sort((a, b) => b.pct - a.pct);
  const config: ChartConfig = { pct: { label: t("التغير", "Change") } };
  const limit = Math.max(10, ...rows.map((row) => Math.abs(row.pct)));

  return (
    <Card title={t("التغير عن الفترة السابقة", "Change vs the previous period")}>
      <p className="ma-exec__muted">
        {t(
          `الفترة: ${PERIOD_AR[period]} · الأخضر أفضل للشركة والأحمر أسوأ`,
          `Period: ${PERIOD_EN[period]} · green is better for the company, red is worse`,
        )}
      </p>
      {rows.length ? (
        <ChartContainer config={config} className="w-full" style={{ height: Math.max(180, rows.length * 34 + 40) }} dir="ltr">
          <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 4 }} barCategoryGap={6}>
            <CartesianGrid horizontal={false} strokeDasharray="3 3" />
            <XAxis
              type="number"
              domain={[-limit, limit]}
              tickLine={false}
              axisLine={false}
              tickFormatter={(value: number) => `${value > 0 ? "+" : ""}${value}%`}
            />
            <YAxis type="category" dataKey="label" width={isAr ? 170 : 160} tickLine={false} axisLine={false} interval={0} tick={{ fontSize: 12.5, fill: "var(--text)" }} />
            <ReferenceLine x={0} stroke="var(--line-strong)" />
            <ChartTooltip
              cursor={{ fill: "var(--fill-soft)" }}
              content={({ active, payload }) => {
                const row = active ? (payload?.[0]?.payload as ChangeRow | undefined) : undefined;
                if (!row) return null;
                const { value } = row;
                return (
                  <div className="grid gap-1 rounded-[var(--radius-control)] border border-line bg-surface px-3 py-2 text-[12px]">
                    <strong dir="auto">{row.label}</strong>
                    <span>
                      {formatKpi(value.value, value.unit, currency, isAr)}{" "}
                      <span className="text-fg-muted">
                        ({t("السابقة", "prev")} {formatKpi(value.previous, value.unit, currency, isAr)})
                      </span>
                    </span>
                    <span style={{ color: TREND_FILL[row.trend] === TREND_FILL.flat ? undefined : TREND_FILL[row.trend] }}>
                      {row.pct > 0 ? "▲" : row.pct < 0 ? "▼" : "•"} {formatPercent(Math.abs(value.change_pct ?? 0))}
                    </span>
                  </div>
                );
              }}
            />
            <Bar dataKey="pct" radius={4} maxBarSize={18}>
              {rows.map((row) => (
                <Cell key={row.metric} fill={TREND_FILL[row.trend]} />
              ))}
            </Bar>
          </BarChart>
        </ChartContainer>
      ) : (
        <p className="ma-exec__muted">{t("لا توجد فترة سابقة للمقارنة.", "No previous period to compare with.")}</p>
      )}
    </Card>
  );
}

const PERIOD_AR: Record<KpiPeriod, string> = { yesterday: "أمس", "7d": "آخر 7 أيام", "30d": "آخر 30 يومًا", "90d": "آخر 90 يومًا", mtd: "منذ بداية الشهر" };
const PERIOD_EN: Record<KpiPeriod, string> = { yesterday: "yesterday", "7d": "last 7 days", "30d": "last 30 days", "90d": "last 90 days", mtd: "month to date" };

export type ScoreRow = { key: string; name: string; score: number; grade: keyof typeof GRADE_FILL | null };

/** Evaluation scores side by side, with the 60 (watch) and 80 (good) lines the grades use. */
export function ScoreChart({ rows }: { rows: ScoreRow[] }) {
  const t = useT();
  const config: ChartConfig = { score: { label: t("الدرجة", "Score") } };
  if (!rows.length) return null;
  return (
    <ChartContainer config={config} className="w-full" style={{ height: Math.max(160, rows.length * 30 + 40) }} dir="ltr">
      <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 4 }} barCategoryGap={6}>
        <CartesianGrid horizontal={false} strokeDasharray="3 3" />
        <XAxis type="number" domain={[0, 100]} ticks={[0, 20, 40, 60, 80, 100]} tickLine={false} axisLine={false} />
        <YAxis type="category" dataKey="name" width={180} tickLine={false} axisLine={false} interval={0} tick={{ fontSize: 12.5, fill: "var(--text)" }} />
        <ReferenceLine x={60} stroke="var(--line-strong)" strokeDasharray="4 4" />
        <ReferenceLine x={80} stroke="var(--line-strong)" strokeDasharray="4 4" />
        <ChartTooltip
          cursor={{ fill: "var(--fill-soft)" }}
          content={({ active, payload }) => {
            const row = active ? (payload?.[0]?.payload as ScoreRow | undefined) : undefined;
            if (!row) return null;
            return (
              <div className="grid gap-0.5 rounded-[var(--radius-control)] border border-line bg-surface px-3 py-2 text-[12px]">
                <strong dir="auto">{row.name}</strong>
                <span>{t("الدرجة", "Score")}: {row.score}</span>
              </div>
            );
          }}
        />
        <Bar dataKey="score" radius={4} maxBarSize={16}>
          {rows.map((row) => (
            <Cell key={row.key} fill={row.grade ? GRADE_FILL[row.grade] : "var(--line-strong)"} />
          ))}
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}
