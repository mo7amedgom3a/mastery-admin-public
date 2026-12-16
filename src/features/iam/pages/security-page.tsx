import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

import {
  securityQueries,
  type RiskyCustomer,
  type SecurityEvent,
  type SecurityFinding,
} from "@/lib/api";
import { AUTHENTICATOR_MFA_VISIBLE } from "@/config/features";
import { useT } from "@/lib/i18n";
import { formatDateTime } from "@/lib/format";
import { Badge, Bars, Button, Card, Empty, ErrorAlert, Kpi, Loading, PageHead } from "@/components/ui/kit";
import { DataTable, type Column } from "@/components/ui/data-table";
import { SelectField } from "@/components/ui/select";
import { useCopilot } from "@/features/agents/store";

import { severityBadge } from "../components/policy-utils";
import { RiskBadge } from "../components/security-cards";

const EVENT_KINDS: Record<string, { ar: string; en: string }> = {
  admin_login_failed: { ar: "فشل دخول مشرف", en: "Admin login failed" },
  admin_login_locked: { ar: "قفل دخول مشرف", en: "Admin login locked" },
  admin_permission_denied: { ar: "رفض لعدم الصلاحية", en: "Refused: missing scope" },
  admin_policy_denied: { ar: "رفض بسياسة", en: "Refused by a policy" },
  admin_rate_limited: { ar: "تجاوز حد الطلبات", en: "Rate limited" },
  break_glass_used: { ar: "استخدام صلاحية الطوارئ", en: "Break-glass used" },
  admin_mfa_failed: { ar: "رمز تحقق ثنائي خاطئ", en: "Wrong MFA code" },
  admin_mfa_changed: { ar: "تغيير التحقق الثنائي", en: "MFA changed" },
};

function kindLabel(kind: string) {
  return EVENT_KINDS[kind] ?? { ar: kind, en: kind };
}

