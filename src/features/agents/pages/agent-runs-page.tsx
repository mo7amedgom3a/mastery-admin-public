import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";

import { Badge, Button, Dl, Empty, ErrorAlert, Loading, PageHead, type BadgeDef } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { SelectField } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { agentQueries, type AgentRunsQuery, type AgentRunSummary } from "@/lib/api/agents/agents";
import { formatDateTime } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { AgentMarkdown } from "../components/agent-markdown";

type Source = NonNullable<AgentRunsQuery["source"]> | "any";

const SOURCE: Record<string, BadgeDef> = {
  chat: { label: { ar: "محادثة", en: "Chat" }, tone: "neutral" },
  mission: { label: { ar: "مهمة", en: "Mission" }, tone: "info" },
  cycle: { label: { ar: "دورة", en: "Cycle" }, tone: "info" },
  trigger: { label: { ar: "تلقائي", en: "Background" }, tone: "warning" },
};

const OUTCOME: Record<string, BadgeDef> = {
  answered: { label: { ar: "أجاب", en: "Answered" }, tone: "success" },
  reported: { label: { ar: "سلّم تقريرًا", en: "Reported" }, tone: "success" },
  asked: { label: { ar: "سأل", en: "Asked" }, tone: "info" },
  handoff: { label: { ar: "حوّل", en: "Handed off" }, tone: "info" },
  no_answer: { label: { ar: "بلا نتيجة", en: "No answer" }, tone: "warning" },
  unavailable: { label: { ar: "الموديل غير متاح", en: "Model unavailable" }, tone: "danger" },
  failed: { label: { ar: "فشل", en: "Failed" }, tone: "danger" },
};

const SOURCES: [Source, string, string][] = [
  ["any", "كل المصادر", "Every source"],
  ["chat", "محادثات", "Chats"],
  ["trigger", "وكلاء الخلفية", "Background agents"],
  ["mission", "مهام المنظمة", "Missions"],
  ["cycle", "الدورات", "Cycles"],
];

const usd = (value: number | null | undefined) => (value == null ? "—" : `$${value.toFixed(value < 0.01 ? 4 : 2)}`);

/**
 * Every agent run you may see (your own conversations and the background agents): what it was asked,
 * how it ended, its tool steps, how long it took and what it cost. Opens one run's step trace.
 */
