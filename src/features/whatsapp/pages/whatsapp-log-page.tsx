import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";

import { resendWhatsapp, whatsappKeys, whatsappQueries, type WaLogParams, type WaMessage } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { AppLink } from "@/components/ui/app-link";
import { Badge, Button, Card, Dl, PageHead } from "@/components/ui/kit";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { Pagination } from "@/components/ui/primitives";
import { SelectField } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { PhonePreview } from "@/features/whatsapp/components/phone-preview";
import { SOURCE_LABEL, WA_STATUS, reasonText, waError, waTime } from "@/features/whatsapp/lib";

const PAGE = 50;
const ANY = "any";

/** Every WhatsApp message, also those that were not sent and why. */
export function WhatsappLogPage() {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const [number, setNumber] = useState(params.get("number") ?? "");
  const [open, setOpen] = useState<WaMessage | null>(null);
  const automations = useQuery(whatsappQueries.automations());
  const titles = new Map((automations.data?.items ?? []).map((row) => [row.type_key, row.title]));
  const title = (key: string) => titles.get(key) ?? (key === "test" ? t("رسالة تجريبية", "Test message") : key === "cohort_message" ? t("رسالة لدفعة مباشرة", "Message to a live cohort") : key === "broadcast" ? t("رسالة لمجموعة عملاء", "Message to a group") : key.split(".")[0] === "sales_flow" ? t("أتمتة المبيعات", "Sales automation") : key);
  const filters: WaLogParams = {
    status: params.get("status") || undefined, type_key: params.get("type_key") || undefined, number: params.get("number") || undefined,
    customer_id: params.get("customer_id") || undefined, limit: PAGE, offset: Number(params.get("offset") ?? 0),
  };
  const log = useQuery({ ...whatsappQueries.log(filters), placeholderData: keepPreviousData });
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "offset") next.delete("offset");
    setParams(next, { replace: true });
  };
  const columns: Column<WaMessage>[] = [
    { key: "at", header: t("الوقت", "Time"), cell: (row) => <span className="ma-em-stat">{waTime(row.sent_at ?? row.created_at)}</span> },
    {
      key: "message", header: t("الرسالة", "Message"),
      cell: (row) => <div className="ma-em-type"><button type="button" className="ma-link" onClick={() => setOpen(row)}>{title(row.type_key)}</button><small className="ma-wa-body-cell" dir="auto">{row.body_text ?? row.template_name}</small></div>,
    },
    { key: "to", header: t("إلى", "To"), cell: (row) => (row.customer_id ? <AppLink to={`/customers/${row.customer_id}`}><span dir="ltr">{row.to_number ?? t("العميل", "Customer")}</span></AppLink> : <span dir="ltr">{row.to_number ?? "—"}</span>) },
    { key: "status", header: t("الحالة", "Status"), cell: (row) => <div className="ma-em-chips"><Badge def={WA_STATUS[row.status]} />{row.source !== "event" ? <Badge def={{ label: SOURCE_LABEL[row.source] ?? { ar: row.source, en: row.source }, tone: "neutral" }} /> : null}</div> },
    { key: "reason", header: t("السبب", "Reason"), cell: (row) => <span className="ma-em-stat">{reasonText(row.reason, t)}</span> },
  ];
  return (
    <>
      <PageHead title={t("سجل واتساب", "WhatsApp log")} sub={t("كل رسالة ووصولها وقراءتها، وما لم يُرسل وسببه.", "Each message, whether it arrived and was read, and what wasn't sent and why.")} />
      <Card flush>
        <div className="ma-em-filters">
          <form onSubmit={(event) => { event.preventDefault(); set("number", number.trim() || null); }}>
            <input className="ma-input" type="search" dir="ltr" value={number} onChange={(event) => setNumber(event.target.value)} onBlur={() => set("number", number.trim() || null)} placeholder={t("رقم الهاتف…", "Phone number…")} aria-label={t("رقم الهاتف", "Phone number")} />
          </form>
          <SelectField label={t("الحالة", "Status")} fullWidth value={params.get("status") || ANY} onChange={(value) => set("status", value === ANY ? null : value)}
            options={[{ value: ANY, label: t("كل الحالات", "All statuses") }, ...Object.entries(WA_STATUS).map(([value, def]) => ({ value, label: t(def.label.ar, def.label.en) }))]} />
          <SelectField label={t("الرسالة", "Message")} fullWidth value={params.get("type_key") || ANY} onChange={(value) => set("type_key", value === ANY ? null : value)}
            options={[{ value: ANY, label: t("كل الرسائل", "All messages") }, ...(automations.data?.items ?? []).filter((row) => row.link || row.type_key === params.get("type_key")).map((row) => ({ value: row.type_key, label: row.title })), { value: "cohort_message", label: title("cohort_message") }, { value: "broadcast", label: title("broadcast") }, { value: "sales_flow", label: title("sales_flow") }, { value: "test", label: title("test") }]} />
        </div>
        {params.get("customer_id") ? <div style={{ padding: "0 var(--space-3) var(--space-3)" }}><Button sm kind="ghost" icon="x" label={t("إزالة فلتر العميل", "Clear the customer filter")} onClick={() => set("customer_id", null)} /></div> : null}
        <DataTable columns={columns} rows={log.data?.items ?? []} loading={log.isLoading} error={log.error} exportConfig={false} empty={t("لا رسائل.", "No messages.")}
          footer={log.data && log.data.total > PAGE ? <Pagination total={log.data.total} limit={PAGE} offset={filters.offset ?? 0} onPage={(offset) => set("offset", offset ? String(offset) : null)} /> : null} />
      </Card>
      {open ? <MessageModal message={open} title={title(open.type_key)} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function MessageModal({ message, title, onClose }: { message: WaMessage; title: string; onClose: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const canSend = useCan("whatsapp.send");
  const [confirm, setConfirm] = useState(false);
  // What the customer refused stays refused; an unconfirmed one may have arrived, so the question says so.
  const again = canSend && ["failed", "skipped"].includes(message.status) && message.to_number && !["service_off", "no_opt_in"].includes(message.reason ?? "");
  const resend = useMutation({
    mutationFn: () => resendWhatsapp(message.message_id),
    onSuccess: () => {
      toast.success(t("في الطريق", "On its way"), message.to_number ?? undefined);
      void queryClient.invalidateQueries({ queryKey: whatsappKeys.all });
      onClose();
    },
    onError: (error) => { setConfirm(false); toast.error(t("تعذّر الإرسال", "Couldn't send"), waError(error)); },
  });
  const time = (value: string | null) => (value ? waTime(value) : "—");
  return (
    <Modal open onOpenChange={(next) => (next ? null : onClose())} size="lg" title={title}
      footer={<>{again ? <Button kind="primary" icon="send" label={t("إعادة الإرسال", "Send again")} onClick={() => setConfirm(true)} /> : null}<Button kind="ghost" label={t("إغلاق", "Close")} onClick={onClose} /></>}>
      <div className="ma-wa-studio">
        <Dl
          rows={[
            [t("الحالة", "Status"), <Badge key="s" def={WA_STATUS[message.status]} />],
            [t("السبب", "Reason"), reasonText(message.reason, t)],
            [t("إلى", "To"), <span key="to" dir="ltr">{message.to_number ?? "—"}</span>],
            [t("القالب", "Template"), <code key="tpl" dir="ltr">{message.template_name}</code>],
            [t("أُنشئت", "Created"), time(message.created_at)],
            [t("أُرسلت", "Sent"), time(message.sent_at)],
            [t("وصلت", "Delivered"), time(message.delivered_at)],
            [t("قُرئت", "Read"), time(message.read_at)],
          ]}
        />
        <PhonePreview body={message.body_text ?? ""} />
      </div>
      <ConfirmModal open={confirm} onOpenChange={setConfirm} title={t("إعادة إرسال الرسالة؟", "Send this message again?")} message={message.to_number ?? ""}
        description={message.reason?.startsWith("unconfirmed") ? t("ربما وصلت المرة الأولى. قد يستلمها العميل مرتين.", "The first one may have arrived. The customer could get it twice.") : undefined}
        confirmLabel={t("إرسال", "Send")} tone="primary" loading={resend.isPending} onConfirm={() => resend.mutate()} />
    </Modal>
  );
}
