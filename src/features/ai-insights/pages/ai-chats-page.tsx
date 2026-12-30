import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { aiChatsQueries, type AiChatsOverview } from "@/lib/api";
import { riyadhRange } from "@/lib/dates";
import { formatCompact, formatDate, formatDayMonth, formatNumber, formatPercent } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Alert, Bars, Button, Card, Empty, ErrorAlert, Kpi, Loading, PageHead } from "@/components/ui/kit";
import { SalesPeriodFilter, useSalesPeriod } from "@/features/sales/components/sales-period";
import { usd, USAGE_PATH } from "@/features/subscriptions/study-usage";

import { AiChatsList } from "../components/ai-chats-list";
import { agentLabel, AGENTS, INTEREST, interestLabel, MOODS, objectionLabel } from "../labels";

const share = (part: number, all: number) => (all ? formatPercent((part / all) * 100) : "—");

/** Every chat with the AI assistants: the numbers, how customers were, and the chats themselves. */
export default function AiChatsPage() {
  const t = useT();
  const seesUsage = useCan("studyLimits.read");
  const [chosen, setPeriod] = useSalesPeriod();
  const [params, setParams] = useSearchParams();
  const shown = chosen ?? riyadhRange(30);
  const period = { start: shown.from, end: shown.to };
  const productId = params.get("product") ?? undefined;
  const setProduct = (id?: string) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (id) next.set("product", id);
      else next.delete("product");
      return next;
    }, { replace: true, preventScrollReset: true });

  const query = useQuery(aiChatsQueries.overview(period));
  const report = query.data;
  const product = report?.products.find((item) => item.product_id === productId);

  return (
    <>
      <PageHead
        title={t("محادثات الذكاء الاصطناعي", "AI chats")}
        sub={t("ماذا يسأل العملاء مساعدي ماستري، وعن أي منتج، وكيف كان حالهم.", "What customers ask Mastery's assistants, about which product, and how they were.")}
        actions={
          <>
            {seesUsage ? <Button kind="ghost" href={USAGE_PATH} label={t("استخدام ماستري الذكي", "Study agent usage")} /> : null}
            <SalesPeriodFilter label={t("محادثات اليوم", "Today's chats")} value={chosen} onChange={setPeriod} shown={shown} required />
          </>
        }
      />
      <ErrorAlert error={query.error} />
      {query.isLoading ? <Loading /> : null}
      {report ? <Overview report={report} productId={productId} onProduct={setProduct} /> : null}
      <section className="ma-section-gap" aria-labelledby="ai-chats-list">
        <h2 id="ai-chats-list" style={{ marginBlock: "0 var(--space-3)" }}>{t("المحادثات", "Chats")}</h2>
        <AiChatsList
          period={period}
          productId={productId}
          toolbar={productId ? <Button sm kind="ghost" icon="x" label={product?.title ?? t("منتج محدد", "One product")} aria-label={t("عرض محادثات كل المنتجات", "Show chats about every product")} onClick={() => setProduct()} /> : null}
        />
      </section>
      <p className="ma-help ma-section-gap">
        {t(
          "الأيام بتوقيت الرياض، وتُحسب المحادثة في يوم آخر رسالة فيها. الملخص والتقييم تقدير آلي قد يخطئ. الأسئلة المكتوبة هي ما كتبه العميل بنفسه، والجاهزة ما ضغط عليه من اقتراحاتنا. المحادثات التي حذفها الطالب لا تظهر، وكل فتح لمحادثة يُسجَّل باسمك.",
          "Days are in Riyadh time, and a chat counts on the day of its last message. The summary and review are AI estimates and can be wrong. Written questions are what the customer typed; ready questions are our suggestions they clicked. Chats a student deleted are not shown, and every chat you open is logged under your name.",
        )}
      </p>
    </>
  );
}