export default function AgentRunsPage() {
  const t = useT();
  const lang = useLang();
  const [params, setParams] = useSearchParams();
  const [source, setSource] = useState<Source>("any");
  const [specialist, setSpecialist] = useState<string>("any");
  const specialists = useQuery(agentQueries.specialists(lang));
  const query: AgentRunsQuery = {
    limit: 100,
    ...(source !== "any" ? { source } : {}),
    ...(specialist !== "any" ? { specialist } : {}),
  };
  const runs = useQuery(agentQueries.runs(query));
  const openRun = params.get("run");
  const titleOf = (key: string) => specialists.data?.find((item) => item.key === key)?.title ?? key;
  const total = (runs.data ?? []).reduce((sum, run) => sum + (run.cost_usd ?? 0), 0);

  return (
    <div className="ma-page">
      <PageHead
        title={t("سجل تشغيل الوكلاء", "Agent run history")}
        sub={t(
          "كل تشغيل للوكلاء: ما طُلب منه، وكيف انتهى، وخطواته، ومدته، وتكلفته. يشمل وكلاء الخلفية ومهام المنظمة.",
          "Every agent run: what it was asked, how it ended, its steps, how long it took and what it cost, including background agents and missions.",
        )}
        actions={<Button kind="ghost" sm icon="check" label={t("الموافقات", "Approvals")} href="/ai/agents/actions" />}
      />
      <div className="ma-toolbar">
        <SelectField
          label={t("المصدر", "Source")}
          value={source}
          onChange={setSource}
          options={SOURCES.map(([value, ar, en]) => ({ value, label: t(ar, en) }))}
        />
        <SelectField
          label={t("الوكيل", "Agent")}
          value={specialist}
          onChange={setSpecialist}
          options={[
            { value: "any", label: t("كل الوكلاء", "Every agent") },
            ...(specialists.data ?? []).map((item) => ({ value: item.key, label: item.title })),
          ]}
        />
        {runs.data?.length ? (
          <span className="ma-cell-sub">
            {t("التكلفة المعروضة", "Cost shown")}: <bdi dir="ltr">{usd(total)}</bdi>
          </span>
        ) : null}
      </div>
      {runs.isLoading ? <Loading /> : null}
      <ErrorAlert error={runs.error} />
      {runs.data && runs.data.length === 0 ? <Empty text={t("لا توجد تشغيلات.", "No runs.")} /> : null}
      {runs.data?.length ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("الوقت", "When")}</TableHead>
              <TableHead>{t("الوكيل", "Agent")}</TableHead>
              <TableHead>{t("المهمة", "Asked")}</TableHead>
              <TableHead>{t("المصدر", "Source")}</TableHead>
              <TableHead>{t("النتيجة", "Outcome")}</TableHead>
              <TableHead>{t("الأدوات", "Tools")}</TableHead>
              <TableHead>{t("المدة", "Time")}</TableHead>
              <TableHead>{t("التكلفة", "Cost")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {runs.data.map((run: AgentRunSummary) => (
              <TableRow key={run.run_id} className="ma-row-link" onClick={() => setParams({ run: run.run_id })}>
                <TableCell>{formatDateTime(run.created_at)}</TableCell>
                <TableCell>{titleOf(run.specialist)}</TableCell>
                <TableCell>
                  <span className="ma-cell-clip" dir="auto">{run.message}</span>
                </TableCell>
                <TableCell><Badge def={SOURCE[run.source] ?? SOURCE.chat} /></TableCell>
                <TableCell><Badge def={OUTCOME[run.outcome] ?? { label: { ar: run.outcome, en: run.outcome }, tone: "neutral" }} /></TableCell>
                <TableCell>{run.tool_calls}</TableCell>
                <TableCell>{run.duration_ms != null ? `${Math.round(run.duration_ms / 1000)}s` : "—"}</TableCell>
                <TableCell><bdi dir="ltr">{usd(run.cost_usd)}</bdi></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
      {openRun ? <RunModal runId={openRun} onClose={() => setParams({})} titleOf={titleOf} /> : null}
    </div>
  );
}

function RunModal({ runId, onClose, titleOf }: { runId: string; onClose: () => void; titleOf: (key: string) => string }) {
  const t = useT();
  const lang = useLang();
  const run = useQuery(agentQueries.run(runId));
  const data = run.data;
  const usage = (data?.usage ?? {}) as { cost_usd?: number; prompt_tokens?: number; completion_tokens?: number; models?: Record<string, unknown> };
  return (
    <Modal open onOpenChange={(open) => !open && onClose()} size="lg" title={data ? titleOf(data.specialist) : t("تشغيل", "Run")}>
      {run.isLoading ? <Loading /> : null}
      <ErrorAlert error={run.error} />
      {data ? (
        <div className="ma-stack">
          <Dl
            rows={[
              [t("الوقت", "When"), formatDateTime(data.created_at)],
              [t("المصدر", "Source"), <Badge key="s" def={SOURCE[data.source ?? "chat"] ?? SOURCE.chat} />],
              [t("النتيجة", "Outcome"), <Badge key="o" def={OUTCOME[data.outcome] ?? { label: { ar: data.outcome, en: data.outcome }, tone: "neutral" }} />],
              [t("سبب التوقف", "Stopped because"), data.stop_reason ?? "—"],
              [t("التكلفة", "Cost"), <bdi key="c" dir="ltr">{usd(usage.cost_usd)}</bdi>],
              [t("الرموز", "Tokens"), `${usage.prompt_tokens ?? 0} → ${usage.completion_tokens ?? 0}`],
              [t("الموديل", "Model"), Object.keys(usage.models ?? {}).join(", ") || "—"],
            ]}
          />
          <div>
            <strong>{t("المطلوب", "Asked")}</strong>
            <p className="ma-agent-proposal__quote" dir="auto">{data.message}</p>
          </div>
          <div>
            <strong>{t("الخطوات", "Steps")}</strong>
            <ol className="ma-run-steps">
              {data.trace.map((step, index) => {
                const item = step as { tool?: string; ok?: boolean; label?: { ar: string; en: string }; error?: string; message?: string; proposal?: string };
                return (
                  <li key={index} className={item.ok === false ? "is-failed" : undefined}>
                    <span>{item.label ? (lang === "ar" ? item.label.ar : item.label.en) : item.tool}</span>
                    {item.ok === false ? <em> · {item.error} {item.message}</em> : null}
                    {item.proposal ? <em> · {t("اقتراح بانتظار الموافقة", "a proposal waiting for approval")}</em> : null}
                  </li>
                );
              })}
            </ol>
          </div>
          {data.answer ? (
            <div>
              <strong>{t("الخلاصة", "Result")}</strong>
              <AgentMarkdown text={data.answer} />
            </div>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
