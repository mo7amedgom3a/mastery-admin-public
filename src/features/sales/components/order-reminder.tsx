import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { campaignKeys, campaignQueries, previewOrderReminder, sendOrderReminder, type CampaignMessage, type CouponOffer, type OrderReminder } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { AppLink } from "@/components/ui/app-link";
import { Alert, Badge, Button, ErrorAlert, Loading } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { CAMPAIGN_STATUS, RECIPIENT_STATUS, SKIP_REASON, UNPAID } from "@/features/emails/campaigns";
import { CampaignMessageForm } from "@/features/emails/components/campaign-message";
import { CouponPick } from "@/features/emails/components/coupon-offers";
import { EmailPreviewPane } from "@/features/emails/components/email-preview";
import { studioError } from "@/features/emails/lib";

/** Sends this order's customer one of the e-mails that fit its status, edited first when needed. */
export function OrderReminderButton({ orderId }: { orderId: string }) {
  const t = useT();
  const canWrite = useCan("emailCampaigns.write");
  const canSend = useCan("emailCampaigns.send");
  const [open, setOpen] = useState(false);
  if (!canWrite || !canSend) return null;
  return (
    <>
      <Button icon="mail" label={t("إرسال تذكير", "Send a reminder")} onClick={() => setOpen(true)} />
      {open ? <ReminderDialog orderId={orderId} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function ReminderDialog({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const reminder = useQuery(campaignQueries.orderReminder(orderId));
  const [chosen, setChosen] = useState<string | null>(null);
  // Edits are kept per type, so looking at another one loses nothing.
  const [edits, setEdits] = useState<Record<string, CampaignMessage>>({});
  const [coupons, setCoupons] = useState<CouponOffer[]>([]);
  const data = reminder.data;
  const kind = data?.kinds.find((item) => item.key === chosen) ?? data?.kinds[0];
  const text = kind ? (edits[kind.key] ?? kind.message) : undefined;
  // The coupon stays chosen when another type is picked; without one that works on the order, nothing is sent.
  const message = text && coupons.length ? { ...text, coupons, coupon_required: true } : text;

  const send = useMutation({
    mutationFn: (body: { kind: string; message: CampaignMessage; again: boolean }) => sendOrderReminder(orderId, body),
    // Also after an error: someone else may have just sent one.
    onSettled: () => queryClient.invalidateQueries({ queryKey: campaignKeys.all }),
  });
  const ready = Boolean(message?.subject.trim() && message.paragraphs.length);
  const error = studioError(send.error);

  return (
    <Modal
      open
      onOpenChange={(next) => (next ? null : onClose())}
      size="xl"
      title={t("إرسال تذكير عن الطلب", "Send a reminder about the order")}
      footer={
        send.isSuccess || !data || data.blocked ? (
          <Button kind="primary" label={t("إغلاق", "Close")} onClick={onClose} />
        ) : (
          <>
            <Button
              kind="primary"
              icon="mail"
              label={send.isPending ? t("جارٍ الإرسال…", "Sending…") : data.recent ? t("إرسال مرة أخرى", "Send another") : t("إرسال", "Send")}
              disabled={!ready || !kind || !message || send.isPending}
              onClick={() => (kind && message ? send.mutate({ kind: kind.key, message, again: data.recent }) : null)}
            />
            <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={onClose} />
          </>
        )
      }
    >
      <div className="ma-em-stack">
        <ErrorAlert error={reminder.error} />
        {reminder.isLoading ? <Loading /> : null}
        {data ? (
          <p>
            {t("إلى", "To")} <strong><bdi>{data.email ?? "—"}</bdi></strong> · {data.product}
          </p>
        ) : null}
        {send.isSuccess ? (
          <Alert kind="success" title={t("الرسالة في طريقها إلى العميل", "The e-mail is on its way")}>
            {t("تُرسل خلال دقيقة تقريبًا، وتظهر نتيجتها أدناه. إن تغيّرت حالة الطلب قبلها فلن تُرسل.", "It goes out within about a minute and the result shows below. If the order changes before then, it isn't sent.")}
          </Alert>
        ) : data?.blocked ? (
          <Alert kind="warning" title={t("لا يمكن الإرسال", "Can't be sent")}>{data.blocked}</Alert>
        ) : data && kind && message ? (
          <>
            {data.recent ? (
              <Alert kind="warning" title={t("أُرسلت رسالة عن هذا الطلب خلال آخر 24 ساعة", "One was sent about this order in the last 24 hours")} />
            ) : null}
            <div className="ma-em-reminder">
              <div className="ma-em-stack">
                <div className="ma-field">
                  <span className="ma-label">{t("نوع الرسالة", "Type of e-mail")}</span>
                  <div className="ma-em-presets" role="group" aria-label={t("نوع الرسالة", "Type of e-mail")}>
                    {data.kinds.map((item) => (
                      <button key={item.key} type="button" className="ma-em-var" aria-pressed={kind.key === item.key} onClick={() => setChosen(item.key)}>
                        <strong>{item.title}</strong>
                        <span>{item.description}</span>
                      </button>
                    ))}
                  </div>
                </div>
                {UNPAID.includes(data.order_status) ? <CouponPick offers={coupons} onChange={setCoupons} disabled={send.isPending} /> : null}
                <details key={kind.key} className="ma-em-more" open={kind.key === "blank" || undefined}>
                  <summary>{t("تعديل نص الرسالة", "Edit the text")}</summary>
                  <CampaignMessageForm
                    bare
                    message={message}
                    placeholders={data.placeholders}
                    disabled={send.isPending}
                    onChange={(next) => setEdits((current) => ({ ...current, [kind.key]: next }))}
                  />
                </details>
                {!ready ? <p className="ma-em-stat">{t("اكتب العنوان والنص قبل الإرسال.", "Write a subject and text before sending.")}</p> : null}
              </div>
              <EmailPreviewPane input={message} render={(body, signal) => previewOrderReminder(orderId, body, signal)} showText={false} startWidth="mobile" />
            </div>
          </>
        ) : null}
        <ErrorAlert error={error?.message} />
        {data?.history.length ? <History rows={data.history} /> : null}
      </div>
    </Modal>
  );
}

function History({ rows }: { rows: OrderReminder["history"] }) {
  const t = useT();
  return (
    <section className="ma-field" aria-label={t("رسائل سابقة عن هذا الطلب", "Earlier e-mails about this order")}>
      <span className="ma-label">{t("رسائل سابقة عن هذا الطلب", "Earlier e-mails about this order")}</span>
      <ul className="ma-em-people">
        {rows.map((row) => {
          const reason = row.reason ? SKIP_REASON[row.reason] : undefined;
          const missed = row.status === "done" && row.result === null;
          return (
            <li key={row.campaign_id}>
              <span className="ma-em-row">
                <AppLink className="ma-link" to={`/emails/campaigns/${row.campaign_id}`}>{row.name}</AppLink>
                <Badge def={row.result ? RECIPIENT_STATUS[row.result] : missed ? RECIPIENT_STATUS.skipped : CAMPAIGN_STATUS[row.status]} />
              </span>
              <small>
                {[
                  formatDateTime(row.sent_at ?? row.created_at),
                  row.created_by_name,
                  missed ? t("تغيّرت حالة الطلب قبل الإرسال", "The order changed before it was sent") : reason ? t(reason.ar, reason.en) : row.reason,
                ].filter(Boolean).join(" · ")}
              </small>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
