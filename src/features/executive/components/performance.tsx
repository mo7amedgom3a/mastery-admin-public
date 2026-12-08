import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Badge, Button, Card, Empty, ErrorAlert, Loading, type BadgeDef } from "@/components/ui/kit";
import { SelectField } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import {
  executiveKeys,
  performanceQueries,
  refreshEvaluations,
  type Evaluation,
  type EvaluationDays,
  type OrgChart,
} from "@/lib/api/agents/executive";
import { formatDate } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { usePartyName } from "../party";
import { ScoreChart, type ScoreRow } from "./kpi-charts";

/**
 * O4: performance evaluations. Every score is computed by the backend from stored facts (tasks
 * delivered, numbers checked against the KPI engine, proposals approved or rejected by a person,
 * KPI trend, key results, cost); the CEO reads them and never changes them.
 */

const GRADE: Record<string, BadgeDef> = {
  good: { label: { ar: "جيد", en: "Good" }, tone: "success" },
  watch: { label: { ar: "يحتاج متابعة", en: "Watch" }, tone: "warning" },
  poor: { label: { ar: "ضعيف", en: "Poor" }, tone: "danger" },
};
const NO_DATA: BadgeDef = { label: { ar: "لا نشاط", en: "No activity" }, tone: "neutral" };

type Scores = Record<string, unknown>;
const num = (scores: Scores, key: string) => (typeof scores[key] === "number" ? (scores[key] as number) : null);
const list = (scores: Scores, key: string) => (Array.isArray(scores[key]) ? (scores[key] as unknown[]) : []);

function ScoreMeter({ value }: { value: number | null }) {
  if (value === null) return <span className="ma-exec__muted">—</span>;
  const grade = value >= 80 ? "good" : value >= 60 ? "watch" : "poor";
  return (
    <span className="ma-exec__score" title={`${value}`}>
      <span className="ma-exec__score-track" aria-hidden>
        <span className={`ma-exec__score-fill ma-exec__score-fill--${grade}`} style={{ inlineSize: `${Math.max(2, value)}%` }} />
      </span>
      <strong>{Math.round(value)}</strong>
    </span>
  );
}

function SubjectTile({ title, item, review, children }: { title: string; item: Evaluation; review?: Evaluation; children?: React.ReactNode }) {
  const t = useT();
  return (
    <li className="ma-exec__eval-tile">
      <div className="ma-exec__plan-head">
        <strong>{title}</strong>
        <Badge def={item.grade ? GRADE[item.grade] : NO_DATA} />
      </div>
      <ScoreMeter value={item.score} />
      {item.summary ? <p className="ma-exec__muted">{item.summary}</p> : null}
      {children}
      {review?.summary ? (
        <p className="ma-exec__eval-review">
          <strong>{t("مراجعته الذاتية: ", "Self-review: ")}</strong>
          {review.summary}
        </p>
      ) : null}
    </li>
  );
}

function ratio(done: number | null, total: number | null) {
  return total ? `${done ?? 0}/${total}` : "—";
}

