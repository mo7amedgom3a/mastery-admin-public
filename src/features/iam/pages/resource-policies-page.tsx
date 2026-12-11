import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import {
  deleteResourcePolicy,
  getResourcePolicy,
  putResourcePolicy,
  securityKeys,
  securityQueries,
  type PolicyStatement,
  type ResourcePolicy,
} from "@/lib/api";
import { useT } from "@/lib/i18n";
import { formatDateTime } from "@/lib/format";
import { canManageAccess } from "@/lib/permissions";
import { useAdminAuth } from "@/lib/auth/store";
import { Button, Card, ErrorAlert, Field, Loading, PageHead } from "@/components/ui/kit";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { SelectField } from "@/components/ui/select";

import { PolicySimulator } from "../components/policy-simulator";
import { cleanStatements, emptyStatement, statementSummary } from "../components/policy-utils";
import { StatementsEditor } from "../components/statements-editor";

/** Policies stored on single records: open a record to named admins/teams, or lock it. */
export default function ResourcePoliciesPage() {
  const t = useT();
  const admin = useAdminAuth((state) => state.admin);
  const canWrite = canManageAccess(admin?.scopes);
  const vocabulary = useQuery(securityQueries.vocabulary());
  const [type, setType] = useState("");
  const list = useQuery(securityQueries.resourcePolicies(type || undefined));
  const [editing, setEditing] = useState<{ type: string; id: string } | null>(null);

  const typeLabel = (key: string) => {
    const found = vocabulary.data?.resource_types.find((item) => item.key === key);
    return found ? t(found.label.ar ?? key, found.label.en ?? key) : key;
  };

  const columns: Column<ResourcePolicy>[] = [
    {
      key: "resource",
      header: t("السجل", "Record"),
      cell: (row) => (
        <span>
          <span className="ma-cell-main">{typeLabel(row.resource_type)}</span>
          <span className="ma-cell-sub" dir="ltr">{row.resource_id}</span>
        </span>
      ),
    },
    {
      key: "rules",
      header: t("القواعد", "Rules"),
      cell: (row) => (
        <span className="ma-cell-sub" dir="ltr">
          {row.statements.map(statementSummary).join(" | ")}
        </span>
      ),
    },
    { key: "note", header: t("ملاحظة", "Note"), cell: (row) => row.note || "—" },
    { key: "updated_at", header: t("آخر تحديث", "Updated"), cell: (row) => formatDateTime(row.updated_at ?? row.created_at) },
    {
      key: "actions",
      header: "",
      align: "end",
      exportable: false,
      cell: (row) => (
        <Button sm label={canWrite ? t("تعديل", "Edit") : t("عرض", "View")} onClick={() => setEditing({ type: row.resource_type, id: row.resource_id })} />
      ),
    },
  ];

  return (
    <>
      <PageHead
        title={t("سياسات السجلات", "Record policies")}
        sub={t(
          "سياسة على سجل واحد (عميل، طلب، منتج، حالة استرداد…): افتحه لمشرفين أو فرق بعينها، أو اقفله. المنع يتغلب دائمًا.",
          "A policy on one record (customer, order, product, refund case…): open it to named admins or teams, or lock it. Deny always wins.",
        )}
        actions={
          canWrite ? (
            <Button kind="primary" icon="plus" label={t("سياسة سجل جديدة", "New record policy")} onClick={() => setEditing({ type: "", id: "" })} />
          ) : null
        }
      />
      <Card flush>
        <DataTable
          columns={columns}
          rows={list.data?.items ?? []}
          loading={list.isLoading}
          error={list.error}
          empty={t("لا سياسات على السجلات بعد.", "No record policies yet.")}
          toolbar={
            <SelectField
              label={t("النوع", "Type")}
              value={type}
              onChange={setType}
              options={[
                { value: "", label: t("كل الأنواع", "All types") },
                ...(vocabulary.data?.resource_types ?? []).map((item) => ({ value: item.key, label: typeLabel(item.key) })),
              ]}
            />
          }
        />
      </Card>
      <div className="ma-section-gap">
        <PolicySimulator />
      </div>
      {editing ? (
        <ResourcePolicyModal
          open
          onOpenChange={(open) => !open && setEditing(null)}
          initialType={editing.type}
          initialId={editing.id}
          canWrite={canWrite}
        />
      ) : null}
    </>
  );
}

