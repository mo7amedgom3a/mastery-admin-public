import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";

import { emailKeys, emailQueries, resendEmail, type EmailLogParams, type EmailLogRow, type EmailLogStatus } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { AppLink } from "@/components/ui/app-link";
import { Alert, Badge, Button, Card, DateRange, Dl, ErrorAlert, Loading, PageHead } from "@/components/ui/kit";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { Pagination } from "@/components/ui/primitives";
import { SelectField } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { LOG_STATUS, TRIGGER_LABEL, studioError } from "@/features/emails/lib";

const PAGE = 50;
const ANY = "any";

/** Every e-mail the studio sent, suppressed or failed, newest first; one opens rendered as it was sent. */
export function EmailLogPage() {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [openId, setOpenId] = useState<string | null>(params.get("open"));
  const types = useQuery(emailQueries.types());

  const filters: EmailLogParams = {
    customer_id: params.get("customer_id") || undefined,
    email: params.get("email") || undefined,
    type_key: params.get("type_key") || undefined,
    status: (params.get("status") as EmailLogStatus | null) || undefined,
    since: params.get("since") || undefined,
    until: params.get("until") ? `${params.get("until")}T23:59:59` : undefined,
    limit: PAGE,
    offset: Number(params.get("offset") ?? 0),
  };
  const log = useQuery({ ...emailQueries.log(filters), placeholderData: keepPreviousData });

  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "offset") next.delete("offset");
    setParams(next, { replace: true });
  };

  const columns: Column<EmailLogRow>[] = [
    {
      key: "at",
      header: t("الوقت", "Time"),
      cell: (row) => <span className="ma-em-stat">{formatDateTime(row.sent_at ?? row.created_at)}</span>,
    },
    {
      key: "type",
      header: t("الرسالة", "E-mail"),
      cell: (row) => (
        <div className="ma-em-type">
          <button type="button" className="ma-link" onClick={() => setOpenId(row.log_id)}>
            {row.subject}
          </button>
          <small>{row.type_title}</small>
        </div>
      ),
    },
    {
      key: "to",
      header: t("إلى", "To"),
      cell: (row) => (
        <div className="ma-em-type">
          {row.customer_id ? <AppLink to={`/customers/${row.customer_id}`}>{row.customer_name ?? row.to_email}</AppLink> : <span>{row.to_email}</span>}
          {row.customer_id ? <small dir="ltr">{row.to_email}</small> : null}
        </div>
      ),
    },
    {
      key: "status",
      header: t("الحالة", "Status"),
      cell: (row) => (
        <div className="ma-em-chips">
          <Badge def={LOG_STATUS[row.status]} />
          {row.trigger_kind !== "event" ? <Badge def={{ label: TRIGGER_LABEL[row.trigger_kind] ?? { ar: row.trigger_kind, en: row.trigger_kind }, tone: "neutral" }} /> : null}
        </div>
      ),
    },
    {
      key: "reason",
      header: t("السبب", "Reason"),
      cell: (row) => <span className="ma-em-stat">{row.reason ?? "—"}</span>,
    },
  ];

  return (
    <>
      <PageHead
        back={{ href: "/emails", label: t("أنواع الرسائل", "E-mail types") }}
        title={t("سجل الإرسال", "Sent log")}
        sub={t("كل رسالة أُرسلت أو أُوقفت أو فشلت. افتح أي رسالة لتراها كما وصلت.", "Every e-mail sent, suppressed or failed. Open one to see it as it arrived.")}
      />
      <Card flush>
        <div className="ma-em-filters">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              set("email", email.trim() || null);
            }}
          >
            <input
              className="ma-input"
              type="search"
              placeholder={t("البريد الإلكتروني…", "E-mail address…")}
              aria-label={t("البريد الإلكتروني", "E-mail address")}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              onBlur={() => set("email", email.trim() || null)}
              dir="ltr"
            />
          </form>
          <SelectField
            label={t("النوع", "Type")}
            fullWidth
            value={params.get("type_key") || ANY}
            onChange={(value) => set("type_key", value === ANY ? null : value)}
            options={[{ value: ANY, label: t("كل الأنواع", "All types") }, ...(types.data?.items ?? []).map((row) => ({ value: row.key, label: row.title }))]}
          />
          <SelectField
            label={t("الحالة", "Status")}
            fullWidth
            value={params.get("status") || ANY}
            onChange={(value) => set("status", value === ANY ? null : value)}
            options={[
              { value: ANY, label: t("كل الحالات", "All statuses") },
              ...(Object.entries(LOG_STATUS) as [EmailLogStatus, (typeof LOG_STATUS)[EmailLogStatus]][]).map(([value, def]) => ({ value, label: t(def.label.ar, def.label.en) })),
            ]}
          />
          <DateRange
            from={params.get("since") ?? ""}
            to={params.get("until") ?? ""}
            onFrom={(value) => set("since", value || null)}
            onTo={(value) => set("until", value || null)}
            onClear={() => {
              const next = new URLSearchParams(params);
              next.delete("since");
              next.delete("until");
              next.delete("offset");
              setParams(next, { replace: true });
            }}
          />
        </div>
        {params.get("customer_id") ? (
          <div style={{ padding: "0 var(--space-3) var(--space-3)" }}>
            <Button sm kind="ghost" icon="x" label={t("إزالة فلتر العميل", "Clear the customer filter")} onClick={() => set("customer_id", null)} />
          </div>
        ) : null}
        <DataTable
          columns={columns}
          rows={log.data?.items ?? []}
          loading={log.isLoading}
          error={log.error}
          exportConfig={false}
          empty={t("لا رسائل.", "No e-mails.")}
          footer={
            log.data && log.data.total > PAGE ? (
              <Pagination total={log.data.total} limit={PAGE} offset={filters.offset ?? 0} onPage={(offset) => set("offset", offset ? String(offset) : null)} />
            ) : null
          }
        />
      </Card>
      {openId ? <LogDetailModal logId={openId} onClose={() => setOpenId(null)} /> : null}
    </>
  );
}

