import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { createStage, deleteStage, flowKeys, flowQueries, listFlowCustomers, moveCustomer, orderStages, updateStage, type FlowCustomer, type FlowStage } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { formatUsdAmount } from "@/lib/usd";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { customerHref } from "@/lib/refs";
import { AppLink } from "@/components/ui/app-link";
import { KanbanBoard } from "@/components/ui/kanban-board";
import { Badge, Button, ErrorAlert, IconButton, Loading } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { SearchBox } from "@/components/ui/paged-list";
import { SelectField } from "@/components/ui/select";
import { waError, waTime } from "@/features/whatsapp/lib";
import { CustomerFlowPanel } from "./customer-flow";
import { LabelForm } from "./label-form";
import { named } from "./labels";

const ALL = "all";

/** The sales board: a column per stage. Buying moves a customer to «اشترى» by itself; the rest is the team's. */
export function Pipeline() {
  const t = useT();
  const canAssign = useCan("salesFlow.assign");
  const canWrite = useCan("emailCampaigns.write");
  const stages = useQuery(flowQueries.stages());
  const tags = useQuery(flowQueries.tags());
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [tag, setTag] = useState(ALL);
  const [managing, setManaging] = useState(false);
  const [open, setOpen] = useState<FlowCustomer | null>(null);
  if (stages.isLoading) return <Loading />;
  if (!stages.data) return <ErrorAlert error={stages.error} />;
  const stageName = (code: string) => stages.data.items.find((stage) => stage.code === code)?.name ?? "";
  const params = { q: q || undefined, tag_id: tag === ALL ? undefined : tag };
  return (
    <div className="ma-em-stack">
      <p className="ma-em-stat">
        {t(`يدخل العميل «${stageName("new")}» وحده عندما يتوقف قبل الدفع، وينتقل إلى «${stageName("won")}» عند الشراء. بقية المراحل تنقله إليها أنت.`, `A customer enters “${stageName("new")}” by themselves when they stop before paying, and moves to “${stageName("won")}” when they buy. You move them through the rest.`)}
      </p>
      <div className="ma-em-row">
        <SearchBox placeholder={t("ابحث بالاسم أو البريد أو الجوال", "Search by name, e-mail or phone")} value={text} onChange={setText} onSubmit={(value: string) => setQ(value.trim())} />
        <SelectField label={t("الوسم", "Tag")} value={tag} onChange={setTag}
          options={[{ value: ALL, label: t("كل الوسوم", "Any tag") }, ...(tags.data?.items ?? []).map((row) => ({ value: row.tag_id, label: row.name }))]} />
        {canWrite ? <Button sm icon="settings" label={t("المراحل", "Stages")} onClick={() => setManaging(true)} /> : null}
      </div>
      <KanbanBoard<FlowCustomer>
        columns={stages.data.items.map((stage) => ({ value: stage.stage_id, label: stage.name }))}
        getId={(row) => row.customer_id}
        getStage={(row) => row.stage_id ?? ""}
        canMove={canAssign}
        move={(row, stage) => moveCustomer(row.customer_id, stage)}
        queryKey={[...flowKeys.customers(), "board", params]}
        fetchPage={(stage, offset) => listFlowCustomers({ ...params, stage_id: stage, limit: 20, offset })}
        invalidateKeys={[flowKeys.customers(), flowKeys.stages()]}
        renderCard={(row) => (
          <>
            <div className="ma-em-type">
              <AppLink to={customerHref(`b2c:${row.customer_id}`)}>{row.full_name || row.email}</AppLink>
              <small><bdi>{row.email}</bdi></small>
              {row.whatsapp || row.phone ? <small><bdi dir="ltr">{row.whatsapp ?? row.phone}</bdi></small> : null}
            </div>
            {row.order ? <p className="ma-em-stat">{row.order.title || "—"} · <bdi>{formatUsdAmount(row.order.amount, row.order)}</bdi></p> : null}
            {row.tags.length ? <div className="ma-em-chips">{row.tags.map((item) => <Badge key={item.tag_id} def={named(item)} />)}</div> : null}
            <div className="ma-em-row">
              <Button sm kind="ghost" icon="history" label={t("الوسوم والسجل", "Tags and history")} aria-label={t(`الوسوم والسجل: ${row.full_name || row.email}`, `Tags and history: ${row.full_name || row.email}`)} onClick={() => setOpen(row)} />
              {row.moved_at ? <small className="ma-em-stat">{waTime(row.moved_at)}</small> : null}
            </div>
          </>
        )}
      />
      {open ? (
        <Modal open onOpenChange={() => setOpen(null)} title={open.full_name || open.email}>
          <CustomerFlowPanel customerId={open.customer_id} />
        </Modal>
      ) : null}
      <Modal open={managing} onOpenChange={setManaging} title={t("مراحل المسار", "Pipeline stages")}>
        <StagesEditor stages={stages.data.items} />
      </Modal>
    </div>
  );
}

