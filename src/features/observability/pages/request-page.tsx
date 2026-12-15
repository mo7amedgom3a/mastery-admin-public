import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";

import { observabilityQueries, type BehaviorEventRow, type ObsAuditRow } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Button, Card, Empty, Loading, PageHead } from "@/components/ui/kit";
import { DataTable, type Column } from "@/components/ui/data-table";
import { ObsError, StatusCode, ViaBadge } from "@/features/observability/components/shared";
import { isRequestId } from "@/features/observability/obs-utils";
import { LogLines, TraceDetailPanel, TraceSummaryCard } from "@/features/observability/components/trace-panels";

/** Accepts a request id, a trace id (16–32 hex) or a pasted Grafana / log line containing one. */
export function LookupBox({ initial = "" }: { initial?: string }) {
  const t = useT();
  const navigate = useNavigate();
  const [value, setValue] = useState(initial);
  const submit = () => {
    const raw = value.trim();
    if (!raw) return;
    if (/^[0-9a-f]{16,32}$/i.test(raw)) navigate(`/observability/traces/${raw.toLowerCase()}`);
    else if (isRequestId(raw)) navigate(`/observability/requests/${encodeURIComponent(raw)}`);
  };
  return (
    <form
      className="ma-toolbar"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <input
        className="ma-input"
        dir="ltr"
        style={{ flex: 1, minWidth: 260 }}
        placeholder={t("معرّف الطلب أو معرّف التتبع", "Request id or trace id")}
        aria-label={t("معرّف الطلب أو معرّف التتبع", "Request id or trace id")}
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <Button type="submit" icon="search" label={t("بحث", "Look up")} disabled={!value.trim()} />
    </form>
  );
}

/**
 * Request 360: everything tied to one request id — the admin audit rows, security events, behavior
 * events, the trace (Tempo) and its log lines (Loki).
 */
export default function RequestPage() {
  const t = useT();
  const { requestId = "" } = useParams<{ requestId: string }>();
  const id = decodeURIComponent(requestId);
  const lookup = useQuery({ ...observabilityQueries.request(id), enabled: isRequestId(id) });
  const data = lookup.data;
  const traceId = data?.trace?.trace_id ?? data?.trace_ids[0];

  const auditColumns: Column<ObsAuditRow>[] = [
    { key: "ts", header: t("الوقت", "When"), cell: (r) => formatDateTime(r.ts) },
    { key: "via", header: t("عبر", "Via"), cell: (r) => <ViaBadge via={r.via} actorType={r.actor_type} /> },
    { key: "action", header: t("الإجراء", "Action"), cell: (r) => <bdi className="ma-num">{r.action}</bdi> },
    { key: "entity", header: t("السجل", "Record"), cell: (r) => <bdi className="ma-cell-sub">{r.entity_type} · {r.entity_id?.slice(0, 12)}</bdi> },
    { key: "status", header: t("الحالة", "Status"), align: "end", cell: (r) => <StatusCode code={r.status_code} /> },
  ];
  const eventColumns: Column<BehaviorEventRow>[] = [
    { key: "ts", header: t("الوقت", "When"), cell: (r) => formatDateTime(r.ts) },
    { key: "type", header: t("الحدث", "Event"), cell: (r) => <bdi className="ma-num">{r.event_type}</bdi> },
    { key: "path", header: t("الصفحة", "Page"), cell: (r) => <bdi className="ma-cell-sub">{r.path || "—"}</bdi> },
    { key: "status", header: t("الحالة", "Status"), align: "end", cell: (r) => <StatusCode code={r.status_code} /> },
  ];

  return (
    <>
      <PageHead
        back={{ href: "/observability/overview", label: t("المراقبة", "Observability") }}
        title={t("تفاصيل الطلب", "Request")}
        sub={<bdi className="ma-num">{id}</bdi>}
        actions={<Button sm icon="refresh" label={t("تحديث", "Refresh")} onClick={() => lookup.refetch()} />}
      />
      <LookupBox initial={id} />

      {!isRequestId(id) ? <Empty icon="search" text={t("معرّف طلب غير صالح.", "Not a valid request id.")} /> : null}
      {lookup.isLoading ? <Loading /> : null}
      <ObsError error={lookup.error} />

      {data ? (
        <div className="ma-stack ma-section-gap">
          {!data.audit.length && !data.behavior.length && !data.security.length && !traceId ? (
            <Empty icon="inbox" text={t("لا شيء مسجّل لهذا الطلب.", "Nothing recorded for this request.")} />
          ) : null}

          {data.audit.length ? (
            <Card flush title={t("تعديلات إدارية", "Admin audit")}>
              <DataTable columns={auditColumns} rows={data.audit} />
            </Card>
          ) : null}

          {data.security.length ? (
            <Card title={t("أحداث أمنية", "Security events")}>
              <pre className="ma-code" dir="ltr">{JSON.stringify(data.security, null, 2)}</pre>
            </Card>
          ) : null}

          {data.behavior.length ? (
            <Card flush title={t("أحداث التصفح", "Behavior events")}>
              <DataTable columns={eventColumns} rows={data.behavior} />
            </Card>
          ) : null}

          {traceId ? (
            <TraceDetailPanel traceId={traceId} />
          ) : (
            <>
              {data.trace ? <TraceSummaryCard summary={data.trace} grafanaUrl={data.grafana} /> : null}
              <Card title={t("سجلات التشغيل", "Logs")}>
                <LogLines
                  lines={data.logs}
                  empty={t(
                    "لا تتبع أو سجلات لهذا الطلب (قد يكون أقدم من مدة الاحتفاظ في Grafana، أو أن قراءة Grafana غير مفعّلة).",
                    "No trace or logs for this request (it may be older than Grafana's retention, or Grafana reads are not configured).",
                  )}
                />
              </Card>
            </>
          )}
        </div>
      ) : null}
    </>
  );
}

export function TracePage() {
  const t = useT();
  const { traceId = "" } = useParams<{ traceId: string }>();
  const valid = /^[0-9a-f]{16,32}$/i.test(traceId);
  return (
    <>
      <PageHead
        back={{ href: "/observability/overview", label: t("المراقبة", "Observability") }}
        title={t("التتبع", "Trace")}
        sub={<bdi className="ma-num">{traceId}</bdi>}
      />
      <LookupBox initial={traceId} />
      <div className="ma-section-gap">
        {valid ? <TraceDetailPanel traceId={traceId.toLowerCase()} /> : <Empty icon="search" text={t("معرّف تتبع غير صالح.", "Not a valid trace id.")} />}
      </div>
    </>
  );
}
