import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { observabilityQueries, type StaffActivityRow } from "@/lib/api";
import { formatCompact, formatDate, formatDateTime, formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { AppLink } from "@/components/ui/app-link";
import { Button, Card, Kpi, Loading, PageHead } from "@/components/ui/kit";
import { DataTable, type Column } from "@/components/ui/data-table";
import { SelectField } from "@/components/ui/select";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { ObsError } from "@/features/observability/components/shared";
import { dayOptions, realTs } from "@/features/observability/obs-utils";

function Count({ value, warn }: { value: number; warn?: boolean }) {
  return (
    <span className="ma-num" style={warn && value > 0 ? { color: "var(--danger)", fontWeight: 600 } : undefined}>
      {formatNumber(value)}
    </span>
  );
}

/**
 * Staff audit dashboard: per admin, what they did (writes, sensitive reads, exports), how much went
 * through AI agents, failures and access denials, and work outside office hours (Riyadh time).
 */
export default function StaffActivityPage() {
  const t = useT();
  const [days, setDays] = useState("30");
  const staff = useQuery(observabilityQueries.staff(Number(days)));
  const rows = staff.data?.staff ?? [];

  const totals = rows.reduce(
    (acc, row) => ({
      actions: acc.actions + row.actions,
      ai: acc.ai + row.by_ai,
      sensitive: acc.sensitive + row.sensitive_reads + row.exports,
      flagged: acc.flagged + row.denied + row.failed,
    }),
    { actions: 0, ai: 0, sensitive: 0, flagged: 0 },
  );

  const chartConfig = {
    actions: { label: t("إجراءات", "Actions"), color: "var(--sky)" },
    by_ai: { label: t("عبر الوكلاء", "By AI agents"), color: "var(--purple)" },
    failed: { label: t("فشلت", "Failed"), color: "var(--danger)" },
  } satisfies ChartConfig;

  const auditHref = (row: StaffActivityRow) => (row.actor_id ? `/observability/audit?actor_id=${encodeURIComponent(row.actor_id)}` : "/observability/audit");

  const columns: Column<StaffActivityRow>[] = [
    {
      key: "who",
      header: t("الموظف", "Staff member"),
      cell: (row) => (
        <AppLink to={auditHref(row)} className="ma-link ma-link--plain">
          <span className="ma-cell-main">{row.actor_name || row.actor_email || row.actor_id?.slice(0, 8) || "—"}</span>
          {row.actor_name && row.actor_email ? (
            <>
              <br />
              <bdi className="ma-cell-sub">{row.actor_email}</bdi>
            </>
          ) : null}
        </AppLink>
      ),
      exportValue: (row) => row.actor_email || row.actor_id,
    },
    { key: "actions", header: t("الإجراءات", "Actions"), align: "end", sortable: true, sortValue: (r) => r.actions, cell: (r) => <Count value={r.actions} />, exportKind: "number", exportValue: (r) => r.actions },
    { key: "writes", header: t("تعديلات", "Writes"), align: "end", sortable: true, sortValue: (r) => r.writes, cell: (r) => <Count value={r.writes} />, exportKind: "number", exportValue: (r) => r.writes },
    { key: "sensitive", header: t("قراءات حساسة", "Sensitive reads"), align: "end", sortable: true, sortValue: (r) => r.sensitive_reads, cell: (r) => <Count value={r.sensitive_reads} />, exportKind: "number", exportValue: (r) => r.sensitive_reads },
    { key: "exports", header: t("تصدير", "Exports"), align: "end", sortable: true, sortValue: (r) => r.exports, cell: (r) => <Count value={r.exports} />, exportKind: "number", exportValue: (r) => r.exports },
    { key: "ai", header: t("عبر الوكلاء", "By AI"), align: "end", sortable: true, sortValue: (r) => r.by_ai, cell: (r) => <Count value={r.by_ai} />, exportKind: "number", exportValue: (r) => r.by_ai },
    { key: "failed", header: t("فشلت", "Failed"), align: "end", sortable: true, sortValue: (r) => r.failed, cell: (r) => <Count value={r.failed} warn />, exportKind: "number", exportValue: (r) => r.failed },
    {
      key: "denied",
      header: t("رُفضت", "Denied"),
      align: "end",
      sortable: true,
      sortValue: (r) => r.denied,
      cell: (r) => (
        <span title={r.denied_kinds.join(", ")}>
          <Count value={r.denied} warn />
        </span>
      ),
      exportKind: "number",
      exportValue: (r) => r.denied,
    },
    { key: "off", header: t("خارج الدوام", "Off-hours"), align: "end", sortable: true, sortValue: (r) => r.off_hours, cell: (r) => <Count value={r.off_hours} />, exportKind: "number", exportValue: (r) => r.off_hours },
    { key: "days", header: t("أيام نشطة", "Active days"), align: "end", cell: (r) => <Count value={r.active_days} />, exportKind: "number", exportValue: (r) => r.active_days },
    { key: "last", header: t("آخر إجراء", "Last action"), sortable: true, sortValue: (r) => r.last_action, cell: (r) => formatDateTime(realTs(r.last_action)), exportKind: "datetime", exportValue: (r) => realTs(r.last_action) },
    {
      key: "top",
      header: t("أكثر الإجراءات", "Top actions"),
      cell: (r) => (
        <bdi className="ma-cell-sub" title={r.top_actions.join("\n")}>
          {r.top_actions.slice(0, 2).join(" · ") || "—"}
        </bdi>
      ),
      exportValue: (r) => r.top_actions.join(", "),
    },
  ];

  return (
    <>
      <PageHead
        title={t("نشاط الموظفين", "Staff activity")}
        sub={t(
          "تدقيق عمل الفريق: التعديلات، القراءات الحساسة والتصدير، ما تم عبر وكلاء الذكاء الاصطناعي، المحاولات المرفوضة، والعمل خارج الدوام (بتوقيت الرياض، قبل 7 صباحًا أو بعد 10 مساءً).",
          "Team audit: changes, sensitive reads and exports, work done through AI agents, denied attempts and off-hours work (Riyadh time, before 07:00 or from 22:00).",
        )}
        actions={
          <>
            <SelectField label={t("المدة", "Range")} value={days} onChange={setDays} options={dayOptions(t).slice(1)} />
            <Button sm icon="refresh" label={t("تحديث", "Refresh")} onClick={() => staff.refetch()} />
          </>
        }
      />

      <ObsError error={staff.error} fallback={{ href: "/access/security", label: t("صفحة الأمن", "Security page") }} />

      {staff.isLoading ? <Loading /> : null}

      {staff.data ? (
        <>
          <div className="ma-kpis">
            <Kpi label={t("إجراءات الموظفين", "Staff actions")} value={<span className="ma-num">{formatNumber(totals.actions)}</span>} icon="clipboard" field="var(--sky)" />
            <Kpi
              label={t("عبر وكلاء الذكاء الاصطناعي", "Through AI agents")}
              value={<span className="ma-num">{totals.actions ? `${Math.round((totals.ai / totals.actions) * 100)}%` : "—"}</span>}
              icon="sparkle"
              field="var(--purple)"
            />
            <Kpi label={t("قراءات حساسة وتصدير", "Sensitive reads & exports")} value={<span className="ma-num">{formatNumber(totals.sensitive)}</span>} icon="eye" field="var(--coral)" />
            <Kpi label={t("فشل أو رفض", "Failed or denied")} value={<span className="ma-num">{formatNumber(totals.flagged)}</span>} icon="alert" field="var(--danger)" />
          </div>

          <Card title={t("النشاط اليومي", "Daily activity")} className="ma-section-gap">
            {staff.data.daily.length ? (
              <ChartContainer config={chartConfig} className="h-[220px] w-full" dir="ltr">
                <BarChart data={staff.data.daily} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} tickFormatter={(value: string) => formatDate(String(value)).slice(0, 6)} />
                  <YAxis width={48} tickLine={false} axisLine={false} tickFormatter={(value: number) => formatCompact(value)} />
                  <ChartTooltip
                    cursor={{ fill: "var(--line)", fillOpacity: 0.25 }}
                    content={<ChartTooltipContent labelFormatter={(label) => formatDate(String(label))} valueFormatter={(value) => formatNumber(Number(value))} />}
                  />
                  <Bar dataKey="actions" fill="var(--color-actions)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="by_ai" fill="var(--color-by_ai)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="failed" fill="var(--color-failed)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ChartContainer>
            ) : (
              <p className="ma-cell-sub">{t("لا نشاط في هذه المدة.", "No activity in this range.")}</p>
            )}
          </Card>

          <Card flush className="ma-section-gap">
            <DataTable
              columns={columns}
              rows={rows}
              empty={t("لا نشاط للموظفين في هذه المدة.", "No staff activity in this range.")}
              exportConfig={{ filename: "staff-activity", title: t("نشاط الموظفين", "Staff activity"), pdf: true }}
            />
          </Card>
        </>
      ) : null}
    </>
  );
}