function Overview({ report, productId, onProduct }: { report: AiChatsOverview; productId?: string; onProduct: (id?: string) => void }) {
  const t = useT();
  const lang = useLang();
  const { totals } = report;
  const cost = report.cost.reduce((sum, row) => sum + row.cost_usd, 0);
  const costTokens = report.cost.reduce((sum, row) => sum + row.tokens, 0);
  const reviewedOf = t(`من ${formatNumber(totals.reviewed)} محادثة مقيّمة`, `of ${formatNumber(totals.reviewed)} reviewed chats`);

  const agents: Column<AiChatsOverview["agents"][number]>[] = [
    { key: "agent", header: t("المساعد", "Assistant"), exportValue: (row) => agentLabel(row.agent)[lang], cell: (row) => <span className="ma-cell-main">{agentLabel(row.agent)[lang]}</span> },
    ...([
      ["chats", t("المحادثات", "Chats")],
      ["messages", t("الرسائل", "Messages")],
    ] as const).map(([key, header]): Column<AiChatsOverview["agents"][number]> => ({ key, header, align: "end", exportKind: "number", exportValue: (row) => row[key], cell: (row) => <span className="ma-num">{formatNumber(row[key])}</span> })),
    { key: "unanswered", header: t("بلا إجابة", "Not answered"), align: "end", exportValue: (row) => share(row.unanswered_chats, row.chats), cell: (row) => <span className="ma-num">{share(row.unanswered_chats, row.chats)}</span> },
  ];
  const costs: Column<AiChatsOverview["cost"][number]>[] = [
    { key: "agent", header: t("الميزة", "Feature"), exportValue: (row) => agentLabel(row.agent)[lang], cell: (row) => <bdi className="ma-cell-main">{agentLabel(row.agent)[lang]}</bdi> },
    { key: "runs", header: t("مرات التشغيل", "Runs"), align: "end", exportKind: "number", exportValue: (row) => row.runs, cell: (row) => <span className="ma-num">{formatNumber(row.runs)}</span> },
    { key: "tokens", header: t("التوكنز", "Tokens"), align: "end", exportKind: "number", exportValue: (row) => row.tokens, cell: (row) => <span className="ma-num">{formatNumber(row.tokens)}</span> },
    { key: "cost", header: t("التكلفة", "Cost"), align: "end", exportKind: "number", exportValue: (row) => row.cost_usd, cell: (row) => <span className="ma-num">{usd(row.cost_usd)}</span> },
  ];
  const products: Column<AiChatsOverview["products"][number]>[] = [
    {
      key: "title",
      header: t("المنتج", "Product"),
      exportValue: (row) => row.title ?? row.slug,
      cell: (row) => (
        <button
          type="button"
          className="ma-link ma-link--plain"
          style={{ background: "none", border: 0, padding: 0, font: "inherit", textAlign: "start", whiteSpace: "normal", cursor: "pointer" }}
          aria-pressed={productId === row.product_id}
          onClick={() => onProduct(productId === row.product_id ? undefined : row.product_id)}
        >
          {row.title ?? row.slug}
        </button>
      ),
    },
    { key: "chats", header: t("المحادثات", "Chats"), align: "end", exportKind: "number", exportValue: (row) => row.chats, cell: (row) => <span className="ma-num">{formatNumber(row.chats)}</span> },
  ];
  const objections = Object.entries(report.objections).filter(([key]) => key !== "none").sort((a, b) => b[1] - a[1]);
  const withShare = (value: number) => <bdi>{formatNumber(value)} · {share(value, totals.reviewed)}</bdi>;

  return (
    <>
      <div className="ma-kpis">
        <Kpi label={t("المحادثات", "Chats")} value={formatNumber(totals.chats)} meta={t(`${formatNumber(totals.messages)} رسالة`, `${formatNumber(totals.messages)} messages`)} icon="message" field="var(--coral)" />
        <Kpi label={t("العملاء المسجلون", "Signed-in customers")} value={formatNumber(totals.customers)} meta={t(`و${formatNumber(totals.guests)} محادثة لزوار`, `and ${formatNumber(totals.guests)} guest chats`)} icon="users" field="var(--teal)" />
        <Kpi label={t("لم يجدوا إجابة", "Not answered")} value={share(totals.unanswered_chats, totals.chats)} meta={t(`${formatNumber(totals.unanswered_chats)} محادثة`, `${formatNumber(totals.unanswered_chats)} chats`)} icon="alert" field="var(--yellow)" />
        <Kpi
          label={t("أُجيبت أسئلتهم المكتوبة", "Written questions answered")}
          value={share(totals.typed_answered ?? 0, totals.typed_chats ?? 0)}
          meta={t(
            `من ${formatNumber(totals.typed_chats ?? 0)} محادثة · الأسئلة الجاهزة ${share(totals.button_answered ?? 0, totals.button_chats ?? 0)}`,
            `of ${formatNumber(totals.typed_chats ?? 0)} chats · ready questions ${share(totals.button_answered ?? 0, totals.button_chats ?? 0)}`,
          )}
          icon="check"
          field="var(--green)"
        />
        <Kpi label={t("سعر أو قاعدة خاطئة", "Wrong price or rule")} value={formatNumber(totals.wrong_claims ?? 0)} meta={reviewedOf} icon="alert" field="var(--pink)" />
        <Kpi label={t("عملاء منزعجون", "Frustrated customers")} value={share(report.moods.frustrated ?? 0, totals.reviewed)} meta={reviewedOf} icon="activity" field="var(--pink)" />
        <Kpi label={t("اهتمام عالٍ بالشراء", "High buying interest")} value={share(report.interest.high ?? 0, totals.reviewed)} meta={reviewedOf} icon="zap" field="var(--green)" />
        <Kpi label={t("تكلفة الذكاء الاصطناعي", "AI cost")} value={usd(cost)} meta={t(`${formatCompact(costTokens)} توكن، لكل الميزات`, `${formatCompact(costTokens)} tokens, every feature`)} icon="card" field="var(--sky)" />
      </div>

      {!report.reviews_on ? (
        <div className="ma-section-gap">
          <Alert kind="info" title={t("تقييم المحادثات متوقف", "Chat reviews are off")}>{t("لن يظهر ملخص أو حال العميل للمحادثات الجديدة حتى يُشغَّل.", "New chats get no summary or mood until they are turned back on.")}</Alert>
        </div>
      ) : null}

      <div className="ma-cols ma-cols--main-side ma-section-gap">
        {report.start !== report.end ? (
          <Card title={t("المحادثات يوميًا", "Chats a day")}>{totals.chats ? <DayChart report={report} /> : <Empty icon="chart" text={t("لا محادثات في هذه الفترة.", "No chats in this period.")} />}</Card>
        ) : null}
        <Card title={t("كيف كان العملاء", "How customers were")}>
          {totals.reviewed ? (
            <>
              <Bars max={totals.reviewed} fmt={withShare} rows={Object.entries(MOODS).map(([key, def]) => ({ label: def.label[lang], value: report.moods[key] ?? 0, color: "var(--purple)" }))} />
              <h3 className="ma-section-gap" style={{ marginBlockEnd: "var(--space-3)" }}>{t("الاهتمام بالشراء", "Buying interest")}</h3>
              <Bars max={totals.reviewed} fmt={withShare} rows={Object.keys(INTEREST).map((key) => ({ label: interestLabel(key)[lang], value: report.interest[key] ?? 0, color: "var(--purple)" }))} />
            </>
          ) : (
            <Empty icon="activity" text={t("لم تُقيَّم محادثات هذه الفترة بعد. تُقيَّم المحادثة بعد نصف ساعة من آخر رسالة.", "No chats of this period were reviewed yet. A chat is reviewed half an hour after its last message.")} />
          )}
        </Card>
      </div>

      <div className="ma-cols ma-cols--2 ma-section-gap">
        <Card flush title={t("أكثر المنتجات في المحادثات", "Products chats were about")}>
          <DataTable columns={products} rows={report.products} empty={t("لا منتجات في محادثات هذه الفترة.", "No products in this period's chats.")} exportConfig={{ filename: `ai-chat-products-${report.start}-${report.end}`, title: t("أكثر المنتجات في المحادثات", "Products chats were about") }} />
        </Card>
        <Card title={t("ما يمنع الشراء", "What holds customers back")}>
          {objections.length ? (
            <Bars fmt={(value) => formatNumber(value)} rows={objections.map(([key, value]) => ({ label: objectionLabel(key)[lang], value, color: "var(--purple)" }))} />
          ) : (
            <Empty icon="message" text={t("لا اعتراضات في المحادثات المقيّمة.", "No objections in the reviewed chats.")} />
          )}
        </Card>
      </div>

      <div className="ma-cols ma-cols--2 ma-section-gap">
        <Card flush title={t("حسب المساعد", "By assistant")}>
          <DataTable columns={agents} rows={report.agents} empty={t("لا محادثات في هذه الفترة.", "No chats in this period.")} exportConfig={false} />
        </Card>
        <Card flush title={t("التكلفة حسب الميزة", "Cost by feature")}>
          <DataTable columns={costs} rows={report.cost} empty={t("لا تكلفة مسجلة في هذه الفترة.", "No cost recorded in this period.")} exportConfig={false} />
        </Card>
      </div>
    </>
  );
}

