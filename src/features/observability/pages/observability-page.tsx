import { useQuery } from "@tanstack/react-query";

import { observabilityQueries, type ObsHealth } from "@/lib/api";
import { formatDateTime, formatDurationSeconds, formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { AppLink } from "@/components/ui/app-link";
import { Badge, Button, Card, Loading, PageHead } from "@/components/ui/kit";
import { ObsError } from "@/features/observability/components/shared";
import { realTs } from "@/features/observability/obs-utils";
import { LookupBox } from "@/features/observability/pages/request-page";

const STREAM_LABEL: Record<string, { ar: string; en: string }> = {
  behavior_events: { ar: "أحداث التصفح", en: "Behavior events" },
  audit_logs: { ar: "تدقيق الإدارة", en: "Admin audit" },
  auth_audit_events: { ar: "أحداث الدخول", en: "Sign-in events" },
  security_events: { ar: "أحداث أمنية", en: "Security events" },
};

/** Mirror lag above this many seconds is worth a look (the worker runs every 15 s). */
const LAG_WARN_SECONDS = 600;

export function PipelineHealthCard({ health }: { health: ObsHealth }) {
  const t = useT();
  const label = (key: string) => (STREAM_LABEL[key] ? t(STREAM_LABEL[key].ar, STREAM_LABEL[key].en) : key);
  const queued = Object.values(health.queued_in_this_process).reduce((sum, value) => sum + value, 0);

  return (
    <Card
      title={t("صحة خط الأحداث", "Event pipeline health")}
      actions={
        <span style={{ display: "inline-flex", gap: 6 }}>
          <Badge
            def={
              health.clickhouse.reachable
                ? { label: { ar: "مخزن الأحداث يعمل", en: "Event store up" }, tone: "success" }
                : { label: { ar: "مخزن الأحداث متوقف", en: "Event store down" }, tone: "danger" }
            }
          />
          <Badge
            def={
              health.grafana.configured
                ? { label: { ar: "Grafana متصل", en: "Grafana connected" }, tone: "success" }
                : { label: { ar: "Grafana غير مُعد", en: "Grafana not set up" }, tone: "warning" }
            }
          />
        </span>
      }
    >
      <div className="ma-table-wrap">
        <table className="ma-table">
          <thead>
            <tr>
              <th>{t("التدفق", "Stream")}</th>
              <th style={{ textAlign: "end" }}>{t("السجلات (كل التاريخ)", "Rows (all history)")}</th>
              <th>{t("أحدث سجل", "Latest row")}</th>
              <th>{t("النسخ من SQL", "Copied from SQL up to")}</th>
              <th style={{ textAlign: "end" }}>{t("التأخير", "Lag")}</th>
            </tr>
          </thead>
          <tbody>
            {Object.keys(STREAM_LABEL).map((stream) => {
              const table = health.tables.find((row) => row.t === stream);
              const cursor = health.mirror.find((row) => row.stream === stream);
              const lag = cursor?.lag_seconds ?? null;
              return (
                <tr key={stream}>
                  <td>
                    {label(stream)}
                    {cursor?.last_error ? (
                      <div className="ma-cell-sub" style={{ color: "var(--danger)" }} title={cursor.last_error}>
                        {cursor.last_error.slice(0, 80)}
                      </div>
                    ) : null}
                  </td>
                  <td className="ma-num" style={{ textAlign: "end" }}>{table ? formatNumber(table.rows) : "—"}</td>
                  <td>{formatDateTime(realTs(table?.latest))}</td>
                  <td>{cursor ? formatDateTime(realTs(cursor.watermark_at)) : stream === "behavior_events" ? t("يُكتب مباشرة", "Written directly") : "—"}</td>
                  <td className="ma-num" style={{ textAlign: "end", color: lag != null && lag > LAG_WARN_SECONDS ? "var(--danger)" : undefined }}>
                    {lag != null ? formatDurationSeconds(lag) : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="ma-cell-sub" style={{ marginBlockStart: 8 }}>
        {t(
          `أحداث في انتظار الإرسال على هذا الخادم: ${formatNumber(queued)}. قاعدة SQL تحتفظ بآخر 15 يومًا فقط؛ التاريخ الكامل في مخزن الأحداث.`,
          `Events waiting to be sent on this server: ${formatNumber(queued)}. SQL keeps only the last 15 days; the full history is in the event store.`,
        )}
        {health.grafana.stack_url ? (
          <>
            {" "}
            <a className="ma-link" href={health.grafana.stack_url} target="_blank" rel="noopener noreferrer">
              {t("فتح Grafana", "Open Grafana")}
            </a>
          </>
        ) : null}
      </p>
    </Card>
  );
}

export default function ObservabilityPage() {
  const t = useT();
  const health = useQuery(observabilityQueries.health());
  const canAudit = useCan("observability.read");

  return (
    <>
      <PageHead
        title={t("المراقبة والتتبع", "Observability")}
        sub={t(
          "ابحث بمعرّف الطلب أو التتبع لرؤية كل ما حدث فيه: التعديلات، الأحداث، مخطط التتبع، وسجلات التشغيل.",
          "Look up a request or trace id to see everything that happened in it: changes, events, the trace waterfall and the logs.",
        )}
        actions={<Button sm icon="refresh" label={t("تحديث", "Refresh")} onClick={() => health.refetch()} />}
      />
      <LookupBox />

      <div className="ma-section-gap">
        {health.isLoading ? <Loading /> : <ObsError error={health.error} />}
        {health.data ? <PipelineHealthCard health={health.data} /> : null}
      </div>

      {canAudit ? (
        <div className="ma-cols ma-cols--2 ma-section-gap">
          <Card title={t("مستكشف التدقيق", "Audit explorer")}>
            <p className="ma-cell-sub">{t("كل ما فعله الموظفون والوكلاء والنظام، مع ما تغيّر.", "Everything staff, agents and the system did, with what changed.")}</p>
            <AppLink className="ma-link" to="/observability/audit">{t("فتح", "Open")}</AppLink>
          </Card>
          <Card title={t("نشاط الموظفين", "Staff activity")}>
            <p className="ma-cell-sub">{t("التعديلات، القراءات الحساسة، الرفض والعمل خارج الدوام لكل موظف.", "Changes, sensitive reads, denials and off-hours work per staff member.")}</p>
            <AppLink className="ma-link" to="/observability/staff">{t("فتح", "Open")}</AppLink>
          </Card>
        </div>
      ) : null}
    </>
  );
}
