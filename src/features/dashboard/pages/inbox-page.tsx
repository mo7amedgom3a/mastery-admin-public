import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";

import { apiDate } from "@/lib/dates";
import { listPaymentFailures, listReferralPayouts, listSupportTickets } from "@/lib/api";
import { apiGet } from "@/lib/api/client";
import { executivePaths, type OrgReport, type Plan, type Strategy } from "@/lib/api/agents/executive";
import { agentQueries } from "@/lib/api/agents/agents";
import { AiInboxCard } from "@/features/agents/components/ai-inbox";
import { useCan } from "@/lib/permissions";
import { inboxOrigin, originState } from "@/lib/nav-origin";
import { formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Card, PageHead } from "@/components/ui/kit";
import { Icon } from "@/components/ui/icon";

export default function InboxPage() {
  const t = useT();

  const tickets = useQuery({ queryKey: ["dashboard", "inbox", "tickets"], queryFn: () => listSupportTickets({ limit: 1 }) });
  const payouts = useQuery({ queryKey: ["dashboard", "inbox", "payouts"], queryFn: () => listReferralPayouts({ limit: 100 }) });
  const failures = useQuery({ queryKey: ["dashboard", "inbox", "failures"], queryFn: () => listPaymentFailures({ limit: 1 }) });
  // The Executive room's decisions and the CEO's reports (only for those who can open the room; the
  // API answers 404 while the AI organization is switched off, and the entries stay hidden).
  const canExec = useCan("executive.use");
  const strategies = useQuery({
    queryKey: ["dashboard", "inbox", "exec-strategies"],
    queryFn: () => apiGet<Strategy[]>(executivePaths.strategies, { query: { limit: 20 } }),
    enabled: canExec,
    retry: false,
  });
  const plans = useQuery({
    queryKey: ["dashboard", "inbox", "exec-plans"],
    queryFn: () => apiGet<Plan[]>(executivePaths.plans, { query: { limit: 20 } }),
    enabled: canExec,
    retry: false,
  });
  const reports = useQuery({
    queryKey: ["dashboard", "inbox", "exec-reports"],
    queryFn: () => apiGet<OrgReport[]>(executivePaths.reports, { query: { limit: 30 } }),
    select: (rows: OrgReport[]) => {
      const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
      return rows.filter((row) => row.author === "ceo" && row.kind !== "deliverable" && apiDate(row.created_at).getTime() >= weekAgo)
        .length;
    },
    enabled: canExec,
    retry: false,
  });
  const execOn = canExec && strategies.isSuccess;
  // The agents' own counts (404 while ADMIN_AGENTS_ENABLED is off: the section stays hidden).
  const canAgents = useCan("agents.use");
  const agentSummary = useQuery({ ...agentQueries.inboxSummary(), enabled: canAgents });
  const agentsOn = canAgents && agentSummary.isSuccess;
  const decisions =
    (strategies.data ?? []).filter((row) => row.status === "draft").length + (plans.data ?? []).filter((row) => row.status === "proposed").length;
  const ceoReports = reports.data ?? 0;

  // Legacy-system requests only: the new programme pays marketers automatically (monthly Stripe batch).
  const pendingPayouts = (payouts.data?.items ?? []).filter((row) => row.status === 1).length;

  const items = [
    { n: tickets.data?.total ?? 0, icon: "ticket", label: t("تذاكر دعم", "Support tickets"), href: "/customers/tickets" },
    { n: pendingPayouts, icon: "card", label: t("طلبات صرف عمولات", "Payout requests"), href: "/marketing/payouts" },
    { n: failures.data?.total ?? 0, icon: "alert", label: t("مدفوعات فاشلة", "Failed payments"), href: "/sales/payments" },
    ...(execOn
      ? [
          { n: decisions, icon: "star", label: t("قرارات تنفيذية بانتظارك", "Executive decisions waiting"), href: "/executive" },
          { n: ceoReports, icon: "file", label: t("تقارير الرئيس التنفيذي (7 أيام)", "CEO reports (7 days)"), href: "/executive#reports" },
        ]
      : []),
    ...(agentsOn
      ? [{ n: agentSummary.data?.pending_proposals ?? 0, icon: "check", label: t("اقتراحات المساعد بانتظار الموافقة", "Assistant proposals waiting"), href: "/ai/agents/actions" }]
      : []),
  ];

  return (
    <>
      <PageHead title={t("صندوق المهام", "Ops inbox")} sub={t("ما ينتظر فريق التشغيل الآن.", "What the operations team needs to handle now.")} />
      <Card>
        <ul className="ma-list">
          {items.map((item) => (
            <li key={item.href}>
              <Icon name={item.icon} />
              <div className="ma-list__main">
                <Link className="ma-list__title" to={item.href} state={originState(inboxOrigin)}>
                  {item.label}
                </Link>
              </div>
              <strong className="ma-num">{formatNumber(item.n)}</strong>
              <Icon name="chevronEnd" className="ma-icon-dir" />
            </li>
          ))}
        </ul>
      </Card>
      {agentsOn ? <AiInboxCard /> : null}
    </>
  );
}
