import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { createFlowTag, deleteFlowTag, flowKeys, flowQueries, listFlowCustomers, updateFlowTag, type FlowCustomer, type FlowTag } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { formatUsdAmount } from "@/lib/usd";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { customerHref } from "@/lib/refs";
import { AppLink } from "@/components/ui/app-link";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import type { Column } from "@/components/ui/data-table";
import { Badge, Button, Card, ErrorAlert, IconButton, Loading } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { PagedList } from "@/components/ui/paged-list";
import { toast } from "@/components/ui/toast";
import { waError, waTime } from "@/features/whatsapp/lib";
import { CustomerFlowPanel } from "./customer-flow";
import { LabelForm } from "./label-form";
import { named } from "./labels";

/** The tags, automatic and the team's own, and who has each now. */
export function Tags({ tagId, onTag, onAutomate }: { tagId: string | null; onTag: (id: string | null) => void; onAutomate: (id: string) => void }) {
  const t = useT();
  const canWrite = useCan("emailCampaigns.write");
  const queryClient = useQueryClient();
  const list = useQuery(flowQueries.tags());
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<FlowTag | null>(null);
  const change = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSuccess: () => {
      setEditing(null);
      return queryClient.invalidateQueries({ queryKey: flowKeys.all });
    },
  });
  const remove = useMutation({
    mutationFn: (tag: FlowTag) => deleteFlowTag(tag.tag_id),
    onSuccess: (_, tag) => {
      if (tag.tag_id === tagId) onTag(null);
      return queryClient.invalidateQueries({ queryKey: flowKeys.all });
    },
    onError: (error) => toast.error(t("تعذّر الحذف", "Couldn't delete it"), waError(error)),
    onSettled: () => setRemoving(null),
  });
  if (list.isLoading) return <Loading />;
  if (!list.data) return <ErrorAlert error={list.error} />;
  const chosen = list.data.items.find((tag) => tag.tag_id === tagId);
  const edit = (id: string | null) => { change.reset(); setEditing(id); };

  if (chosen) return <TagCustomers tag={chosen} onBack={() => onTag(null)} />;

  const group = (kind: FlowTag["kind"]) => (
    <ul className="ma-flow-list">
      {list.data.items.filter((tag) => tag.kind === kind).map((tag) => (
        <li key={tag.tag_id}>
          {editing === tag.tag_id ? (
            <LabelForm id="tag" describe start={tag} busy={change.isPending} error={change.error} submit={t("حفظ", "Save")}
              onSubmit={(value) => change.mutate(() => updateFlowTag(tag.tag_id, value))} onCancel={() => edit(null)} />
          ) : (
            <div className="ma-flow-row">
              <span className="ma-em-type">
                <span><Badge def={named(tag)} /></span>
                {tag.description ? <small>{tag.description}</small> : null}
              </span>
              <span className="ma-em-row">
                <Button sm icon="users" label={formatNumber(tag.customers)} aria-label={t(`${tag.name}: عرض ${formatNumber(tag.customers)} عميل`, `${tag.name}: show ${formatNumber(tag.customers)} customers`)} disabled={!tag.customers} onClick={() => onTag(tag.tag_id)} />
                {canWrite ? <Button sm kind="ghost" icon="zap" label={t("أتمتة", "Automate")} aria-label={t(`أتمتة على ${tag.name}`, `Automate ${tag.name}`)} onClick={() => onAutomate(tag.tag_id)} /> : null}
                {canWrite ? <IconButton icon="edit" label={t(`تعديل ${tag.name}`, `Edit ${tag.name}`)} onClick={() => edit(tag.tag_id)} /> : null}
                {canWrite && kind === "manual" ? <IconButton icon="trash" label={t(`حذف ${tag.name}`, `Delete ${tag.name}`)} onClick={() => setRemoving(tag)} /> : null}
              </span>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
  const manual = list.data.items.some((tag) => tag.kind === "manual");
  return (
    <div className="ma-em-stack">
      <Card title={t("وسوم تلقائية", "Automatic tags")}>
        <p className="ma-em-stat">{t("يضعها النظام من الطلبات والسلات ويزيلها وحده: من يشتري يزول عنه «طلب لم يكتمل» وما يشبهه خلال دقائق.", "Set from orders and carts, and taken off by the system: whoever buys loses “order not completed” and the like within minutes.")}</p>
        {group("system")}
      </Card>
      <Card title={t("وسوم الفريق", "Team tags")} actions={canWrite && editing !== "new" ? <Button sm icon="plus" label={t("وسم جديد", "New tag")} onClick={() => edit("new")} /> : null}>
        <p className="ma-em-stat">{t("تضعها وتزيلها بنفسك من بطاقة العميل، أو تضعها أتمتة.", "You add and remove these from the customer's card, or an automation does.")}</p>
        {editing === "new" ? <LabelForm id="tag" describe busy={change.isPending} error={change.error} submit={t("إضافة", "Add")} onSubmit={(value) => change.mutate(() => createFlowTag(value))} onCancel={() => edit(null)} /> : null}
        {manual ? group("manual") : editing === "new" ? null : <p className="ma-em-stat">{t("لا وسوم للفريق بعد.", "No team tags yet.")}</p>}
      </Card>
      <ConfirmModal open={removing !== null} onOpenChange={(open) => (open ? null : setRemoving(null))} title={t("حذف هذا الوسم؟", "Delete this tag?")} message={removing?.name ?? ""}
        description={removing?.customers ? t(`يزول عن ${formatNumber(removing.customers)} عميل.`, `It comes off ${formatNumber(removing.customers)} customers.`) : undefined}
        confirmLabel={t("حذف", "Delete")} loading={remove.isPending} onConfirm={() => (removing ? remove.mutate(removing) : null)} />
    </div>
  );
}

function TagCustomers({ tag, onBack }: { tag: FlowTag; onBack: () => void }) {
  const t = useT();
  const stages = useQuery(flowQueries.stages());
  const [open, setOpen] = useState<FlowCustomer | null>(null);
  const stage = (id: string | null) => stages.data?.items.find((row) => row.stage_id === id);
  const columns: Column<FlowCustomer>[] = [
    {
      key: "customer", header: t("العميل", "Customer"), essential: true, exportValue: (row) => row.full_name ?? row.email,
      cell: (row) => (
        <div className="ma-em-type">
          <AppLink to={customerHref(`b2c:${row.customer_id}`)}>{row.full_name || row.email}</AppLink>
          <small><bdi>{row.email}</bdi></small>
          {row.whatsapp || row.phone ? <small><bdi dir="ltr">{row.whatsapp ?? row.phone}</bdi></small> : null}
        </div>
      ),
    },
    { key: "tags", header: t("الوسوم", "Tags"), exportValue: (row) => row.tags.map((item) => item.name).join("، "), cell: (row) => <span className="ma-em-chips">{row.tags.map((item) => <Badge key={item.tag_id} def={named(item)} />)}</span> },
    { key: "stage", header: t("المرحلة", "Stage"), exportValue: (row) => stage(row.stage_id)?.name ?? "", cell: (row) => { const at = stage(row.stage_id); return at ? <Badge def={named(at)} /> : "—"; } },
    { key: "order", header: t("طلب لم يُدفع", "Unpaid order"), exportValue: (row) => row.order?.title ?? "", cell: ({ order }) => (order ? <div className="ma-em-type"><span>{order.title || "—"}</span><small><bdi>{formatUsdAmount(order.amount, order)}</bdi></small></div> : "—") },
    { key: "since", header: t("منذ", "Since"), exportValue: (row) => row.tags.find((item) => item.tag_id === tag.tag_id)?.added_at ?? "", cell: (row) => <span className="ma-em-stat">{waTime(row.tags.find((item) => item.tag_id === tag.tag_id)?.added_at)}</span> },
    { key: "open", header: "", exportable: false, cell: (row) => <Button sm icon="edit" label={t("متابعة", "Follow up")} aria-label={t(`متابعة ${row.full_name || row.email}`, `Follow up ${row.full_name || row.email}`)} onClick={() => setOpen(row)} /> },
  ];
  return (
    <div className="ma-em-stack">
      <div className="ma-em-row">
        <Button sm kind="ghost" icon="arrowBack" label={t("كل الوسوم", "All tags")} onClick={onBack} />
        <Badge def={named(tag)} />
      </div>
      <PagedList queryKeyBase={[...flowKeys.customers(), "tag", tag.tag_id]} columns={columns} searchPlaceholder={t("ابحث بالاسم أو البريد أو الجوال", "Search by name, e-mail or phone")}
        fetchPage={({ query, limit, offset }) => listFlowCustomers({ tag_id: tag.tag_id, q: query, limit, offset })} empty={t("لا عملاء بهذا الوسم.", "No customers have this tag.")} />
      {open ? <Modal open onOpenChange={() => setOpen(null)} title={open.full_name || open.email}><CustomerFlowPanel customerId={open.customer_id} /></Modal> : null}
    </div>
  );
}
