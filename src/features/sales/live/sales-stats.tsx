import { useState } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import type { LiveSalesDay, LiveSalesStats } from "@/lib/api";
import { formatAmount, formatCompact, formatDate, formatDayMonth, formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { Alert, Card, Empty, Kpi } from "@/components/ui/kit";

const DAY_MS = 86_400_000;
/** Longer periods are drawn by month, so a column stays wide enough to read. */
const MAX_DAYS = 62;

/** An amount inside an Arabic sentence: isolated, so the dollar sign stays in front. */
const inText = (amount: number) => `\u2066${formatAmount(amount)}\u2069`;

/** The four numbers the sales team starts from. `live` says it of seats and a waiting list; other products have neither. */
export function LiveKpis({ stats, live = true }: { stats: LiveSalesStats | undefined; live?: boolean }) {
  const t = useT();
  const n = formatNumber;
  const join = (parts: (string | null | false)[]) => parts.filter(Boolean).join(" · ");
  return (
    <>
      <div className="ma-cols ma-cols--4" aria-busy={!stats}>
        <Kpi icon="card" field="var(--coral)" label={t("صافي المبيعات", "Net sales")} value={<bdi>{stats ? formatAmount(stats.net_usd) : "…"}</bdi>}
          meta={stats && join([
            stats.refunds_usd > 0 && t(`بعد استرداد ${inText(stats.refunds_usd)}`, `after ${inText(stats.refunds_usd)} refunded`),
            stats.average_usd != null && (live ? t(`المتوسط ${inText(stats.average_usd)} للمقعد`, `${inText(stats.average_usd)} a seat on average`) : t(`المتوسط ${inText(stats.average_usd)}`, `${inText(stats.average_usd)} on average`)),
            stats.to_collect_usd > 0 && t(`باقي أقساط ${inText(stats.to_collect_usd)}`, `${inText(stats.to_collect_usd)} of instalments to come`),
          ])} />
        <Kpi icon="check" field="var(--teal)" label={live ? t("مقاعد مباعة", "Seats sold") : t("مرات البيع", "Units sold")} value={stats ? n(stats.seats_sold) : "…"}
          meta={stats && join([
            t(`${n(stats.paid_seats)} مدفوع`, `${n(stats.paid_seats)} paid`),
            stats.given_seats > 0 && t(`${n(stats.given_seats)} دون مقابل`, `${n(stats.given_seats)} free`),
            stats.refunded_seats > 0 && t(`${n(stats.refunded_seats)} مُسترد`, `${n(stats.refunded_seats)} refunded`),
          ])} />
        <Kpi icon="cart" field="var(--yellow)" label={t("بدؤوا الدفع ولم يكملوا", "Started paying, didn't finish")} value={stats ? n(stats.tried) : "…"}
          meta={stats?.completion_percent != null ? t(`أكمل الدفع ${n(stats.completion_percent)}% ممن بدأه`, `${n(stats.completion_percent)}% of those who started finished`) : null} />
        {live ? (
          <Kpi icon="users" field="var(--sky)" label={t("في قائمة الانتظار", "On the waiting list")} value={stats ? n(stats.waiting) : "…"}
            meta={stats && t(`و${n(stats.saved)} وضعوه في السلة أو المفضلة فقط`, `and ${n(stats.saved)} only keep it in a cart or wishlist`)} />
        ) : (
          <Kpi icon="star" field="var(--sky)" label={t("في السلة أو المفضلة فقط", "Only in a cart or wishlist")} value={stats ? n(stats.saved) : "…"} meta={t("لم يبدؤوا الدفع بعد", "haven't started paying")} />
        )}
      </div>
      {stats?.unconverted_orders ? (
        <div className="ma-section-gap">
          <Alert kind="warning" title={t(`${n(stats.unconverted_orders)} من الطلبات غير محسوبة في المبالغ: لا يوجد سعر صرف لعملتها.`, `${n(stats.unconverted_orders)} orders are left out of the amounts: their currency has no exchange rate.`)} />
        </div>
      ) : null}
    </>
  );
}

type Point = { key: string; net: number; seats: number; views: number };
export type ViewsDay = { day: string; views: number };

/** Every day between the first and the last sale or visit, or every month when that is long: a gap must look like a gap. */
function pointsOf(sold: LiveSalesDay[], seen: ViewsDay[]): { by: "day" | "month"; points: Point[] } {
  const days = [...sold.map((day) => ({ ...day, views: 0 })), ...seen.filter((day) => day.views).map((day) => ({ ...day, net_usd: 0, seats: 0 }))].sort((a, b) => a.day.localeCompare(b.day));
  if (!days.length) return { by: "day", points: [] };
  const first = Date.parse(days[0].day);
  const last = Date.parse(days[days.length - 1].day);
  const by = (last - first) / DAY_MS >= MAX_DAYS ? "month" : "day";
  const points = new Map<string, Point>();
  for (let at = first; at <= last; at += DAY_MS) {
    const key = new Date(at).toISOString().slice(0, by === "day" ? 10 : 7);
    if (!points.has(key)) points.set(key, { key, net: 0, seats: 0, views: 0 });
  }
  for (const day of days) {
    const point = points.get(day.day.slice(0, by === "day" ? 10 : 7))!;
    point.net += day.net_usd;
    point.seats += day.seats;
    point.views += day.views;
  }
  return { by, points: [...points.values()] };
}

/** Money, seats or page visits over time: their scales differ, so one at a time. */
export function LiveSalesChart({ days, views, live = true, loading }: { days: LiveSalesDay[]; views?: ViewsDay[]; live?: boolean; loading?: boolean }) {
  const t = useT();
  const [measure, setMeasure] = useState<"net" | "seats" | "views">("net");
  const { by, points } = pointsOf(days, views ?? []);
  const net = { label: t("صافي المبيعات", "Net sales"), color: "var(--coral)" };
  const seats = { label: live ? t("المقاعد", "Seats") : t("مرات البيع", "Units sold"), color: "var(--teal)" };
  const visits = { label: t("الزيارات", "Page views"), color: "var(--sky)" };
  const config: ChartConfig = { net, seats, views: visits };
  const measures = views ? (["net", "seats", "views"] as const) : (["net", "seats"] as const);
  return (
    <Card
      title={by === "month" ? t("المبيعات حسب الشهر", "Sales by month") : t("المبيعات حسب اليوم", "Sales by day")}
      actions={points.length ? (
        <span className="ma-live-switch" role="group" aria-label={t("ما يعرضه الرسم", "What the chart shows")}>
          {measures.map((key) => (
            <button key={key} type="button" aria-pressed={measure === key} onClick={() => setMeasure(key)}>{config[key].label}</button>
          ))}
        </span>
      ) : null}
    >
      {points.length ? (
        <ChartContainer config={config} className="h-[240px] w-full" dir="ltr">
          <BarChart data={points} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="key" tickLine={false} axisLine={false} tickMargin={8} minTickGap={20} tickFormatter={(value: string) => (by === "month" ? value : formatDayMonth(value))} />
            <YAxis width={52} domain={[0, "auto"]} tickLine={false} axisLine={false} allowDecimals={false} tickFormatter={(value: number) => formatCompact(value)} />
            <ChartTooltip
              cursor={{ fill: "var(--fill-soft)" }}
              offset={8}
              content={({ active, payload }) => {
                const point = active ? (payload?.[0]?.payload as Point | undefined) : undefined;
                if (!point) return null;
                return (
                  <div className="ma-chart-tip">
                    <span className="ma-chart-tip__label">{by === "month" ? point.key : formatDate(point.key)}</span>
                    <div className="ma-chart-tip__rows">
                      <div className="ma-chart-tip__row"><span className="ma-chart-tip__name">{net.label}</span><span className="ma-chart-tip__value">{formatAmount(point.net)}</span></div>
                      <div className="ma-chart-tip__row"><span className="ma-chart-tip__name">{seats.label}</span><span className="ma-chart-tip__value">{formatNumber(point.seats)}</span></div>
                      {views ? <div className="ma-chart-tip__row"><span className="ma-chart-tip__name">{visits.label}</span><span className="ma-chart-tip__value">{formatNumber(point.views)}</span></div> : null}
                    </div>
                  </div>
                );
              }}
            />
            <Bar dataKey={measure} fill={`var(--color-${measure})`} radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart>
        </ChartContainer>
      ) : loading ? null : (
        <Empty icon="chart" text={t("لا مبيعات بعد في هذه الفترة.", "No sales in this period yet.")} />
      )}
    </Card>
  );
}
