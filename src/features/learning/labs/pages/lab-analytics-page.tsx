import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router-dom";

import { labsQueries, type LabsAnalytics } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Bars, Card, Empty, ErrorAlert, Kpi, Loading, PageHead, PageTabs } from "@/components/ui/kit";

import { percent } from "../model";

type Row = Record<string, unknown>;

function rows(value: unknown): Row[] {
  return Array.isArray(value) ? (value as Row[]) : [];
}

function labelOf(row: Row, keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" || typeof value === "number") return String(value);
  }
  return "—";
}

function valueOf(row: Row, keys: string[]): number {
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "number") return value;
    if (typeof value === "string" && value.trim() !== "" && !Number.isNaN(Number(value))) return Number(value);
  }
  return 0;
}

export function LabAnalyticsPage() {
  const { labId = "" } = useParams();
  const detail = useQuery(labsQueries.detail(labId));
  const analytics = useQuery(labsQueries.analytics(labId));
  if (detail.error) return <ErrorAlert error={detail.error} />;
  if (analytics.error) return <ErrorAlert error={analytics.error} />;
  if (!detail.data || !analytics.data) return <Loading />;
  return <AnalyticsBody labId={labId} labTitle={detail.data.lab.title} data={analytics.data} />;
}

/** One number across runs: its range and middle, then how the runs spread over that range. */
function NumberCard({ row, unit }: { row: Row; unit: string }) {
  const t = useT();
  const buckets = rows(row.buckets);
  const show = (value: unknown) => (typeof value === "number" ? `${value.toLocaleString("en-US", { maximumFractionDigits: 2 })}${unit}` : "—");
  return (
    <div style={{ display: "grid", gap: "var(--space-2)", padding: "var(--space-2) 0", borderBlockEnd: "1px solid var(--line)" }}>
      <div className="ma-cell-flex" style={{ justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <strong>{labelOf(row, ["label", "id"])}</strong>
        <span className="ma-help">
          {t("الأدنى", "min")} {show(row.min)} · {t("الوسيط", "median")} {show(row.median)} · {t("المتوسط", "avg")} {show(row.average)} · {t("الأعلى", "max")} {show(row.max)}
        </span>
      </div>
      {buckets.length > 1 ? (
        <Bars
          rows={buckets.map((bucket) => ({ label: `${show(bucket.from)} – ${show(bucket.to)}`, value: valueOf(bucket, ["count"]) }))}
          fmt={(value) => String(value)}
        />
      ) : null}
    </div>
  );
}

type AiUse = {
  runs: number;
  live: number;
  scripted: number;
  calls: number;
  cost_usd: number;
  average_cost_usd: number | null;
  max_cost_usd: number;
  answers_graded: number;
  answers_ungraded: number;
};

function AnalyticsBody({ labId, labTitle, data }: { labId: string; labTitle: string; data: LabsAnalytics }) {
  const t = useT();
  const funnel = rows(data.funnel);
  const branches = rows(data.branches);
  const dimensions = rows(data.dimensions);
  const signals = rows(data.signals);
  const distribution = rows(data.score_distribution);
  const scenarios = rows(data.scenarios);
  const events = rows(data.events);
  const variables = rows(data.variables);
  const metrics = rows(data.metrics);
  const percentiles = data.score_percentiles ?? null;
  // Labs with live AI (an older API leaves it out).
  const ai = (data as { ai?: AiUse | null }).ai ?? null;
  const unitOf = (row: Row) => (row.format === "percent" ? "%" : typeof row.unit === "string" && row.unit ? ` ${row.unit}` : "");

  return (
    <>
      <PageHead
        back={{ href: `/learning/labs/${labId}`, label: labTitle }}
        title={t("التحليلات", "Analytics")}
        sub={t(
          `أين يصل المتدربون وأين يتوقفون، وماذا يختارون، وأين تنتهي أرقامهم في ${labTitle}. تُحسب من التجارب المسجّلة.`,
          `Where learners get to and where they stop, what they choose, and where their numbers end in ${labTitle}. Computed from recorded runs.`,
        )}
      />
      <PageTabs
        base={`/learning/labs/${labId}`}
        list={[
          ["", t("نظرة عامة", "Overview")],
          ["edit", t("ورشة العمل", "Studio")],
          ["attempts", t("المحاولات", "Attempts")],
          ["analytics", t("التحليلات", "Analytics")],
          ["assignments", t("الإسناد", "Assignments")],
        ]}
        active="analytics"
      />

      <div className="ma-kpis">
        <Kpi label={t("الجلسات", "Sessions")} value={String(data.sessions)} icon="play" />
        <Kpi label={t("المحاولات", "Attempts")} value={String(data.attempts)} icon="chart" />
        <Kpi label={t("نسبة الإكمال", "Completion")} value={percent(data.completion_rate)} icon="check" />
        <Kpi label={t("متوسط النتيجة", "Average score")} value={data.avg_score == null ? "—" : String(Math.round(data.avg_score))} icon="star" />
        <Kpi label={t("متوسط المدة", "Average time")} value={data.avg_minutes == null ? "—" : `${Math.round(data.avg_minutes)} ${t("دقيقة", "min")}`} icon="history" />
      </div>

      <div className="ma-cols ma-cols--2">
        <Card title={t("قمع الجلسات", "Session funnel")}>
          {funnel.length ? (
            <Bars
              rows={funnel.map((row) => ({
                label: `${labelOf(row, ["label", "stage", "phase", "name", "key"])}${
                  valueOf(row, ["entries"]) && valueOf(row, ["drop_rate"]) > 0
                    ? ` · ${t("توقف عندها", "left here")} ${Math.round(valueOf(row, ["drop_rate"]) * 100)}%`
                    : ""
                }`,
                value: valueOf(row, ["entries", "value", "count", "sessions", "visits"]),
              }))}
              fmt={(value) => String(value)}
            />
          ) : (
            <Empty text={t("لا بيانات قمع بعد.", "No funnel data yet.")} />
          )}
        </Card>
        <Card title={t("توزيع النتائج", "Score distribution")}>
          {distribution.length ? (
            <Bars
              rows={distribution.map((row) => ({
                label: labelOf(row, ["label", "bucket", "range", "key"]),
                value: valueOf(row, ["value", "count", "attempts"]),
              }))}
            />
          ) : (
            <Empty text={t("لا محاولات بعد.", "No attempts yet.")} />
          )}
          {percentiles ? (
            <p className="ma-help" style={{ marginBlockEnd: 0 }}>
              {t(
                `ربع المحاولات تحت ${percentiles.p25}، ونصفها تحت ${percentiles.p50}، وثلاثة أرباعها تحت ${percentiles.p75}. أعلى 10% فوق ${percentiles.p90}.`,
                `A quarter of attempts score under ${percentiles.p25}, half under ${percentiles.p50}, three quarters under ${percentiles.p75}. The top 10% score above ${percentiles.p90}.`,
              )}
            </p>
          ) : null}
        </Card>
      </div>

      <Card title={t("متوسطات الأبعاد", "Dimension averages")}>
        {dimensions.length ? (
          <Bars
            rows={dimensions.map((row) => ({
              label: labelOf(row, ["label", "key", "dimension"]),
              value: valueOf(row, ["avg", "average", "score", "value"]),
            }))}
            max={100}
            fmt={(value) => `${Math.round(value * 10) / 10}`}
          />
        ) : (
          <Empty text={t("لا أبعاد بعد.", "No dimension data yet.")} />
        )}
      </Card>

      <div className="ma-cols ma-cols--2">
        <Card title={t("القرارات", "Decisions")}>
          {branches.length ? (
            <div style={{ display: "grid", gap: "var(--space-3)" }}>
              {branches.map((row, index) => (
                <div key={index} style={{ display: "grid", gap: "var(--space-2)" }}>
                  <strong>{labelOf(row, ["label", "node_id"])}</strong>
                  <Bars
                    rows={rows(row.choices).map((choice) => ({ label: labelOf(choice, ["label", "choice_id"]), value: valueOf(choice, ["count"]) }))}
                    fmt={(value) => String(value)}
                  />
                </div>
              ))}
            </div>
          ) : (
            <Empty text={t("لا قرارات مسجّلة بعد.", "No decisions recorded yet.")} />
          )}
        </Card>
        <Card title={t("الإشارات", "Signals")}>
          {signals.length ? (
            <Bars
              rows={signals.map((row) => ({
                label: labelOf(row, ["label", "key", "signal"]),
                value: valueOf(row, ["rate", "value", "count", "percent"]),
              }))}
              fmt={(value) => `${Math.round(value * 10) / 10}`}
            />
          ) : (
            <Empty text={t("لا إشارات بعد.", "No signal data yet.")} />
          )}
        </Card>
      </div>

      {events.length ? (
        <Card title={t("أحداث الواجهات المخصصة", "Custom UI events")}>
          <Bars
            rows={events.map((row) => ({
              label: `${labelOf(row, ["label", "name"])} · ${t("في", "in")} ${valueOf(row, ["runs"])} ${t("تجربة", "runs")}${
                valueOf(row, ["refused"]) ? ` · ${t("رُفض", "refused")} ${valueOf(row, ["refused"])}` : ""
              }`,
              value: valueOf(row, ["count"]),
            }))}
            fmt={(value) => String(value)}
          />
        </Card>
      ) : null}

      {ai ? (
        <Card title={t("الذكاء الحي: الاستخدام والتكلفة", "Live AI: use and cost")}>
          <div className="ma-kpis">
            <Kpi label={t("تجارب بنموذج حي", "Runs with a live model")} value={String(ai.live)} icon="zap" />
            <Kpi label={t("تجارب بالردود المكتوبة", "Runs with scripted replies")} value={String(ai.scripted)} icon="edit" />
            <Kpi label={t("تكلفة النموذج", "Model cost")} value={`$${ai.cost_usd.toFixed(2)}`} icon="chart" />
            <Kpi label={t("متوسط التكلفة للتجربة", "Average cost per run")} value={ai.average_cost_usd == null ? "—" : `$${ai.average_cost_usd.toFixed(3)}`} icon="chart" />
            <Kpi label={t("إجابات لم تُقيَّم", "Answers not graded")} value={String(ai.answers_ungraded)} icon="alert" />
          </div>
          <p className="ma-help" style={{ marginBlockEnd: 0 }}>
            {t(
              `من آخر ${ai.runs} تجربة فيها ذكاء حي (بلا معاينات الفريق): ${ai.calls} طلب للنموذج، أعلى تجربة $${ai.max_cost_usd.toFixed(3)}، و${ai.answers_graded} إجابة مكتوبة قُيّمت. التكلفة هي ما دفعناه للنموذج؛ ما استُخدم من نقاط المتدرّبين في سجل النقاط.`,
              `From the latest ${ai.runs} runs with live AI (staff previews left out): ${ai.calls} model calls, the costliest run $${ai.max_cost_usd.toFixed(3)}, ${ai.answers_graded} hand-ins graded. Cost is what we paid the model; what learners spent in points is in the points ledger.`,
            )}
          </p>
        </Card>
      ) : null}

      {variables.length || metrics.length ? (
        <div className="ma-cols ma-cols--2">
          <Card title={t("أين انتهت المؤشرات", "Where the metrics ended")}>
            {metrics.length ? metrics.map((row, index) => <NumberCard key={index} row={row} unit={unitOf(row)} />) : <Empty text={t("لا مؤشرات محسوبة.", "No computed metrics.")} />}
          </Card>
          <Card title={t("أين انتهت المتغيرات", "Where the variables ended")}>
            {variables.length ? variables.map((row, index) => <NumberCard key={index} row={row} unit={unitOf(row)} />) : <Empty text={t("لا متغيرات.", "No variables.")} />}
            <p className="ma-help" style={{ marginBlockEnd: 0 }}>
              {t(`من آخر ${data.runs_measured ?? 0} محاولة مكتملة.`, `From the latest ${data.runs_measured ?? 0} completed attempts.`)}
            </p>
          </Card>
        </div>
      ) : null}

      <Card title={t("حسب السيناريو", "By scenario")}>
        {scenarios.length ? (
          <div className="ma-list">
            {scenarios.map((row, index) => (
              <div key={index} className="ma-cell-flex" style={{ justifyContent: "space-between", padding: "var(--space-2) 0", borderBlockEnd: "1px solid var(--line)" }}>
                <strong>{labelOf(row, ["title", "key", "scenario"])}</strong>
                <span className="ma-help">
                  {t("محاولات", "attempts")} {valueOf(row, ["attempts", "count"])} · {t("متوسط", "avg")} {Math.round(valueOf(row, ["avg", "average", "score"]))}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <Empty text={t("لا بيانات لكل سيناريو.", "No per-scenario data.")} />
        )}
      </Card>
    </>
  );
}

export default LabAnalyticsPage;