/** One logged e-mail, rendered again from the version it was sent with. Re-send for non-security e-mails. */
export function LogDetailModal({ logId, onClose }: { logId: string; onClose: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const canSend = useCan("emails.send");
  const detail = useQuery(emailQueries.logItem(logId));
  const [confirm, setConfirm] = useState(false);
  const [view, setView] = useState<"html" | "text" | "data">("html");

  const resend = useMutation({
    mutationFn: () => resendEmail(logId),
    onSuccess: (result) => {
      setConfirm(false);
      toast.success(t("أُعيد الإرسال", "Sent again"), t(`إلى ${result.sent_to}`, `To ${result.sent_to}`));
      void queryClient.invalidateQueries({ queryKey: emailKeys.all });
    },
    onError: (error) => {
      setConfirm(false);
      toast.error(t("تعذّر الإرسال", "Couldn't send"), studioError(error)?.message);
    },
  });

  const row = detail.data;
  return (
    <Modal
      open
      onOpenChange={(open) => (open ? null : onClose())}
      size="xl"
      title={row?.subject ?? t("رسالة", "E-mail")}
      description={row ? `${row.type_title} · ${formatDateTime(row.sent_at ?? row.created_at)}` : undefined}
      footer={
        <>
          {row?.template_id ? (
            <Button icon="edit" href={`/emails/templates/${row.template_id}/studio?log=${row.log_id}`} label={t("افتح القالب بهذه البيانات", "Open the template with this data")} />
          ) : null}
          {canSend && row?.can_resend ? <Button kind="primary" icon="send" label={t("إعادة الإرسال", "Send again")} onClick={() => setConfirm(true)} /> : null}
          <Button kind="ghost" label={t("إغلاق", "Close")} onClick={onClose} />
        </>
      }
    >
      {detail.isLoading ? <Loading /> : null}
      <ErrorAlert error={detail.error} />
      {row ? (
        <div className="ma-em-stack">
          <Dl
            rows={[
              [t("إلى", "To"), <span key="to" dir="ltr">{row.to_email}</span>],
              [t("الحالة", "Status"), <div key="status" className="ma-em-chips"><Badge def={LOG_STATUS[row.status]} />{row.reason ? <span className="ma-em-stat">{row.reason}</span> : null}</div>],
              [t("المصدر", "Trigger"), t(TRIGGER_LABEL[row.trigger_kind]?.ar ?? row.trigger_kind, TRIGGER_LABEL[row.trigger_kind]?.en ?? row.trigger_kind)],
              [t("الإصدار", "Version"), row.template_version ? `v${row.template_version}${row.variant ? ` · ${row.variant}` : ""}` : row.variant ?? t("قالب الكود", "Code template")],
              [t("معرّف المزوّد", "Provider id"), <code key="pid" dir="ltr">{row.provider_message_id ?? "—"}</code>],
            ]}
          />
          {row.note ? <Alert kind="info" title={row.note} /> : null}
          {row.hidden_values.length ? (
            <p className="ma-em-stat">
              {t("قيم مخفية لا تُحفظ: ", "Hidden values, never stored: ")}
              <code dir="ltr">{row.hidden_values.join(", ")}</code>
            </p>
          ) : null}
          <div className="ma-em-seg" role="group" aria-label={t("العرض", "View")}>
            <button type="button" aria-pressed={view === "html"} onClick={() => setView("html")}>{t("الرسالة", "E-mail")}</button>
            <button type="button" aria-pressed={view === "text"} onClick={() => setView("text")}>{t("النص", "Text")}</button>
            <button type="button" aria-pressed={view === "data"} onClick={() => setView("data")}>{t("البيانات", "Data")}</button>
          </div>
          {view === "html" && row.rendered ? (
            <div className="ma-em-preview__frame">
              <iframe title={t("الرسالة كما أُرسلت", "The e-mail as sent")} srcDoc={row.rendered.html} sandbox="" />
            </div>
          ) : null}
          {view === "text" && row.rendered ? <div className="ma-em-preview__text" dir="auto">{row.rendered.text}</div> : null}
          {view === "data" ? <pre className="ma-em-ctx">{JSON.stringify(row.context, null, 2)}</pre> : null}
        </div>
      ) : null}
      <ConfirmModal
        open={confirm}
        onOpenChange={setConfirm}
        title={t("إعادة إرسال الرسالة؟", "Send this e-mail again?")}
        message={row ? t(`تُرسل نفس الرسالة إلى ${row.to_email}.`, `The same e-mail goes to ${row.to_email}.`) : ""}
        confirmLabel={t("إرسال", "Send")}
        tone="primary"
        loading={resend.isPending}
        onConfirm={() => resend.mutate()}
      />
    </Modal>
  );
}
