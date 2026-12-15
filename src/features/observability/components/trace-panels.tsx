import { useQuery } from "@tanstack/react-query";

import { observabilityQueries, type LogLine, type TraceSummary } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Button, Card, Loading } from "@/components/ui/kit";
import { ObsError } from "@/features/observability/components/shared";
import { TraceWaterfall } from "@/features/observability/components/trace-waterfall";

export function LogLines({ lines, empty }: { lines: LogLine[]; empty?: string }) {
  const t = useT();
  if (!lines.length) return <p className="ma-cell-sub">{empty ?? t("لا سجلات تشغيل.", "No log lines.")}</p>;
  return (
    <div dir="ltr" className="ma-code" style={{ maxHeight: 420, overflow: "auto", fontSize: 12, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
      {lines.map((line, index) => {
        const level = (line.level || "").toLowerCase();
        const bad = level === "error" || level === "critical" || level === "exception";
        return (
          <div key={`${line.ts_ms}-${index}`} style={{ color: bad ? "var(--danger)" : undefined }}>
            <span style={{ opacity: 0.7 }}>{new Date(line.ts_ms).toISOString().slice(11, 23)}</span>{" "}
            <span style={{ opacity: 0.7 }}>{line.service ?? ""}</span> {level ? `[${level}] ` : ""}
            {line.line}
          </div>
        );
      })}
    </div>
  );
}

export function TraceSummaryCard({ summary, grafanaUrl }: { summary: TraceSummary; grafanaUrl: string | null }) {
  const t = useT();
  return (
    <Card
      title={t("ملخص التتبع", "Trace summary")}
      actions={grafanaUrl ? <Button sm kind="ghost" icon="link" label={t("فتح في Grafana", "Open in Grafana")} href={grafanaUrl} target="_blank" rel="noopener noreferrer" /> : null}
    >
      <dl className="ma-dl">
        <div><dt>{t("العملية الجذرية", "Root")}</dt><dd><bdi>{summary.root ?? "—"}</bdi></dd></div>
        <div><dt>{t("الخدمة", "Service")}</dt><dd>{summary.service ?? "—"}</dd></div>
        <div><dt>{t("المدة", "Duration")}</dt><dd className="ma-num">{formatNumber(summary.duration_ms)} ms</dd></div>
        <div><dt>{t("عدد الامتدادات", "Spans")}</dt><dd className="ma-num">{formatNumber(summary.span_count)}</dd></div>
        <div><dt>{t("معرّف التتبع", "Trace id")}</dt><dd><bdi className="ma-num">{summary.trace_id}</bdi></dd></div>
      </dl>
      {summary.errors.length ? (
        <div className="ma-stack" style={{ gap: 4, marginBlockStart: 12 }}>
          <strong style={{ color: "var(--danger)" }}>{t("أخطاء", "Errors")}</strong>
          {summary.errors.map((err, index) => (
            <div key={index} dir="ltr" style={{ fontSize: 13 }}>
              <bdi className="ma-num">{err.service} · {err.name}</bdi>
              {err.message ? <span className="ma-cell-sub"> — {err.message}</span> : null}
            </div>
          ))}
        </div>
      ) : null}
    </Card>
  );
}

/** The full trace: summary, span waterfall and its log lines (Tempo + Loki). */
export function TraceDetailPanel({ traceId }: { traceId: string }) {
  const t = useT();
  const trace = useQuery(observabilityQueries.trace(traceId));
  const logs = useQuery(observabilityQueries.traceLogs(traceId));

  if (trace.isLoading) return <Loading label={t("جارٍ جلب التتبع من Grafana…", "Fetching the trace from Grafana…")} />;
  if (trace.error) return <ObsError error={trace.error} />;
  if (!trace.data) return null;

  return (
    <div className="ma-stack">
      <TraceSummaryCard summary={trace.data.summary} grafanaUrl={trace.data.grafana_url} />
      <Card title={t("مخطط الامتدادات", "Span waterfall")}>
        <TraceWaterfall spans={trace.data.spans} />
      </Card>
      <Card title={t("سجلات التشغيل لهذا التتبع", "Logs for this trace")}>
        {logs.isLoading ? <Loading /> : logs.error ? <ObsError error={logs.error} /> : <LogLines lines={logs.data?.items ?? []} />}
      </Card>
    </div>
  );
}