export default function SecurityPage() {
  const t = useT();
  const [days, setDays] = useState(7);
  const overview = useQuery(securityQueries.overview(days));
  const findings = useQuery(securityQueries.findings(days));
  const risky = useQuery(securityQueries.risky(Math.max(days, 30)));
  const [kind, setKind] = useState("");
  const events = useQuery(securityQueries.events({ days, kind: kind || undefined, limit: 100 }));
  const openWith = useCopilot((state) => state.openWith);

  const admins = overview.data?.admins;
  const refused =
    (overview.data?.events_by_kind.admin_permission_denied ?? 0) + (overview.data?.events_by_kind.admin_policy_denied ?? 0);

  return (
    <>
      <PageHead
        title={t("الأمن والتدقيق", "Security & audit")}
        sub={t(
          "ما يحتاج انتباهك: محاولات الدخول، الطلبات المرفوضة، نشاط الموظفين، والعملاء ذوو السلوك المريب.",
          "What needs attention: sign-in attempts, refused requests, employee activity and customers behaving suspiciously.",
        )}
        actions={
          <>
            <SelectField
              label={t("الفترة", "Window")}
              value={String(days)}
              onChange={(value) => setDays(Number(value))}
              options={[
                { value: "1", label: t("آخر 24 ساعة", "Last 24 hours") },
                { value: "7", label: t("آخر 7 أيام", "Last 7 days") },
                { value: "30", label: t("آخر 30 يومًا", "Last 30 days") },
                { value: "90", label: t("آخر 90 يومًا", "Last 90 days") },
              ]}
            />
            <Button kind="primary" icon="sparkle" label={t("اسأل وكيل الأمن", "Ask the security agent")} onClick={() => openWith("security")} />
          </>
        }
      />

      <ErrorAlert error={overview.error} title={t("تعذّر تحميل الملخص", "Couldn't load the overview")} />
      <div className="ma-cols ma-cols--4 ma-section-gap">
        <Kpi label={t("ملاحظات أمنية", "Findings")} value={findings.data?.items.length ?? "—"} icon="alert" field="var(--coral)" />
        <Kpi label={t("طلبات مرفوضة", "Refused requests")} value={refused} icon="lock" field="var(--yellow)" />
        <Kpi
          label={t("فشل دخول المشرفين", "Failed admin logins")}
          value={overview.data?.events_by_kind.admin_login_failed ?? 0}
          meta={t(`قفل: ${overview.data?.events_by_kind.admin_login_locked ?? 0}`, `Locked: ${overview.data?.events_by_kind.admin_login_locked ?? 0}`)}
          icon="key"
          field="var(--purple)"
        />
        <Kpi
          label={
            AUTHENTICATOR_MFA_VISIBLE
              ? t("مشرفون بصلاحيات عالية بلا تحقق ثنائي", "Privileged admins without MFA")
              : t("مشرفون بصلاحيات عالية", "Privileged admins")
          }
          value={!admins ? "—" : AUTHENTICATOR_MFA_VISIBLE ? `${admins.privileged_without_mfa} / ${admins.privileged}` : admins.privileged}
          meta={admins ? t(`خاملون 30 يومًا: ${admins.dormant_30d}`, `Dormant 30 days: ${admins.dormant_30d}`) : undefined}
          icon="shield"
          field="var(--teal)"
        />
      </div>

      <div className="ma-cols ma-cols--2 ma-section-gap">
        <Card title={t("الملاحظات", "Findings")}>
          {findings.isLoading ? <Loading /> : <FindingsList items={findings.data?.items ?? []} />}
        </Card>
        <Card title={t("الأحداث حسب النوع", "Events by kind")}>
          {overview.data && Object.keys(overview.data.events_by_kind).length ? (
            <Bars
              rows={Object.entries(overview.data.events_by_kind)
                .sort((a, b) => b[1] - a[1])
                .map(([key, value]) => ({ label: t(kindLabel(key).ar, kindLabel(key).en), value }))}
            />
          ) : (
            <Empty icon="shield" text={t("لا أحداث أمنية في الفترة.", "No security events in the window.")} />
          )}
        </Card>
      </div>

      <div className="ma-section-gap">
        <RiskyCustomers rows={risky.data?.items ?? []} loading={risky.isLoading} error={risky.error} />
      </div>

      <div className="ma-section-gap">
        <EventsTable
          rows={events.data?.items ?? []}
          loading={events.isLoading}
          error={events.error}
          toolbar={
            <SelectField
              label={t("النوع", "Kind")}
              value={kind}
              onChange={setKind}
              options={[
                { value: "", label: t("كل الأنواع", "All kinds") },
                ...Object.entries(EVENT_KINDS).map(([value, label]) => ({ value, label: t(label.ar, label.en) })),
              ]}
            />
          }
        />
      </div>
    </>
  );
}

function subjectHref(subject: { type: string; id: string }): string | null {
  if (subject.type === "admin_user" || subject.type === "admin") return `/access/users/${subject.id}`;
  if (subject.type === "customer") return `/customers/${encodeURIComponent(`b2c:${subject.id}`)}`;
  return null;
}

