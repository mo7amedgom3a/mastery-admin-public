import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import type { AiReport } from "@/lib/api";
import { formatDate, formatDayMonth, formatMinor, formatNumber, formatPercent } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Alert, Card, Empty, Kpi } from "@/components/ui/kit";

import { INTERVAL_LABELS, labelOf } from "../lib";
import { usd, usdInText } from "../study-usage";

const SOURCES: Record<string, { ar: string; en: string }> = {
  free: { ar: "النقاط المجانية", en: "Free points" },
  plan: { ar: "نقاط الباقات", en: "Plan points" },
  pack: { ar: "نقاط مشتراة", en: "Bought points" },
  gift: { ar: "نقاط من الفريق", en: "Points from staff" },
};

const num = (value: string | number) => <span className="ma-num">{value}</span>;
/** Cost as a share of the money it stands against; a dash when there was no money. */
const share = (cost: number, minor: number) => (minor > 0 ? formatPercent((cost / (minor / 100)) * 100) : "—");

function Daily({ report }: { report: AiReport }) {
  const t = useT();
  const config: ChartConfig = {
    cost: { label: t("تكلفة النموذج", "Model cost"), theme: { light: "#eb6834", dark: "#d95926" } },
    price: {
      label: report.charging ? t("ثمن النقاط المخصومة", "Price of the points charged") : t("ثمن العمل لو خُصمت نقاطه", "Price of the work, had it been charged"),
      theme: { light: "#2a78d6", dark: "#3987e5" },
    },
  };
  const days = report.days.map((day) => ({
    day: day.day,
    cost: day.cost_usd,
    price: (report.charging ? day.points_charged : day.points_worth) * report.point_price_usd,
  }));
  if (!days.some((day) => day.cost || day.price)) return <Empty text={t("لا استخدام في هذه الفترة.", "No use in this period.")} />;
  return (
    <ChartContainer config={config} className="h-[260px] w-full" dir="ltr">
      <BarChart data={days} margin={{ top: 8, right: 12, bottom: 4, left: 4 }} barGap={2}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tickFormatter={formatDayMonth} />
        <YAxis width={64} tickLine={false} axisLine={false} tickFormatter={usd} />
        <ChartTooltip
          cursor={{ fill: "var(--fill-soft)" }}
          content={<ChartTooltipContent labelFormatter={(value) => formatDate(String(value))} valueFormatter={(value) => usd(Number(value))} />}
        />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar dataKey="cost" fill="var(--color-cost)" radius={[4, 4, 0, 0]} maxBarSize={16} isAnimationActive={false} />
        <Bar dataKey="price" fill="var(--color-price)" radius={[4, 4, 0, 0]} maxBarSize={16} isAnimationActive={false} />
      </BarChart>
    </ChartContainer>
  );
}

