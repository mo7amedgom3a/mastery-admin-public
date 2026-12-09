import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Badge, Button, Card, Empty, ErrorAlert, Loading, type BadgeDef } from "@/components/ui/kit";
import { Icon } from "@/components/ui/icon";
import { toast } from "@/components/ui/toast";
import { agentKeys, agentQueries, updateInboxItem, type InboxItem, type InboxQuery } from "@/lib/api/agents/agents";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { AgentMarkdown } from "./agent-markdown";

const KIND: Record<InboxItem["kind"], { icon: string; badge: BadgeDef }> = {
  report: { icon: "file", badge: { label: { ar: "تقرير", en: "Report" }, tone: "info" } },
  digest: { icon: "list", badge: { label: { ar: "ملخص", en: "Digest" }, tone: "info" } },
  triage: { icon: "ticket", badge: { label: { ar: "فرز تذكرة", en: "Ticket triage" }, tone: "neutral" } },
  alert: { icon: "alert", badge: { label: { ar: "تنبيه مؤشر", en: "KPI alert" }, tone: "warning" } },
  failure: { icon: "alert", badge: { label: { ar: "تعذّر التنفيذ", en: "Failed step" }, tone: "danger" } },
  decision: { icon: "star", badge: { label: { ar: "قرار", en: "Decision" }, tone: "warning" } },
};

const KINDS: [InboxQuery["kind"] | "all", string, string][] = [
  ["all", "الكل", "All"],
  ["triage", "فرز التذاكر", "Triage"],
  ["digest", "ملخصات", "Digests"],
  ["alert", "تنبيهات", "Alerts"],
  ["report", "تقارير", "Reports"],
  ["failure", "أعطال", "Failures"],
];

/**
 * What the background agents left for people: ticket triage, the failed-payment digest, KPI alerts the
 * CEO answered, cycle reports and failed steps. Items are never actions: open the linked record and
 * decide there, then mark the item done (or dismiss it).
 */
export function AiInboxCard() {
  const t = useT();
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<InboxQuery["kind"] | "all">("all");
  const query: InboxQuery = { status: "open", limit: 50, ...(kind !== "all" ? { kind } : {}) };
  const items = useQuery(agentQueries.inbox(query));
  const update = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "done" | "dismissed" | "read" }) => updateInboxItem(id, { status, unassign: false }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: agentKeys.all }),
    onError: () => toast.error(t("تعذر تحديث العنصر", "Could not update the item")),
  });

  return (
    <Card title={t("من وكلاء الذكاء الاصطناعي", "From the AI agents")}>
      <div className="ma-agent-filters" role="tablist" aria-label={t("النوع", "Kind")}>
        {KINDS.map(([key, ar, en]) => (
          <button
            key={key ?? "all"}
            type="button"
            role="tab"
            aria-selected={kind === key}
            className={cn("ma-agent-filters__item", kind === key && "is-active")}
            onClick={() => setKind(key)}
          >
            {t(ar, en)}
          </button>
        ))}
      </div>
      {items.isLoading ? <Loading /> : null}
      <ErrorAlert error={items.error} />
      {items.data && items.data.length === 0 ? <Empty text={t("لا شيء جديد من الوكلاء.", "Nothing new from the agents.")} /> : null}
      <div className="ma-ai-inbox">
        {(items.data ?? []).map((item) => {
          const def = KIND[item.kind];
          const href = typeof item.refs.href === "string" ? item.refs.href : null;
          const proposals = Array.isArray(item.refs.action_ids) ? item.refs.action_ids.length : 0;
          return (
            <article key={item.item_id} className={cn("ma-ai-inbox__item", item.severity === "high" && "is-high")}>
              <Icon name={def.icon} />
              <div>
                <strong dir="auto">{item.title}</strong>{" "}
                <Badge def={def.badge} />
                {item.severity === "high" ? <Badge def={{ label: { ar: "عاجل", en: "Urgent" }, tone: "danger" }} /> : null}
                <div className="ma-cell-sub">{formatDateTime(item.created_at)}</div>
                {item.body_md ? <InboxBody text={item.body_md} /> : null}
                {proposals ? (
                  <Link className="ma-link" to="/ai/agents/actions?source=trigger">
                    {t(`${proposals} اقتراح بانتظار الموافقة`, `${proposals} proposal(s) waiting for approval`)}
                  </Link>
                ) : null}
              </div>
              <div className="ma-ai-inbox__actions">
                {href ? <Button kind="soft" sm label={t("افتح", "Open")} href={href} onClick={() => item.status === "open" && update.mutate({ id: item.item_id, status: "read" })} /> : null}
                <Button kind="ghost" sm icon="check" label={t("تم", "Done")} disabled={update.isPending}
                  onClick={() => update.mutate({ id: item.item_id, status: "done" })} />
                <Button kind="ghost" sm icon="x" label={t("تجاهل", "Dismiss")} disabled={update.isPending}
                  onClick={() => update.mutate({ id: item.item_id, status: "dismissed" })} />
              </div>
            </article>
          );
        })}
      </div>
    </Card>
  );
}

/** The agent's report, rendered as markdown; long ones open on demand. */
function InboxBody({ text }: { text: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const long = text.length > 400;
  return (
    <div className={cn("ma-ai-inbox__body", long && !open && "is-clamped")}>
      <AgentMarkdown text={text} />
      {long ? (
        <button type="button" className="ma-link" onClick={() => setOpen((now) => !now)} aria-expanded={open}>
          {open ? t("عرض أقل", "Show less") : t("عرض التقرير كاملًا", "Show the full report")}
        </button>
      ) : null}
    </div>
  );
}