function FindingsList({ items }: { items: SecurityFinding[] }) {
  const t = useT();
  if (!items.length) return <Empty icon="check" text={t("لا ملاحظات. كل شيء يبدو سليمًا.", "No findings. Everything looks fine.")} />;
  return (
    <ul className="ma-stack" style={{ gap: "var(--space-3)" }}>
      {items.slice(0, 20).map((finding, index) => (
        <li key={`${finding.key}-${index}`}>
          <div className="ma-row" style={{ justifyContent: "flex-start", gap: 8 }}>
            <Badge def={severityBadge(finding.severity)} />
            <span>{t(finding.title.ar ?? finding.title.en, finding.title.en ?? finding.title.ar)}</span>
          </div>
          <div className="ma-cell-sub">
            {finding.subjects.slice(0, 5).map((subject) => {
              const href = subjectHref(subject);
              return href ? (
                <Link key={subject.id} to={href} style={{ marginInlineEnd: 8 }}>
                  {subject.label || subject.id}
                </Link>
              ) : (
                <span key={subject.id} style={{ marginInlineEnd: 8 }}>{subject.label || subject.id}</span>
              );
            })}
            {finding.suggested?.why ? <span>· {t("المقترح:", "Suggested:")} {String(finding.suggested.why)}</span> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

function RiskyCustomers({ rows, loading, error }: { rows: RiskyCustomer[]; loading: boolean; error: unknown }) {
  const t = useT();
  const columns: Column<RiskyCustomer>[] = [
    {
      key: "customer",
      header: t("العميل", "Customer"),
      cell: (row) => (
        <Link to={`/customers/${encodeURIComponent(`b2c:${row.customer_id}`)}`}>
          <span className="ma-cell-main">{row.full_name || row.email || row.customer_id}</span>
          <span className="ma-cell-sub" dir="ltr">{row.email}</span>
        </Link>
      ),
      exportValue: (row) => row.email ?? row.customer_id,
    },
    { key: "score", header: t("الخطورة", "Risk"), cell: (row) => <RiskBadge level={row.level} score={row.score} />, sortable: true, sortValue: (row) => row.score },
    {
      key: "reasons",
      header: t("الأسباب", "Reasons"),
      cell: (row) => row.reasons.map((reason) => t(reason.label.ar ?? reason.code, reason.label.en ?? reason.code)).join(" · "),
    },
  ];
  return (
    <Card title={t("عملاء بسلوك يستحق المراجعة", "Customers worth a look")} flush>
      <DataTable
        columns={columns}
        rows={rows}
        loading={loading}
        error={error}
        initialSort={{ key: "score", dir: "desc" }}
        empty={t("لا عملاء بدرجة خطورة في الفترة.", "No customer with a risk score in the window.")}
      />
    </Card>
  );
}

function EventsTable({
  rows,
  loading,
  error,
  toolbar,
}: {
  rows: SecurityEvent[];
  loading: boolean;
  error: unknown;
  toolbar: ReactNode;
}) {
  const t = useT();
  const columns: Column<SecurityEvent>[] = [
    { key: "occurred_at", header: t("الوقت", "When"), cell: (row) => formatDateTime(row.occurred_at), exportValue: (row) => row.occurred_at },
    { key: "kind", header: t("الحدث", "Event"), cell: (row) => t(kindLabel(row.kind).ar, kindLabel(row.kind).en) },
    { key: "severity", header: t("الأهمية", "Severity"), cell: (row) => <Badge def={severityBadge(row.severity)} /> },
    {
      key: "subject",
      header: t("من", "Who"),
      cell: (row) =>
        row.subject_type === "admin" && row.subject_key ? (
          <Link to={`/access/users/${row.subject_key}`}>{row.admin_name || row.admin_email || row.subject_key}</Link>
        ) : (
          <span className="ma-muted">{row.subject_type}</span>
        ),
    },
    {
      key: "where",
      header: t("من أين", "From"),
      cell: (row) => (
        <span dir="ltr">
          {[row.country, row.ip_prefix].filter(Boolean).join(" · ") || "—"}
        </span>
      ),
    },
    {
      key: "path",
      header: t("الطلب", "Request"),
      cell: (row) => (
        <span className="ma-cell-sub" dir="ltr">
          {[row.method, row.path].filter(Boolean).join(" ") || "—"}
        </span>
      ),
    },
  ];
  return (
    <Card title={t("سجل الأحداث الأمنية", "Security event log")} flush>
      <DataTable
        columns={columns}
        rows={rows}
        loading={loading}
        error={error}
        toolbar={toolbar}
        empty={t("لا أحداث مطابقة.", "No matching events.")}
      />
    </Card>
  );
}
