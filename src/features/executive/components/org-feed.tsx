import { useQuery } from "@tanstack/react-query";

import { Badge, Card, Empty, ErrorAlert, Loading } from "@/components/ui/kit";
import { executiveQueries, type KpiValue, type OrgChart, type OrgMessage } from "@/lib/api/agents/executive";
import { formatDateTime } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { ALERT_RULES, formatKpi, MESSAGE_TYPES } from "../format";

/** KPI alerts from the engine's rules (last 7 days against the stored snapshots). */
export function AlertsCard({ metrics, currency }: { metrics: Map<string, KpiValue>; currency: string }) {
  const t = useT();
  const isAr = useLang() === "ar";
  const alerts = useQuery(executiveQueries.alerts());
  const list = alerts.data?.alerts ?? [];
  return (
    <Card title={t("تنبيهات المؤشرات", "KPI alerts")} className="ma-exec__alerts">
      {alerts.isLoading ? <Loading /> : null}
      {alerts.error ? <ErrorAlert error={alerts.error} /> : null}
      {alerts.data && list.length === 0 ? (
        <Empty icon="check" text={t("لا تنبيهات في آخر 7 أيام.", "No alerts in the last 7 days.")} />
      ) : null}
      <ul className="ma-exec__list">
        {list.map((alert) => {
          const metric = metrics.get(alert.metric);
          const unit = metric?.unit ?? "count";
          const rule = ALERT_RULES[alert.kind];
          return (
            <li key={`${alert.metric}-${alert.kind}`} className="ma-exec__alert">
              <Badge
                def={{
                  label:
                    alert.severity === "critical"
                      ? { ar: "حرج", en: "Critical" }
                      : alert.severity === "serious"
                        ? { ar: "خطير", en: "Serious" }
                        : { ar: "تحذير", en: "Warning" },
                  tone: alert.severity === "warning" ? "warning" : "danger",
                }}
              />
              <div>
                <strong>{metric?.label ?? alert.metric}</strong>
                <p className="ma-exec__muted">
                  {rule ? t(rule[0], rule[1]) : alert.rule} · {t("القيمة", "value")} {formatKpi(alert.value, unit, currency, isAr)}
                  {alert.baseline != null ? ` · ${t("المتوسط", "average")} ${formatKpi(alert.baseline, unit, currency, isAr)}` : ""}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** What moved inside the organization: approvals requested, objectives assigned, alerts raised. */
export function MessagesCard({ chart }: { chart: OrgChart }) {
  const t = useT();
  const messages = useQuery(executiveQueries.messages());
  const names = new Map<string, [string, string]>([
    ["human", ["الإدارة التنفيذية", "Executive"]],
    ["kpi_engine", ["محرك المؤشرات", "KPI engine"]],
    ["scheduler", ["الجدولة", "Scheduler"]],
    [chart.ceo.key, [chart.ceo.title, chart.ceo.title]],
    ...chart.departments.map((d) => [d.key, [d.title, d.title]] as [string, [string, string]]),
  ]);
  const party = (key: string) => {
    const name = names.get(key);
    return name ? t(name[0], name[1]) : key;
  };
  return (
    <Card title={t("سجل المراسلات", "Organization log")} className="ma-exec__messages">
      {messages.isLoading ? <Loading /> : null}
      {messages.error ? <ErrorAlert error={messages.error} /> : null}
      {messages.data && messages.data.length === 0 ? <Empty text={t("لا مراسلات بعد.", "No messages yet.")} /> : null}
      <ul className="ma-exec__list">
        {(messages.data ?? []).map((message) => {
          const type = MESSAGE_TYPES[message.type] ?? [message.type, message.type];
          return (
            <li key={message.message_id} className="ma-exec__message">
              <div className="ma-exec__message-head">
                <strong>{t(type[0], type[1])}</strong>
                {message.delivery_status === "failed" ? (
                  <Badge def={{ label: { ar: "تعذر التسليم", en: "Not delivered" }, tone: "danger" }} />
                ) : null}
              </div>
              <span className="ma-exec__muted">
                {party(message.sender)} {t("←", "→")} {party(message.recipient)} · {formatDateTime(message.created_at)}
              </span>
              {summary(message) ? <p dir="auto">{summary(message)}</p> : null}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function summary(message: OrgMessage): string | null {
  const payload = (message.payload ?? {}) as Record<string, unknown>;
  for (const key of ["title", "summary", "subject", "reason", "metric"]) {
    const value = payload[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  return null;
}
