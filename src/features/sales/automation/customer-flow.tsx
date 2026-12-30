import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { flowKeys, flowQueries, moveCustomer, tagCustomer, untagCustomer, type CustomerFlow } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { Badge, Card, ErrorAlert, Field, IconButton, Loading } from "@/components/ui/kit";
import { toast } from "@/components/ui/toast";
import { waError, waTime } from "@/features/whatsapp/lib";
import { eventWords, flowReason, named } from "./labels";

const NONE = "none";

/** A customer's stage and tags, and what happened to them. The team moves and tags them from here. */
export function CustomerFlowPanel({ customerId }: { customerId: string }) {
  const t = useT();
  const canAssign = useCan("salesFlow.assign");
  const queryClient = useQueryClient();
  const flow = useQuery(flowQueries.customer(customerId));
  const stages = useQuery(flowQueries.stages());
  const tags = useQuery(flowQueries.tags());
  const change = useMutation({
    mutationFn: (run: () => Promise<CustomerFlow>) => run(),
    onSuccess: (next) => {
      queryClient.setQueryData(flowKeys.customer(customerId), next);
      void queryClient.invalidateQueries({ queryKey: flowKeys.customers() });
      void queryClient.invalidateQueries({ queryKey: flowKeys.tags() });
      void queryClient.invalidateQueries({ queryKey: flowKeys.stages() });
    },
    onError: (error) => toast.error(t("تعذّر التغيير", "Couldn't change it"), waError(error)),
  });
  if (flow.isLoading || stages.isLoading || tags.isLoading) return <Loading />;
  if (!flow.data) return <ErrorAlert error={flow.error} />;
  const { stage_id, history } = flow.data;
  const theirs = new Set(flow.data.tags.map((tag) => tag.tag_id));
  const free = (tags.data?.items ?? []).filter((tag) => tag.kind === "manual" && !theirs.has(tag.tag_id));
  const stage = stages.data?.items.find((row) => row.stage_id === stage_id);
  return (
    <div className="ma-em-stack">
      {canAssign ? (
        <fieldset className="ma-em-plain" disabled={change.isPending}>
          <div className="ma-em-filters ma-em-filters--flush">
            <Field
              id="flow-stage"
              label={t("المرحلة", "Stage")}
              value={stage_id ?? NONE}
              onChange={(next) => change.mutate(() => moveCustomer(customerId, next === NONE ? null : next))}
              options={[[NONE, t("خارج المسار", "Not on the pipeline")], ...(stages.data?.items ?? []).map((row): [string, string] => [row.stage_id, row.name])]}
            />
            {free.length ? (
              <Field
                id="flow-tag"
                label={t("أضف وسمًا", "Add a tag")}
                value={NONE}
                onChange={(next) => (next === NONE ? null : change.mutate(() => tagCustomer(customerId, next)))}
                options={[[NONE, t("اختر وسمًا", "Choose a tag")], ...free.map((tag): [string, string] => [tag.tag_id, tag.name])]}
              />
            ) : null}
          </div>
        </fieldset>
      ) : (
        <p>{t("المرحلة: ", "Stage: ")}{stage ? <Badge def={named(stage)} /> : t("خارج المسار", "Not on the pipeline")}</p>
      )}
      <div className="ma-field">
        <span className="ma-label">{t("الوسوم", "Tags")}</span>
        {flow.data.tags.length ? (
          <ul className="ma-em-chips ma-flow-tags">
            {flow.data.tags.map((tag) => (
              <li key={tag.tag_id} title={tag.kind === "system" ? t("وسم تلقائي من طلبات العميل", "Automatic, from the customer's orders") : undefined}>
                <Badge def={named(tag)} />
                {canAssign ? <IconButton icon="x" label={t(`إزالة ${tag.name}`, `Remove ${tag.name}`)} disabled={change.isPending} onClick={() => change.mutate(() => untagCustomer(customerId, tag.tag_id))} /> : null}
              </li>
            ))}
          </ul>
        ) : <p className="ma-em-stat">{t("بلا وسوم.", "No tags.")}</p>}
      </div>
      {history.length ? (
        <div className="ma-field">
          <span className="ma-label">{t("ما حدث", "What happened")}</span>
          <ol className="ma-flow-list">
            {history.map((event, index) => (
              <li key={`${event.at}-${index}`}>
                <div>{eventWords(event, t)}</div>
                <small className="ma-em-stat">
                  {[waTime(event.at), event.actor ? event.actor_name ?? t("أحد الفريق", "A team member") : null, event.reason === "staff" ? null : flowReason(event.reason, t)].filter(Boolean).join(" · ")}
                </small>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}

export function CustomerFlowCard({ customerId }: { customerId: string }) {
  const t = useT();
  return <Card title={t("المتابعة والوسوم", "Follow-up and tags")}><CustomerFlowPanel customerId={customerId} /></Card>;
}
