import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { AppLink } from "@/components/ui/app-link";
import { Button, Empty, ErrorAlert, Loading, PageHead } from "@/components/ui/kit";
import { SelectField } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { agentQueries, type AgentAction, type AgentActionsQuery } from "@/lib/api/agents/agents";
import { cn } from "@/lib/cn";
import { useLang, useT } from "@/lib/i18n";
import { ProposalCard } from "../components/proposal-card";
import { useCopilot } from "../store";

type Filter = NonNullable<AgentActionsQuery["status"]> | "all";
type Risk = NonNullable<AgentActionsQuery["risk"]> | "any";
type Source = NonNullable<AgentActionsQuery["source"]> | "any";

const FILTERS: [Filter, string, string][] = [
  ["proposed", "بانتظار الموافقة", "Waiting"],
  ["executed", "نُفّذت", "Done"],
  ["failed", "فشلت", "Failed"],
  ["rejected", "مرفوضة", "Rejected"],
  ["expired", "منتهية", "Expired"],
  ["all", "الكل", "All"],
];

const RISKS: [Risk, string, string][] = [
  ["any", "كل الأنواع", "Every kind"],
  ["finance", "مالي", "Money"],
  ["publish", "يراه العملاء", "Customer-visible"],
  ["destructive", "إنهاء أو أرشفة", "Destructive"],
  ["write", "تعديل سجل منشور", "Live record edit"],
];

const SOURCES: [Source, string, string][] = [
  ["any", "كل المصادر", "Every source"],
  ["chat", "من محادثاتك", "Your conversations"],
  ["trigger", "وكلاء الخلفية", "Background agents"],
  ["mission", "مهام المنظمة", "Organization missions"],
  ["cycle", "الدورات المجدولة", "Scheduled cycles"],
  ["mcp", "تطبيقات الذكاء الاصطناعي (MCP)", "AI apps (MCP)"],
];

/**
 * Every action the agents proposed (publish, destructive, finance): yours, plus the shared queue that
 * background agents (ticket triage, digests) and the organization's missions prepared. The same card as
 * in the panel: approving re-runs the dry run as you and executes only if unchanged. Large finance
 * proposals need a second, different admin.
 */
export default function AgentActionsPage() {
  const t = useT();
  const lang = useLang();
  const queryClient = useQueryClient();
  const loadThread = useCopilot((state) => state.loadThread);
  const setOpen = useCopilot((state) => state.setOpen);
  const [filter, setFilter] = useState<Filter>("proposed");
  const [risk, setRisk] = useState<Risk>("any");
  const [source, setSource] = useState<Source>("any");
  const [specialist, setSpecialist] = useState<string>("any");
  const specialists = useQuery(agentQueries.specialists(lang));
  // The API defaults to waiting proposals, so "all" is sent explicitly.
  const query: AgentActionsQuery = {
    status: filter,
    limit: 100,
    ...(risk !== "any" ? { risk } : {}),
    ...(source !== "any" ? { source } : {}),
    ...(specialist !== "any" ? { specialist } : {}),
  };
  const actions = useQuery(agentQueries.actions(query));

  const openThread = async (action: AgentAction) => {
    try {
      loadThread(await queryClient.fetchQuery(agentQueries.thread(action.thread_id)));
      setOpen(true);
    } catch {
      toast.error(t("تعذر فتح المحادثة", "Could not open the conversation"));
    }
  };

  return (
    <div className="ma-page">
      <PageHead
        title={t("موافقات الوكلاء", "Agent approvals")}
        sub={t(
          "ما اقترحه الوكلاء من نشر أو إنهاء أو إجراء مالي، من محادثاتك ومن وكلاء الخلفية. لا يُنفَّذ شيء قبل موافقة شخص.",
          "What the agents proposed to publish, end or charge, from your conversations and the background agents. Nothing runs until a person approves it.",
        )}
        actions={<Button kind="ghost" sm icon="list" label={t("سجل التشغيل", "Run history")} href="/ai/agents/runs" />}
      />
      <div className="ma-agent-filters" role="tablist" aria-label={t("الحالة", "Status")}>
        {FILTERS.map(([key, ar, en]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={filter === key}
            className={cn("ma-agent-filters__item", filter === key && "is-active")}
            onClick={() => setFilter(key)}
          >
            {t(ar, en)}
          </button>
        ))}
      </div>
      <div className="ma-toolbar">
        <SelectField
          label={t("النوع", "Kind")}
          value={risk}
          onChange={setRisk}
          options={RISKS.map(([value, ar, en]) => ({ value, label: t(ar, en) }))}
        />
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
      </div>

      {actions.isLoading ? <Loading /> : null}
      <ErrorAlert error={actions.error} />
      {actions.data && actions.data.length === 0 ? (
        <Empty text={filter === "proposed" ? t("لا شيء بانتظار الموافقة.", "Nothing is waiting.") : t("لا توجد إجراءات.", "No actions.")} />
      ) : null}
      <div className="ma-agent-actions">
        {(actions.data ?? []).map((action) => (
          <div key={action.action_id} className="ma-agent-actions__row">
            <ProposalCard action={action} />
            {action.source === "chat" ? (
              <Button kind="ghost" sm icon="message" label={t("افتح المحادثة", "Open conversation")} onClick={() => void openThread(action)} />
            ) : action.run_id ? (
              <AppLink className="ma-link" to={`/ai/agents/runs?run=${action.run_id}`}>
                {t("كيف وصل الوكيل إليه", "How the agent got here")}
              </AppLink>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