/** What the agent cost against the points and the money it brought in. */
export function AiBillingReport({ report }: { report: AiReport }) {
  const t = useT();
  const lang = useLang();
  const { packs, plans, sources } = report;
  const sum = (pick: (pack: AiReport["packs"][number]) => number) => packs.reduce((total, pack) => total + pick(pack), 0);
  const sales = sum((pack) => pack.revenue_minor);
  const refunds = sum((pack) => pack.refunded_minor);
  const unused = sum((pack) => pack.unused_points);
  const free = sources.find((row) => row.source === "free");

  const sourceColumns: Column<AiReport["sources"][number]>[] = [
    { key: "source", header: t("من دفع", "Paid by"), exportValue: (row) => labelOf(SOURCES, row.source)[lang], cell: (row) => <span className="ma-cell-main">{labelOf(SOURCES, row.source)[lang]}</span> },
    { key: "cost_usd", header: t("التكلفة", "Cost"), align: "end", exportKind: "number", exportValue: (row) => row.cost_usd, cell: (row) => num(usd(row.cost_usd)) },
    { key: "uncharged_cost_usd", header: t("منها بلا خصم", "Not charged"), align: "end", exportKind: "number", exportValue: (row) => row.uncharged_cost_usd, cell: (row) => num(usd(row.uncharged_cost_usd)) },
    { key: "points_used", header: t("النقاط المخصومة", "Points charged"), align: "end", exportKind: "number", exportValue: (row) => row.points_used, cell: (row) => num(formatNumber(row.points_used)) },
    { key: "points_expired", header: t("نقاط انتهت", "Points expired"), align: "end", exportKind: "number", exportValue: (row) => row.points_expired, cell: (row) => num(formatNumber(row.points_expired)) },
  ];
  const planColumns: Column<AiReport["plans"][number]>[] = [
    {
      key: "title",
      header: t("الباقة", "Plan"),
      exportValue: (row) => `${row.title} (${labelOf(INTERVAL_LABELS, row.interval)[lang]})`,
      cell: (row) => (
        <>
          <span className="ma-cell-main">{row.title}</span>
          <div className="ma-help">{labelOf(INTERVAL_LABELS, row.interval)[lang]}</div>
        </>
      ),
    },
    { key: "revenue_minor", header: t("إيراد الفترة", "Revenue of the period"), align: "end", exportKind: "number", exportValue: (row) => row.revenue_minor / 100, cell: (row) => num(formatMinor(row.revenue_minor)) },
    { key: "cost_usd", header: t("تكلفة ماستري الذكي", "Agent cost"), align: "end", exportKind: "number", exportValue: (row) => row.cost_usd, cell: (row) => num(usd(row.cost_usd)) },
    { key: "share", header: t("من الإيراد", "Of revenue"), align: "end", exportValue: (row) => share(row.cost_usd, row.revenue_minor), cell: (row) => num(share(row.cost_usd, row.revenue_minor)) },
    { key: "points_used", header: t("النقاط المخصومة", "Points charged"), align: "end", exportKind: "number", exportValue: (row) => row.points_used, cell: (row) => num(formatNumber(row.points_used)) },
  ];
  type Pack = AiReport["packs"][number];
  const packColumns: Column<Pack>[] = [
    { key: "points", header: t("الحزمة", "Pack"), exportKind: "number", exportValue: (row) => row.points, cell: (row) => <span className="ma-cell-main">{t(`${formatNumber(row.points)} نقطة`, `${formatNumber(row.points)} points`)}</span> },
    { key: "sold", header: t("المبيعات", "Sold"), align: "end", exportKind: "number", exportValue: (row) => row.sold, cell: (row) => num(formatNumber(row.sold)) },
    { key: "revenue_minor", header: t("القيمة", "Value"), align: "end", exportKind: "number", exportValue: (row) => row.revenue_minor / 100, cell: (row) => num(formatMinor(row.revenue_minor, row.currency_code)) },
    { key: "refunded_minor", header: t("المسترد", "Refunded"), align: "end", exportKind: "number", exportValue: (row) => row.refunded_minor / 100, cell: (row) => num(formatMinor(row.refunded_minor, row.currency_code)) },
    { key: "points_used", header: t("نقاط استُخدمت", "Points used"), align: "end", exportKind: "number", exportValue: (row) => row.points_used, cell: (row) => num(formatNumber(row.points_used)) },
    { key: "cost_usd", header: t("تكلفتها", "Their cost"), align: "end", exportKind: "number", exportValue: (row) => row.cost_usd, cell: (row) => num(usd(row.cost_usd)) },
    {
      key: "margin",
      header: t("الباقي بعد التكلفة", "Left after cost"),
      align: "end",
      exportKind: "number",
      exportValue: (row) => (row.revenue_minor - row.refunded_minor) / 100 - row.cost_usd,
      cell: (row) => num(formatMinor(row.revenue_minor - row.refunded_minor - row.cost_usd * 100, row.currency_code)),
    },
    { key: "unused_points", header: t("لم تُستخدم حتى الآن", "Unused now"), align: "end", exportKind: "number", exportValue: (row) => row.unused_points, cell: (row) => num(formatNumber(row.unused_points)) },
  ];

  return (
    <>
      {report.charging ? null : (
        <Alert kind="info" title={t("لا تُخصم نقاط من الطلاب الآن", "Students are not charged now")}>
          {t(
            `التكلفة حقيقية، أما النقاط المخصومة والمبيعات فتبقى صفرًا حتى يبدأ الخصم. عمل هذه الفترة يساوي ${formatNumber(report.points_worth)} نقطة.`,
            `The cost is real; points charged and sales stay at zero until charging starts. The work of this period is worth ${formatNumber(report.points_worth)} points.`,
          )}
        </Alert>
      )}
      <div className="ma-kpis">
        <Kpi label={t("تكلفة النماذج", "Model cost")} value={usd(report.cost_usd)} meta={t(`منها ${usdInText(report.uncharged_cost_usd)} بلا خصم`, `${usd(report.uncharged_cost_usd)} of it not charged`)} icon="card" />
        <Kpi
          label={t("النقاط المخصومة", "Points charged")}
          value={formatNumber(report.points_charged)}
          meta={t(`بسعر البيع ${usdInText(report.points_charged * report.point_price_usd)}`, `${usd(report.points_charged * report.point_price_usd)} at the selling price`)}
          icon="receipt"
        />
        <Kpi label={t("مبيعات الحزم", "Pack sales")} value={formatMinor(sales)} meta={refunds ? t(`استُرد منها ⁦${formatMinor(refunds)}⁩`, `${formatMinor(refunds)} refunded`) : t("قبل الضريبة ورسوم البطاقة", "before VAT and card fees")} icon="card" />
        <Kpi
          label={t("نقاط مشتراة لم تُستخدم", "Bought points not used")}
          value={formatNumber(unused)}
          meta={t(`دُفع مقابلها ⁦${formatMinor(sum((pack) => pack.unused_minor))}⁩، الآن`, `paid for with ${formatMinor(sum((pack) => pack.unused_minor))}, as of now`)}
          icon="file"
        />
        <Kpi label={t("تكلفة المستخدمين مجانًا", "Cost of free students")} value={usd(free?.cost_usd ?? 0)} meta={report.cost_usd ? t(`${formatPercent(((free?.cost_usd ?? 0) / report.cost_usd) * 100)} من التكلفة`, `${formatPercent(((free?.cost_usd ?? 0) / report.cost_usd) * 100)} of the cost`) : undefined} icon="users" />
      </div>
      <Card title={t("التكلفة وثمن النقاط يوميًا", "Cost and price of the points by day")}>
        <Daily report={report} />
      </Card>
      <Card flush title={t("من غطّى التكلفة", "What covered the cost")}>
        <DataTable columns={sourceColumns} rows={sources} exportConfig={{ filename: "ai-cost-by-source", title: t("من غطّى التكلفة", "What covered the cost") }} />
      </Card>
      <Card flush title={t("الباقات", "Plans")}>
        <DataTable columns={planColumns} rows={plans} empty={t("لا باقات مدفوعة ولا استخدام لمشتركين في هذه الفترة.", "No paid plans and no use by subscribers in this period.")} exportConfig={{ filename: "ai-cost-by-plan", title: t("تكلفة ماستري الذكي لكل باقة", "Agent cost per plan") }} />
      </Card>
      <Card flush title={t("حزم النقاط", "Point packs")}>
        <DataTable columns={packColumns} rows={packs} empty={t("لا حزم.", "No packs.")} exportConfig={{ filename: "ai-point-packs", title: t("مبيعات حزم النقاط", "Point pack sales") }} />
      </Card>
      <p className="ma-help">
        {t(
          "الأيام بتوقيت الرياض. إيراد الباقة هو نصيب هذه الفترة من الدفعات قبل الضريبة (الدفعة السنوية توزَّع على سنة)، ويشمل الدورات لا ماستري الذكي وحده. عند التجديد التلقائي قد يتضمن المبلغ الضريبة. التكلفة بلا خصم هي عمل لم يكتمل أو سُجّل قبل بدء الخصم، وتُحسب على باقة الطالب وقتها.",
          "Days are in Riyadh time. A plan's revenue is this period's share of its payments before VAT (a yearly payment is spread over a year), and it pays for the courses too, not only this agent. An automatic renewal may include the VAT. Cost not charged is failed work, or work before charging started; it counts for the plan the student had then.",
        )}
      </p>
    </>
  );
}