/** Chats a day, stacked by assistant. Days without chats keep their place. */
function DayChart({ report }: { report: AiChatsOverview }) {
  const lang = useLang();
  const days = new Map<string, Record<string, string | number>>();
  for (let at = Date.parse(report.start); at <= Date.parse(report.end); at += 86_400_000) {
    const day = new Date(at).toISOString().slice(0, 10);
    days.set(day, { day, advisor: 0, study: 0, learning_path: 0 });
  }
  for (const row of report.days) {
    const day = days.get(row.day);
    if (day) day[row.agent] = row.chats;
  }
  const used = AGENTS.filter((agent) => report.agents.some((row) => row.agent === agent.id));
  const config = Object.fromEntries(AGENTS.map((agent) => [agent.id, { label: agent.label[lang], color: agent.color }])) satisfies ChartConfig;
  return (
    <ChartContainer config={config} className="h-[320px] w-full" dir="ltr">
      <BarChart data={[...days.values()]} margin={{ top: 8, right: 12, bottom: 4, left: 4 }} barCategoryGap={2}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tickFormatter={formatDayMonth} />
        <YAxis width={36} allowDecimals={false} tickLine={false} axisLine={false} tickFormatter={(value: number) => formatNumber(value)} />
        <ChartTooltip cursor={{ fill: "var(--fill-soft)" }} content={<ChartTooltipContent labelFormatter={(value) => formatDate(String(value))} valueFormatter={(value) => formatNumber(Number(value))} />} />
        {used.length > 1 ? <ChartLegend content={<ChartLegendContent />} /> : null}
        {used.map((agent) => (
          <Bar key={agent.id} dataKey={agent.id} stackId="chats" fill={`var(--color-${agent.id})`} stroke="var(--surface)" strokeWidth={1} maxBarSize={24} isAnimationActive={false} />
        ))}
      </BarChart>
    </ChartContainer>
  );
}