export function ResourcePolicyModal({
  open,
  onOpenChange,
  initialType,
  initialId,
  canWrite,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialType: string;
  initialId: string;
  canWrite: boolean;
}) {
  const t = useT();
  const existing = useQuery({
    queryKey: [...securityKeys.all, "resource-policy", initialType, initialId],
    queryFn: () => getResourcePolicy(initialType, initialId),
    enabled: Boolean(initialType && initialId),
  });

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      size="xl"
      title={initialId ? t("سياسة السجل", "Record policy") : t("سياسة سجل جديدة", "New record policy")}
      description={t(
        "«لمن» يقبل admin:<معرّف>، group:<رمز الفريق> أو * للجميع. القواعد تنطبق على هذا السجل فقط.",
        "“Who” takes admin:<id>, group:<team code> or * for everyone. Rules apply to this record only.",
      )}
    >
      {initialId && existing.isLoading ? (
        <Loading />
      ) : (
        <ResourcePolicyForm
          key={existing.dataUpdatedAt}
          initialType={initialType}
          initialId={initialId}
          existing={existing.data ?? null}
          canWrite={canWrite}
          onDone={() => onOpenChange(false)}
        />
      )}
      <ErrorAlert error={existing.error} />
    </Modal>
  );
}

function ResourcePolicyForm({
  initialType,
  initialId,
  existing,
  canWrite,
  onDone,
}: {
  initialType: string;
  initialId: string;
  existing: ResourcePolicy | null;
  canWrite: boolean;
  onDone: () => void;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const vocabulary = useQuery(securityQueries.vocabulary());
  const [type, setType] = useState(initialType);
  const [id, setId] = useState(initialId);
  const [note, setNote] = useState(existing?.note ?? "");
  const [statements, setStatements] = useState<PolicyStatement[]>(existing?.statements ?? [emptyStatement(true)]);

  const done = () => {
    queryClient.invalidateQueries({ queryKey: securityKeys.all });
    onDone();
  };
  const save = useMutation({
    mutationFn: () => putResourcePolicy(type, id.trim(), { statements: cleanStatements(statements), note: note || null }),
    onSuccess: done,
  });
  const remove = useMutation({ mutationFn: () => deleteResourcePolicy(type, id), onSuccess: done });
  const valid = Boolean(type && id.trim()) && statements.length > 0 && statements.every((s) => s.actions.length > 0);

  return (
    <div className="ma-stack">
      <div className="ma-cols ma-cols--2">
        <label className="ma-field">
          <span className="ma-label">{t("نوع السجل", "Record type")}</span>
          <SelectField
            label={t("نوع السجل", "Record type")}
            size="md"
            value={type}
            onChange={(next) => !initialId && setType(next)}
            options={[
              { value: "", label: t("اختر", "Choose") },
              ...(vocabulary.data?.resource_types ?? []).map((item) => ({
                value: item.key,
                label: t(item.label.ar ?? item.key, item.label.en ?? item.key),
              })),
            ]}
          />
        </label>
        <Field id="resource-id" dir="ltr" label={t("معرّف السجل (UUID)", "Record id (UUID)")} value={id} onChange={setId} disabled={Boolean(initialId)} />
      </div>
      <Field id="resource-note" label={t("ملاحظة", "Note")} value={note} onChange={setNote} disabled={!canWrite} />
      <StatementsEditor value={statements} onChange={setStatements} readOnly={!canWrite} resourcePolicy />
      <ErrorAlert error={save.error ?? remove.error} title={t("تعذّر الحفظ", "Couldn't save")} />
      <div className="ma-row" style={{ gap: 8, justifyContent: "flex-end" }}>
        {canWrite && existing ? (
          <Button kind="danger" icon="trash" label={t("حذف السياسة", "Delete policy")} disabled={remove.isPending} onClick={() => remove.mutate()} />
        ) : null}
        <Button label={t("إغلاق", "Close")} onClick={onDone} />
        {canWrite ? (
          <Button kind="primary" icon="check" label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ", "Save")} disabled={!valid || save.isPending} onClick={() => save.mutate()} />
        ) : null}
      </div>
    </div>
  );
}