function StagesEditor({ stages }: { stages: FlowStage[] }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<string | null>(null);
  const change = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSuccess: () => {
      setEditing(null);
      return queryClient.invalidateQueries({ queryKey: flowKeys.stages() });
    },
  });
  const swap = (index: number, by: number) => {
    const ids = stages.map((stage) => stage.stage_id);
    [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
    change.mutate(() => orderStages(ids));
  };
  const edit = (id: string | null) => { change.reset(); setEditing(id); };
  return (
    <div className="ma-em-stack">
      <ul className="ma-flow-list">
        {stages.map((stage, index) => (
          <li key={stage.stage_id}>
            {editing === stage.stage_id ? (
              <LabelForm id="stage" start={stage} busy={change.isPending} error={change.error} submit={t("حفظ", "Save")}
                onSubmit={({ name, color }) => change.mutate(() => updateStage(stage.stage_id, { name, color }))} onCancel={() => edit(null)} />
            ) : (
              <div className="ma-flow-row">
                <span className="ma-em-row"><Badge def={named(stage)} /><small className="ma-em-stat">{t(`${formatNumber(stage.customers)} عميل`, `${formatNumber(stage.customers)} customers`)}</small></span>
                <span className="ma-em-row">
                  <IconButton icon="up" label={t(`تقديم ${stage.name}`, `Move ${stage.name} earlier`)} disabled={!index || change.isPending} onClick={() => swap(index, -1)} />
                  <IconButton icon="down" label={t(`تأخير ${stage.name}`, `Move ${stage.name} later`)} disabled={index === stages.length - 1 || change.isPending} onClick={() => swap(index, 1)} />
                  <IconButton icon="edit" label={t(`تعديل ${stage.name}`, `Edit ${stage.name}`)} onClick={() => edit(stage.stage_id)} />
                  {stage.code === "new" || stage.code === "won" ? null : (
                    <IconButton icon="trash" label={t(`حذف ${stage.name}`, `Delete ${stage.name}`)} disabled={change.isPending} onClick={() => change.mutate(() => deleteStage(stage.stage_id))} />
                  )}
                </span>
              </div>
            )}
          </li>
        ))}
      </ul>
      {editing === "new" ? (
        <LabelForm id="stage" busy={change.isPending} error={change.error} submit={t("إضافة", "Add")} onSubmit={({ name, color }) => change.mutate(() => createStage({ name, color }))} onCancel={() => edit(null)} />
      ) : (
        <div><Button sm icon="plus" label={t("مرحلة جديدة", "New stage")} onClick={() => edit("new")} /></div>
      )}
      {editing === null ? <ErrorAlert error={change.error ? waError(change.error) : null} /> : null}
      <p className="ma-help">{t("المرحلة تُحذف وهي فارغة فقط.", "A stage can only be deleted while it is empty.")}</p>
    </div>
  );
}