/** Department health, managers and agents for the newest stored window (weekly or monthly). */
export function PerformanceCard({ chart }: { chart: OrgChart }) {
  const t = useT();
  const name = usePartyName(chart);
  const queryClient = useQueryClient();
  const [days, setDays] = useState<EvaluationDays>(7);
  const evaluations = useQuery(performanceQueries.evaluations(days));
  const refresh = useMutation({
    mutationFn: () => refreshEvaluations(days),
    onSuccess: (data) => {
      queryClient.setQueryData(executiveKeys.evaluations(days), data);
      toast.success(t("حُسبت التقييمات من البيانات الحالية.", "Evaluations computed from the current data."));
    },
    onError: () => toast.error(t("تعذر حساب التقييمات.", "Could not compute the evaluations.")),
  });

  const data = evaluations.data;
  const items = data?.evaluations ?? [];
  const system = items.filter((item) => item.evaluator === "system");
  const ceo = system.find((item) => item.subject_kind === "ceo");
  const review = items.find((item) => item.subject_kind === "ceo" && item.evaluator === "ceo");
  const departments = chart.departments
    .map((department) => system.find((item) => item.subject_kind === "department" && item.subject_key === department.key))
    .filter((item): item is Evaluation => Boolean(item));
  const managers = new Map(system.filter((item) => item.subject_kind === "manager").map((item) => [item.subject_key, item]));
  const agents = system.filter((item) => item.subject_kind === "specialist");
  const rows: { item: Evaluation; department: string; manager: boolean }[] = chart.departments.flatMap((department) => {
    const head = managers.get(department.key);
    const team = agents.filter((item) => department.specialists.includes(item.subject_key));
    return [
      ...(head ? [{ item: head, department: department.key, manager: true }] : []),
      ...team.map((item) => ({ item, department: department.key, manager: false })),
    ];
  });

  const scoreRows: ScoreRow[] = [
    ...(ceo ? [{ item: ceo, label: chart.ceo.title }] : []),
    ...departments.map((item) => ({ item, label: name(item.subject_key) })),
    ...rows.map(({ item, manager }) => ({
      item,
      label: manager ? `${name(item.subject_key)} · ${t("المدير", "manager")}` : name(item.subject_key),
    })),
  ]
    .filter(({ item }) => item.score != null)
    .map(({ item, label }) => ({
      key: `${item.subject_kind}:${item.subject_key}`,
      name: label,
      score: Math.round(item.score as number),
      grade: (item.grade as ScoreRow["grade"]) ?? null,
    }));

  return (
    <Card
      title={t("الأداء", "Performance")}
      className="ma-exec__performance"
      actions={
        <div className="ma-exec__cycle-actions">
          <SelectField<string>
            label={t("الفترة", "Window")}
            value={String(days)}
            onChange={(value) => setDays(value === "30" ? 30 : 7)}
            options={[
              { value: "7", label: t("أسبوعي (7 أيام)", "Weekly (7 days)") },
              { value: "30", label: t("شهري (30 يومًا)", "Monthly (30 days)") },
            ]}
          />
          <Button kind="soft" sm icon="refresh" label={t("احسب الآن", "Compute now")} disabled={refresh.isPending} onClick={() => refresh.mutate()} />
        </div>
      }
    >
      {evaluations.isLoading ? <Loading /> : null}
      {evaluations.error ? <ErrorAlert error={evaluations.error} /> : null}
      {data && !items.length ? (
        <Empty
          icon="chart"
          text={t(
            "لم تُحسب التقييمات بعد. تُحسب مع الدورة الأسبوعية والشهرية، أو اضغط «احسب الآن».",
            "No evaluations yet. The weekly and monthly cycles compute them, or press “Compute now”.",
          )}
        />
      ) : null}
      {data?.period_start && data.period_end ? (
        <p className="ma-exec__muted">
          {t("الفترة", "Window")}: {formatDate(data.period_start)} – {formatDate(data.period_end)} ·{" "}
          {t(
            "محسوبة بالكود من المهام والأرقام المتحقق منها وقرارات الاعتماد والتكلفة.",
            "Computed by code from tasks, verified numbers, approval decisions and cost.",
          )}
        </p>
      ) : null}
      {ceo || departments.length ? (
        <ul className="ma-exec__eval-grid">
          {ceo ? (
            <SubjectTile title={chart.ceo.title} item={ceo} review={review}>
              <p className="ma-exec__muted">
                {t("الخطط المعتمدة", "Plans approved")}: {ratio(num(ceo.scores, "plans_approved"), num(ceo.scores, "plans_proposed"))}
                {" · "}
                {t("أرقام مطابقة", "Numbers verified")}:{" "}
                {ratio((num(ceo.scores, "kpi_checks") ?? 0) - (num(ceo.scores, "kpi_mismatches") ?? 0), num(ceo.scores, "kpi_checks"))}
              </p>
            </SubjectTile>
          ) : null}
          {departments.map((item) => {
            const better = list(item.scores, "kpis_better").length;
            const worse = list(item.scores, "kpis_worse").length;
            const results = list(item.scores, "key_results") as { state?: string }[];
            const notStarted = results.length > 0 && results.every((kr) => kr.state === "not_started");
            return (
              <SubjectTile key={item.subject_key} title={name(item.subject_key)} item={item}>
                <p className="ma-exec__muted">
                  {t("مؤشرات تتحسن", "KPIs improving")}: {better} · {t("تتراجع", "worsening")}: {worse}
                  {notStarted ? ` · ${t("الأهداف لم تبدأ فترتها", "objectives not started yet")}` : null}
                </p>
              </SubjectTile>
            );
          })}
        </ul>
      ) : null}
      {scoreRows.length ? (
        <figure className="ma-exec__score-chart">
          <figcaption className="ma-exec__muted">
            {t("الدرجات (الخط عند 60 = يحتاج متابعة، وعند 80 = جيد)", "Scores (line at 60 = watch, at 80 = good)")}
          </figcaption>
          <ScoreChart rows={scoreRows} />
        </figure>
      ) : null}
      {rows.length ? (
        <div className="ma-table-wrap">
          <table className="ma-table ma-exec__eval-table">
            <thead>
              <tr>
                <th>{t("الوكيل", "Agent")}</th>
                <th>{t("الدرجة", "Score")}</th>
                <th>{t("المهام المنجزة", "Delivered")}</th>
                <th>{t("أرقام مطابقة للمحرك", "Numbers verified")}</th>
                <th>{t("مقترحات معتمدة / مرفوضة", "Proposals approved / rejected")}</th>
                <th>{t("التكلفة", "Cost")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ item, manager }) => {
                const s = item.scores;
                const done = num(s, "done");
                const total = manager ? num(s, "missions") : num(s, "tasks");
                const checks = num(s, "kpi_checks");
                const cost = num(s, "cost_usd");
                return (
                  <tr key={`${item.subject_kind}:${item.subject_key}`}>
                    <td>
                      <strong>{manager ? `${name(item.subject_key)} · ${t("المدير", "manager")}` : name(item.subject_key)}</strong>
                      {item.grade ? <Badge def={GRADE[item.grade]} /> : null}
                    </td>
                    <td><ScoreMeter value={item.score} /></td>
                    <td>{ratio(done, total)}</td>
                    <td>{ratio((checks ?? 0) - (num(s, "kpi_mismatches") ?? 0), checks)}</td>
                    <td>{manager ? "—" : `${num(s, "approved") ?? 0} / ${num(s, "rejected") ?? 0}`}</td>
                    <td dir="ltr">{cost ? `$${cost.toLocaleString("en-US",{ maximumFractionDigits: 3 })}` : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </Card>
  );
}
