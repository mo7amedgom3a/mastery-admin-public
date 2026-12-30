import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { flowKeys, flowQueries, listWorkflowRuns, setWorkflowStatus, type Workflow, type WorkflowRun } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { customerHref } from "@/lib/refs";
import { AppLink } from "@/components/ui/app-link";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import type { Column } from "@/components/ui/data-table";
import { Alert, Badge, Button, ErrorAlert, Loading } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { PagedList } from "@/components/ui/paged-list";
import { toast } from "@/components/ui/toast";
import { waError, waTime } from "@/features/whatsapp/lib";
import { ACTION_LABEL, RUN_STATUS, WORKFLOW_STATUS, flowErrors, flowReason, named, stepWords, waitWords } from "./labels";
import { WorkflowDialog, type Draft } from "./workflow-dialog";

/** The automations. `start`: a tag to begin a new one from, chosen on the tags tab. */
export function Workflows({ start, onStarted }: { start: string | null; onStarted: () => void }) {
  const t = useT();
  const canWrite = useCan("emailCampaigns.write");
  const list = useQuery(flowQueries.workflows());
  const tags = useQuery(flowQueries.tags());
  const stages = useQuery(flowQueries.stages());
  const [choosing, setChoosing] = useState(false);
  const [editing, setEditing] = useState<{ item: Workflow | null; start: Draft } | null>(null);
  if (list.isLoading || tags.isLoading || stages.isLoading) return <Loading />;
  if (!list.data || !tags.data || !stages.data) return <ErrorAlert error={list.error ?? tags.error ?? stages.error} />;
  const { items, starters, placeholders } = list.data;
  const fromTag = tags.data.items.find((tag) => tag.tag_id === start);
  const picking = choosing || Boolean(fromTag);
  const close = () => { setChoosing(false); onStarted(); };
  const begin = (draft: Draft) => { close(); setEditing({ item: null, start: draft }); };
  const offered = fromTag ? starters.filter((row) => row.tag_id === fromTag.tag_id) : starters;
  const nameOf = (id: string | undefined) => tags.data.items.find((tag) => tag.tag_id === id)?.name ?? stages.data.items.find((stage) => stage.stage_id === id)?.name ?? "";
  return (
    <div className="ma-em-stack">
      <div className="ma-em-row">
        <p className="ma-em-stat">
          {t("كل أتمتة خطوات تعمل وحدها على من يأخذ وسمًا أو يصل إلى مرحلة. قبل كل خطوة نتحقق أن العميل ما زال فيها.", "Each automation is a set of steps that run by themselves for whoever gets a tag or reaches a stage. Before every step we check the customer is still there.")}
        </p>
        {canWrite ? <Button kind="primary" icon="plus" label={t("أتمتة جديدة", "New automation")} onClick={() => setChoosing(true)} /> : null}
      </div>
      {items.length ? items.map((item) => (
        <WorkflowRow key={item.workflow_id} item={item} nameOf={nameOf} trigger={(item.trigger_kind === "tag" ? tags.data.items.find((tag) => tag.tag_id === item.trigger_id) : stages.data.items.find((stage) => stage.stage_id === item.trigger_id)) ?? null}
          onEdit={() => setEditing({ item, start: {} })} />
      )) : <p className="ma-em-stat">{t("لا أتمتة بعد. ابدأ من واحدة جاهزة.", "No automations yet. Start from a ready one.")}</p>}
      <Modal open={picking} onOpenChange={(open) => (open ? null : close())} title={fromTag ? t(`أتمتة على «${fromTag.name}»`, `Automate “${fromTag.name}”`) : t("ابدأ من أتمتة جاهزة", "Start from a ready automation")}>
        <div className="ma-em-presets">
          {offered.map((row) => (
            <button key={row.key} type="button" className="ma-em-var" onClick={() => begin({ name: row.name, trigger_kind: "tag", trigger_id: row.tag_id, steps: row.steps })}>
              <strong>{row.name}</strong>
              <span>{row.description}</span>
            </button>
          ))}
          <button type="button" className="ma-em-var" onClick={() => begin(fromTag ? { trigger_kind: "tag", trigger_id: fromTag.tag_id } : {})}>
            <strong>{t("من الصفر", "From scratch")}</strong>
            <span>{t("اختر أنت البداية والخطوات.", "Choose the start and the steps yourself.")}</span>
          </button>
        </div>
      </Modal>
      {editing ? <WorkflowDialog key={editing.item?.workflow_id ?? "new"} {...editing} tags={tags.data.items} stages={stages.data.items} placeholders={placeholders} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}

function WorkflowRow({ item, trigger, nameOf, onEdit }: { item: Workflow; trigger: Parameters<typeof named>[0] | null; nameOf: (id: string | undefined) => string; onEdit: () => void }) {
  const t = useT();
  const canWrite = useCan("emailCampaigns.write");
  const canSend = useCan("emailCampaigns.send");
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState<"on" | "remove" | null>(null);
  const [runs, setRuns] = useState(false);
  const on = item.status === "active";
  const change = useMutation({
    mutationFn: (status: "paused" | "archived") => setWorkflowStatus(item.workflow_id, { status, revision: item.revision }),
    onSuccess: (_, status) => {
      void queryClient.invalidateQueries({ queryKey: flowKeys.all });
      toast.success(status === "paused" ? t("أُوقفت، وخرج منها من كان في الطريق", "It's off, and everyone on the way has left it") : t("حُذفت", "Removed"));
    },
    onError: (error) => toast.error(t("تعذّر التغيير", "Couldn't change it"), waError(error)),
    onSettled: () => setAsking(null),
  });
  const { customers, running, written, bought } = item.results;
  return (
    <section className="ma-em-offer" aria-label={item.name}>
      <div className="ma-em-offer__head">
        <span className="ma-em-row"><strong>{item.name}</strong><Badge def={WORKFLOW_STATUS[item.status]} /></span>
        <span className="ma-em-row">
          {canSend ? (
            on ? <Button sm label={t("إيقاف", "Turn off")} disabled={change.isPending} onClick={() => change.mutate("paused")} />
              : <Button sm kind="primary" label={t("تشغيل", "Turn on")} disabled={item.problems.length > 0} onClick={() => setAsking("on")} />
          ) : null}
          <Button sm icon={canWrite && !on ? "edit" : "eye"} label={canWrite && !on ? t("تعديل", "Edit") : t("عرض", "View")} onClick={onEdit} />
          <Button sm kind="ghost" icon="users" label={t("العملاء", "Customers")} disabled={!customers} onClick={() => setRuns(true)} />
          {canSend && !on ? <Button sm kind="ghost" icon="trash" aria-label={t(`حذف ${item.name}`, `Remove ${item.name}`)} onClick={() => setAsking("remove")} /> : null}
        </span>
      </div>
      <p className="ma-em-row">{item.trigger_kind === "tag" ? t("عند أخذ وسم", "On the tag") : t("عند دخول مرحلة", "On the stage")} {trigger ? <Badge def={named(trigger)} /> : null}</p>
      <ol className="ma-flow-summary">
        {item.steps.map((step, index) => <li key={index}><small>{waitWords(step.wait_hours, index === 0, t)}</small> {stepWords(step, nameOf, t)}</li>)}
      </ol>
      {item.problems.length ? <Alert kind="warning" title={t("أكمل هذا قبل التشغيل", "Finish this before turning it on")}><ul>{item.problems.map((problem) => <li key={problem}>{problem}</li>)}</ul></Alert> : null}
      {customers ? (
        <p className="ma-em-stat">
          {t(`دخلها ${formatNumber(customers)} عميل: ${formatNumber(running)} في الطريق، وصلت رسائل إلى ${formatNumber(written)}، واشترى منهم ${formatNumber(bought)}.`,
            `${formatNumber(customers)} customers entered: ${formatNumber(running)} on the way, ${formatNumber(written)} got a message, and ${formatNumber(bought)} of those bought.`)}
        </p>
      ) : null}
      {asking === "on" ? <TurnOn item={item} onClose={() => setAsking(null)} /> : null}
      <ConfirmModal open={asking === "remove"} onOpenChange={(open) => (open ? null : setAsking(null))} title={t("حذف هذه الأتمتة؟", "Remove this automation?")} message={item.name}
        confirmLabel={t("حذف", "Remove")} loading={change.isPending} onConfirm={() => change.mutate("archived")} />
      {runs ? <Modal open size="xl" onOpenChange={setRuns} title={item.name}><Runs id={item.workflow_id} steps={item.steps.length} /></Modal> : null}
    </section>
  );
}

/** Turning on asks who it is for: only those who get the tag from now on, or also those who have it. */
function TurnOn({ item, onClose }: { item: Workflow; onClose: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const fresh = useQuery(flowQueries.workflow(item.workflow_id));
  const [everyone, setEveryone] = useState(false);
  const turn = useMutation({
    mutationFn: () => setWorkflowStatus(item.workflow_id, { status: "active", revision: item.revision, everyone }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: flowKeys.all });
      toast.success(t("تعمل الآن", "It's on"));
      onClose();
    },
  });
  const waiting = fresh.data?.waiting ?? 0;
  const tag = item.trigger_kind === "tag";
  const errors = flowErrors(turn.error);
  return (
    <Modal open onOpenChange={onClose} title={t("تشغيل الأتمتة", "Turn the automation on")} footer={
      <>
        <Button kind="primary" label={turn.isPending ? t("جارٍ التشغيل…", "Turning on…") : t("تشغيل", "Turn on")} disabled={turn.isPending || fresh.isLoading} onClick={() => turn.mutate()} />
        <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={onClose} />
      </>
    }>
      <div className="ma-em-stack">
        <strong>{item.name}</strong>
        {fresh.isLoading ? <Loading /> : null}
        <ErrorAlert error={fresh.error} />
        {fresh.data ? (
          <div className="ma-em-stack" role="radiogroup" aria-label={t("على من تعمل", "Who it is for")}>
            <label className="ma-check">
              <input type="radio" name="flow-who" checked={!everyone} onChange={() => setEveryone(false)} />
              <span>{tag ? t("من يأخذ الوسم من الآن فقط", "Only who gets the tag from now on") : t("من يدخل المرحلة من الآن فقط", "Only who enters the stage from now on")}</span>
            </label>
            {waiting ? (
              <label className="ma-check">
                <input type="radio" name="flow-who" checked={everyone} onChange={() => setEveryone(true)} />
                <span>{tag ? t(`وأيضًا ${formatNumber(waiting)} لديهم الوسم الآن`, `Also the ${formatNumber(waiting)} who have it now`) : t(`وأيضًا ${formatNumber(waiting)} في المرحلة الآن`, `Also the ${formatNumber(waiting)} in it now`)}</span>
              </label>
            ) : null}
            {everyone ? <Alert kind="warning" title={t(`تبدأ الخطوات مع ${formatNumber(waiting)} عميل فور التشغيل.`, `The steps start for ${formatNumber(waiting)} customers right away.`)} /> : null}
          </div>
        ) : null}
        {errors.length ? <Alert kind="danger" title={t("لم تُشغّل", "It wasn't turned on")}><ul>{errors.map((error) => <li key={error}>{error}</li>)}</ul></Alert> : null}
      </div>
    </Modal>
  );
}

function Runs({ id, steps }: { id: string; steps: number }) {
  const t = useT();
  const columns: Column<WorkflowRun>[] = [
    { key: "customer", header: t("العميل", "Customer"), essential: true, exportValue: (row) => row.full_name ?? row.email, cell: (row) => <div className="ma-em-type"><AppLink to={customerHref(`b2c:${row.customer_id}`)}>{row.full_name || row.email}</AppLink><small><bdi>{row.email}</bdi></small></div> },
    { key: "status", header: t("الحالة", "Status"), exportValue: (row) => row.status, cell: (row) => <div className="ma-em-type"><span><Badge def={RUN_STATUS[row.status]} /></span>{row.reason ? <small>{flowReason(row.reason, t)}</small> : null}</div> },
    {
      key: "last", header: t("آخر خطوة", "Last step"), exportValue: (row) => row.last_action ?? "",
      cell: (row) => row.last_action ? (
        <div className="ma-em-type">
          <span>{t(ACTION_LABEL[row.last_action].ar, ACTION_LABEL[row.last_action].en)}</span>
          {row.last_status === "skipped" ? <small>{t("لم تُنفّذ", "Skipped")}{row.last_reason ? `: ${flowReason(row.last_reason, t)}` : ""}</small> : null}
        </div>
      ) : "—",
    },
    { key: "next", header: t("التالية", "Next"), exportValue: (row) => row.due_at ?? "", cell: (row) => row.status === "running" ? <div className="ma-em-type"><span>{t(`الخطوة ${row.step_index + 1} من ${steps}`, `Step ${row.step_index + 1} of ${steps}`)}</span><small>{waTime(row.due_at)}</small></div> : "—" },
    { key: "started", header: t("دخل", "Entered"), exportValue: (row) => row.started_at, cell: (row) => <span className="ma-em-stat">{waTime(row.started_at)}</span> },
  ];
  return <PagedList queryKeyBase={flowKeys.runs(id)} columns={columns} fetchPage={({ limit, offset }) => listWorkflowRuns(id, { limit, offset })} empty={t("لم يدخلها أحد بعد.", "Nobody has entered yet.")} />;
}
