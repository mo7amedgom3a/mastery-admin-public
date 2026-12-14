import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router-dom";

import {
  approveCredentialBatch,
  cancelCredentialBatch,
  expertCredentialsKeys,
  expertCredentialsQueries,
  updateCredentialItem,
  type CredentialItem,
} from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { AppLink } from "@/components/ui/app-link";
import { Alert, Badge, Button, Card, ErrorAlert, Field, Kpi, Loading, PageHead } from "@/components/ui/kit";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";

import { BATCH_STATUS, EMAIL_SOURCE, ITEM_ISSUE, ITEM_STATUS } from "../model";

type Filter = "all" | "flagged" | "excluded" | "failed";

/** Trainers → Expert sign-ins → one batch: fix emails, leave experts out, then a super admin approves. */
export function ExpertCredentialBatchPage() {
  const t = useT();
  const { batchId = "" } = useParams();
  const queryClient = useQueryClient();
  const query = useQuery(expertCredentialsQueries.batch(batchId));
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<CredentialItem | null>(null);
  const [email, setEmail] = useState("");
  const [approving, setApproving] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const setBatch = (batch: Awaited<ReturnType<typeof updateCredentialItem>>) => {
    queryClient.setQueryData(expertCredentialsKeys.batch(batchId), batch);
    void queryClient.invalidateQueries({ queryKey: expertCredentialsKeys.batches() });
  };
  const update = useMutation({
    mutationFn: ({ item, body }: { item: CredentialItem; body: Parameters<typeof updateCredentialItem>[2] }) =>
      updateCredentialItem(batchId, item.item_id, body),
    onSuccess: (batch) => {
      setBatch(batch);
      setEditing(null);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : String(error)),
  });
  const approve = useMutation({
    mutationFn: () => approveCredentialBatch(batchId),
    onSuccess: (batch) => {
      setBatch(batch);
      setApproving(false);
      toast.success(t("اعتُمدت؛ يبدأ الإرسال خلال دقيقة", "Approved; sending starts within a minute"));
    },
  });
  const cancel = useMutation({
    mutationFn: () => cancelCredentialBatch(batchId),
    onSuccess: (batch) => {
      setBatch(batch);
      setCancelling(false);
      toast.success(t("أُلغيت القائمة", "Batch cancelled"));
    },
  });

  const rows = useMemo(() => {
    const items = query.data?.items ?? [];
    if (filter === "flagged") return items.filter((item) => item.issue);
    if (filter === "excluded") return items.filter((item) => !item.included);
    if (filter === "failed") return items.filter((item) => item.status === "failed");
    return items;
  }, [query.data, filter]);

  if (query.isLoading) return <Loading />;
  if (query.error || !query.data) return <ErrorAlert error={query.error ?? { message: "Not found" }} />;
  const batch = query.data;
  const draft = batch.status === "draft";

  const columns: Column<CredentialItem>[] = [
    {
      key: "include",
      header: t("يُرسل", "Send"),
      width: "4rem",
      exportValue: (row) => row.included,
      cell: (row) => (
        <input
          type="checkbox"
          checked={row.included}
          disabled={!draft || update.isPending}
          aria-label={t(`إرسال إلى ${row.display_name}`, `Send to ${row.display_name}`)}
          onChange={(event) => update.mutate({ item: row, body: { included: event.target.checked, email_set: false } })}
        />
      ),
    },
    {
      key: "name",
      header: t("الخبير", "Expert"),
      width: "14rem",
      exportValue: (row) => row.display_name,
      cell: (row) => <AppLink className="ma-link" to={`/learning/instructors/${row.instructor_id}`}><bdi>{row.display_name}</bdi></AppLink>,
    },
    {
      key: "email",
      header: t("البريد", "Email"),
      width: "18rem",
      exportValue: (row) => row.email,
      cell: (row) => (
        <span className="ma-cell-flex" style={{ gap: 6, flexWrap: "wrap" }}>
          <span dir="ltr" className="ma-cell-main">{row.email ?? "—"}</span>
          {draft ? <Button sm kind="ghost" icon="edit" label={t("تعديل", "Edit")} onClick={() => { setEditing(row); setEmail(row.email ?? ""); }} /> : null}
          <span className="ma-cell-sub" style={{ inlineSize: "100%" }}>{t(EMAIL_SOURCE[row.email_source]?.ar ?? row.email_source, EMAIL_SOURCE[row.email_source]?.en ?? row.email_source)}</span>
        </span>
      ),
    },
    { key: "issue", header: t("ملاحظة", "Issue"), exportValue: (row) => row.issue, cell: (row) => (row.issue ? <Badge def={ITEM_ISSUE[row.issue]} /> : null) },
    {
      key: "status",
      header: t("الإرسال", "Delivery"),
      exportValue: (row) => row.status,
      cell: (row) => (
        <span>
          <Badge def={ITEM_STATUS[!row.included && row.status === "pending" ? "skipped" : row.status]} />
          {row.sent_at ? <div className="ma-help">{formatDateTime(row.sent_at)}</div> : null}
          {row.last_error ? <div className="ma-help" style={{ color: "var(--danger)" }}>{row.last_error}</div> : null}
        </span>
      ),
    },
  ];

  const filters: [Filter, string, number][] = [
    ["all", t("الكل", "All"), batch.total_items],
    ["flagged", t("تحتاج مراجعة", "Flagged"), batch.flagged_items],
    ["excluded", t("مستبعدون", "Left out"), batch.total_items - batch.included_items],
    ["failed", t("فشل", "Failed"), batch.failed_items],
  ];

  return (
    <>
      <PageHead
        back={{ href: "/learning/expert-credentials", label: t("دخول الخبراء", "Expert sign-ins") }}
        title={<bdi>{batch.title}</bdi>}
        status={<Badge def={BATCH_STATUS[batch.status]} />}
        sub={t(`أُنشئت ${formatDateTime(batch.created_at)}`, `Created ${formatDateTime(batch.created_at)}`)}
        actions={
          <span className="ma-cell-flex" style={{ gap: 6, flexWrap: "wrap" }}>
            {draft || batch.status === "approved" ? <Button sm kind="ghost" label={t("إلغاء القائمة", "Cancel batch")} onClick={() => setCancelling(true)} /> : null}
            {batch.can_approve ? (
              <Button sm kind="primary" icon="check" label={t(`اعتماد وإرسال إلى ${batch.included_items}`, `Approve & send to ${batch.included_items}`)} disabled={!batch.included_items} onClick={() => setApproving(true)} />
            ) : null}
          </span>
        }
      />

      {draft && !batch.can_approve ? (
        <Alert kind="info" title={t("يعتمدها مدير عام فقط", "Only a super admin can approve")}>
          {t("راجع البريد واستبعد من لا يجب أن يصله شيء، ثم اطلب من مدير عام اعتماد القائمة.", "Review the emails and leave out anyone who should not get one, then ask a super admin to approve.")}
        </Alert>
      ) : null}
      {draft && batch.flagged_items ? (
        <Alert kind="warning" title={t(`${batch.flagged_items} خبير يحتاج مراجعة`, `${batch.flagged_items} expert(s) need a look`)}>
          {t("من ليس له بريد صالح لا يُرسل له شيء. البريد المكرر يُرسل لأول خبير فقط.", "Experts without a valid email are not sent anything. A duplicate email goes to the first expert only.")}
        </Alert>
      ) : null}
      {approve.error ? <ErrorAlert error={approve.error} /> : null}
      {cancel.error ? <ErrorAlert error={cancel.error} /> : null}

      <div className="ma-kpis">
        <Kpi label={t("في القائمة", "In batch")} value={batch.total_items} />
        <Kpi label={t("سيُرسل لهم", "Included")} value={batch.included_items} />
        <Kpi label={t("أُرسل", "Sent")} value={batch.sent_items} />
        <Kpi label={t("فشل", "Failed")} value={batch.failed_items} />
      </div>

      <div className="ma-cell-flex" style={{ gap: 6, flexWrap: "wrap" }} role="group" aria-label={t("تصفية", "Filter")}>
        {filters.map(([key, label, count]) => (
          <button key={key} type="button" aria-pressed={filter === key} className="ma-chip" onClick={() => setFilter(key)}>
            {label} ({count})
          </button>
        ))}
      </div>

      <Card flush>
        <DataTable columns={columns} rows={rows} empty={t("لا أحد هنا.", "Nobody here.")} />
      </Card>

      <Modal
        open={!!editing}
        onOpenChange={(open) => !open && setEditing(null)}
        title={t(`بريد ${editing?.display_name ?? ""}`, `Email for ${editing?.display_name ?? ""}`)}
        footer={
          <>
            <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={() => setEditing(null)} />
            <Button
              kind="primary"
              label={update.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ", "Save")}
              disabled={update.isPending}
              onClick={() => editing && update.mutate({ item: editing, body: { email: email.trim() || null, email_set: true } })}
            />
          </>
        }
      >
        <Field id="credential-email" type="email" dir="ltr" label={t("البريد الإلكتروني", "Email")} value={email} onChange={setEmail} hint={t("يصير مصدره «أُدخل يدويًا». اتركه فارغًا لعدم الإرسال.", "Its source becomes “manual”. Leave empty to send nothing.")} />
      </Modal>

      <ConfirmModal
        open={approving}
        onOpenChange={setApproving}
        title={t("اعتماد وإرسال", "Approve & send")}
        message={t(
          `سيصل ${batch.included_items} خبيرًا بريد دعوة للدخول ببريدهم ورمز يصلهم عليه (بلا كلمة مرور). لا يمكن التراجع عن الرسائل التي أُرسلت.`,
          `${batch.included_items} expert(s) will each get an invite to sign in with their email and an emailed code (no password). Emails already sent cannot be recalled.`,
        )}
        confirmLabel={t("اعتماد وإرسال", "Approve & send")}
        tone="primary"
        loading={approve.isPending}
        onConfirm={() => approve.mutate()}
      />
      <ConfirmModal
        open={cancelling}
        onOpenChange={setCancelling}
        title={t("إلغاء القائمة", "Cancel batch")}
        message={t("من لم يُرسل له بعد لن يُرسل له شيء.", "Experts not sent yet will not be sent anything.")}
        confirmLabel={t("إلغاء القائمة", "Cancel batch")}
        loading={cancel.isPending}
        onConfirm={() => cancel.mutate()}
      />
    </>
  );
}

export default ExpertCredentialBatchPage;
