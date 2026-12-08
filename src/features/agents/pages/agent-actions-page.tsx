import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { Button, Empty, ErrorAlert, Loading, PageHead } from "@/components/ui/kit";
import { toast } from "@/components/ui/toast";
import { agentQueries, type AgentAction, type AgentActionsQuery } from "@/lib/api/agents/agents";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n";
import { ProposalCard } from "../components/proposal-card";
import { useCopilot } from "../store";

type Filter = NonNullable<AgentActionsQuery["status"]> | "all";

const FILTERS: [Filter, string, string][] = [
  ["proposed", "بانتظار موافقتك", "Waiting for you"],
  ["executed", "نُفّذت", "Done"],
  ["failed", "فشلت", "Failed"],
  ["rejected", "مرفوضة", "Rejected"],
  ["expired", "منتهية", "Expired"],
  ["all", "الكل", "All"],
];

/**
 * Every action the copilot proposed (publish, destructive, finance), across conversations. The
 * same card as in the panel: approving re-runs the dry run as you and executes only if unchanged.
 */
export default function AgentActionsPage() {
  const t = useT();
  const queryClient = useQueryClient();
  const loadThread = useCopilot((state) => state.loadThread);
  const setOpen = useCopilot((state) => state.setOpen);
  const [filter, setFilter] = useState<Filter>("proposed");
  // The API defaults to waiting proposals, so "all" is sent explicitly.
  const query: AgentActionsQuery = { status: filter, limit: 100 };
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
        title={t("موافقات المساعد", "Copilot approvals")}
        sub={t(
          "ما اقترحه مساعد العمليات من نشر أو إنهاء أو إجراء مالي. لا يُنفَّذ شيء منها قبل موافقتك.",
          "What the operations copilot proposed to publish, end or charge. Nothing here runs until you approve it.",
        )}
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

      {actions.isLoading ? <Loading /> : null}
      <ErrorAlert error={actions.error} />
      {actions.data && actions.data.length === 0 ? (
        <Empty text={filter === "proposed" ? t("لا شيء بانتظار موافقتك.", "Nothing is waiting for you.") : t("لا توجد إجراءات.", "No actions.")} />
      ) : null}
      <div className="ma-agent-actions">
        {(actions.data ?? []).map((action) => (
          <div key={action.action_id} className="ma-agent-actions__row">
            <ProposalCard action={action} />
            <Button kind="ghost" sm icon="message" label={t("افتح المحادثة", "Open conversation")} onClick={() => void openThread(action)} />
          </div>
        ))}
      </div>
    </div>
  );
}
