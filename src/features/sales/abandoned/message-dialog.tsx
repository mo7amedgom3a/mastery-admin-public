import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";

import { campaignKeys, campaignQueries, createCampaign, sendWhatsappBroadcast, whatsappKeys, whatsappQueries, type AbandonedCustomer, type AbandonedView, type CampaignAudience, type WaValues } from "@/lib/api";
import { formatDate, formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { Alert, Button, ErrorAlert, Field, Loading } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";
import { studioError } from "@/features/emails/lib";
import { PhonePreview } from "@/features/whatsapp/components/phone-preview";
import { ValueFields } from "@/features/whatsapp/components/value-fields";
import { reasonText, templateId, unfilled, waError, waTime } from "@/features/whatsapp/lib";
import { PRESETS, VIEW_LABEL } from "./labels";
import { WhatsappNumberForm } from "./whatsapp-number";

const NONE = "none"; // the select shows nothing at all for an empty value

type Props = {
  view: AbandonedView;
  audience: CampaignAudience;
  /** The customers picked one by one; empty for the whole list. */
  picked: AbandonedCustomer[];
  onNumber: (customerId: string, whatsapp: NonNullable<AbandonedCustomer["whatsapp"]>) => void;
  onClose: () => void;
};

/**
 * Writes to these customers by WhatsApp, e-mail or both. WhatsApp: an approved template, counted first and then sent
 * from here. E-mail: a ready message opened as a campaign draft, where it is reviewed and sent.
 */
export function MessageDialog({ view, audience, picked, onNumber, onClose }: Props) {
  const t = useT();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canEmail = useCan("emailCampaigns.write");
  const canSend = useCan("whatsapp.send");
  const canRead = useCan("whatsapp.read"); // the templates to choose from
  const canWhatsapp = canSend && canRead;
  const [email, setEmail] = useState(canEmail);
  const [whatsapp, setWhatsapp] = useState(canWhatsapp && !canEmail);
  const [name, setName] = useState(() => `${t(VIEW_LABEL[view].ar, VIEW_LABEL[view].en)} · ${formatDate(new Date().toISOString())}`);

  const options = useQuery({ ...campaignQueries.options(), enabled: email });
  const presets = PRESETS[view].flatMap((key) => options.data?.presets.filter((item) => item.key === key) ?? []);
  const [preset, setPreset] = useState(PRESETS[view][0]);

  const templates = useQuery({ ...whatsappQueries.templates(), enabled: whatsapp });
  const fields = useQuery({ ...whatsappQueries.broadcastFields(), enabled: whatsapp });
  // Only what this list knows about its customers: an order for unpaid ones, waiting products for a cart or wishlist.
  const usable = (fields.data?.fields ?? []).filter((field) => !field.name.includes(".") || field.name.startsWith(view === "unpaid" ? "order." : view === "recovered" ? "-" : "basket."));
  const choices = (templates.data?.remote ?? []).filter((row) => row.sendable).sort((a, b) => Number(b.category === "UTILITY") - Number(a.category === "UTILITY"));
  const [chosen, setChosen] = useState(NONE);
  const [values, setValues] = useState<WaValues>({});
  const template = choices.find((row) => templateId(row) === chosen);
  // The rows that opened the dialog without a number, so a form stays in place while it is being saved.
  const [missing] = useState(() => picked.filter((row) => !row.whatsapp?.number && row.whatsapp?.service !== false).map((row) => row.customer_id));
  const lacking = picked.filter((row) => missing.includes(row.customer_id) && !row.whatsapp?.number).length;

  const broadcast = (confirm: boolean) => sendWhatsappBroadcast({ name: name.trim(), audience, template_name: template!.name, language: template!.language, values, confirm });
  const count = useMutation({ mutationFn: () => broadcast(false) });
  const draft = useMutation({
    mutationFn: () => createCampaign({ name: name.trim(), preset, audience }),
    onSuccess: (campaign) => {
      void queryClient.invalidateQueries({ queryKey: campaignKeys.all });
      navigate(`/emails/campaigns/${campaign.campaign_id}`);
    },
  });
  const send = useMutation({
    mutationFn: () => broadcast(true),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: whatsappKeys.all });
      if (!result.sent) {
        count.reset(); // everyone left the list, or got it, since the count
        toast.error(t("لم تُرسل لأحد", "Nobody got it"), t("تغيّرت حالة العملاء. احسب العدد من جديد.", "The customers changed. Count again."));
        return;
      }
      toast.success(t(`واتساب في الطريق إلى ${formatNumber(result.count)}`, `WhatsApp on its way to ${formatNumber(result.count)}`), t("تابع وصولها أو أوقفها من صفحة واتساب.", "Follow or stop it on the WhatsApp page."));
      if (email) draft.mutate();
      else onClose();
    },
  });
  const reset = () => { count.reset(); send.reset(); };
  const sent = Boolean(send.data?.sent);
  const busy = count.isPending || send.isPending || draft.isPending;
  const result = count.data;
  const emailReady = !email || presets.length > 0;
  const whatsappReady = Boolean(template && !unfilled(template, values).length);
  // Of the picked ones: who paid, wrote an order minutes ago, or got a group message in the last days is not matched.
  const left = result && picked.length ? picked.length - result.matched : 0;

  return (
    <Modal
      open
      size={whatsapp ? "lg" : undefined}
      onOpenChange={(open) => (open ? null : onClose())}
      title={picked.length ? t(`رسالة إلى ${formatNumber(picked.length)} من العملاء`, `Message ${formatNumber(picked.length)} customers`) : t("رسالة إلى هؤلاء العملاء", "Message these customers")}
      footer={
        <>
          {whatsapp && !sent ? (
            result ? (
              <Button
                kind="primary"
                icon="send"
                label={email ? t(`أرسل واتساب إلى ${formatNumber(result.count)} وتابع إلى البريد`, `Send WhatsApp to ${formatNumber(result.count)}, then the e-mail`) : t(`أرسل واتساب إلى ${formatNumber(result.count)}`, `Send WhatsApp to ${formatNumber(result.count)}`)}
                disabled={!result.count || !emailReady || busy}
                onClick={() => send.mutate()}
              />
            ) : (
              <Button kind="primary" label={count.isPending ? t("جارٍ الحساب…", "Counting…") : t("كم عميلًا تصله؟", "How many get it?")} disabled={!name.trim() || !whatsappReady || busy} onClick={() => count.mutate()} />
            )
          ) : email ? (
            <Button kind="primary" label={draft.isPending ? t("جارٍ التجهيز…", "Preparing…") : t("متابعة إلى الرسالة", "Continue to the message")} disabled={!name.trim() || !presets.length || busy} onClick={() => draft.mutate()} />
          ) : null}
          <Button kind="ghost" label={sent ? t("إغلاق", "Close") : t("إلغاء", "Cancel")} onClick={onClose} />
        </>
      }
    >
      <div className="ma-em-stack">
        {canEmail && canWhatsapp ? (
          <fieldset className="ma-em-row ma-em-plain" disabled={busy || sent}>
            <legend className="ma-label">{t("أرسلها عبر", "Send it by")}</legend>
            <label><input type="checkbox" checked={email} onChange={(event) => setEmail(event.target.checked)} /> {t("البريد", "E-mail")}</label>
            <label><input type="checkbox" checked={whatsapp} onChange={(event) => { setWhatsapp(event.target.checked); reset(); }} /> {t("واتساب", "WhatsApp")}</label>
          </fieldset>
        ) : null}
        {view === "unpaid" ? <p className="ma-help">{t("لا تُحتسب عند الإرسال الطلبات الأحدث من ساعتين، فقد يكون العميل ما زال يدفع.", "Orders under 2 hours old don't count when it is sent: the customer may still be paying.")}</p> : null}
        <Field id="abandoned-name" label={t("اسم الحملة (يراه الفريق فقط)", "Campaign name (only the team sees it)")} value={name} disabled={sent} onChange={(next) => { setName(next); reset(); }} required maxLength={200} />

        {email ? (
          <section className="ma-em-stack" aria-label={t("البريد", "E-mail")}>
            <p>{t("تُفتح مسودة تعدّل فيها النص والكوبون وترى عدد العملاء. لا يُرسل البريد قبل أن تضغط إرسال هناك.", "A draft opens, where you edit the text and coupon and see how many customers get it. No e-mail is sent until you press send there.")}</p>
            {options.isLoading ? <Loading /> : null}
            <div className="ma-em-presets" role="group" aria-label={t("نوع الرسالة", "Type of e-mail")}>
              {presets.map((item) => (
                <button key={item.key} type="button" className="ma-em-var" aria-pressed={preset === item.key} onClick={() => setPreset(item.key)}>
                  <strong>{item.title}</strong>
                  <span>{item.description}</span>
                </button>
              ))}
            </div>
            <ErrorAlert error={studioError(draft.error)?.message ?? options.error} />
          </section>
        ) : null}

        {whatsapp ? (
          <section className="ma-em-stack" aria-label={t("واتساب", "WhatsApp")}>
            {templates.isLoading || fields.isLoading ? <Loading /> : null}
            <ErrorAlert error={templates.error ?? fields.error} />
            {templates.data && !choices.length ? <Alert kind="warning" title={t("لا يوجد قالب معتمد يمكن إرساله بعد", "There is no approved template to send yet")} /> : null}
            {choices.length ? (
              <fieldset className="ma-em-stack ma-em-plain" disabled={busy || sent}>
                <Field id="abandoned-template" label={t("قالب واتساب", "WhatsApp template")} value={chosen} onChange={(next) => { setChosen(next); setValues({}); reset(); }}
                  options={[[NONE, t("اختر قالبًا معتمدًا", "Choose an approved template")], ...choices.map((row): [string, string] => [templateId(row), `${row.name} (${row.category === "UTILITY" ? t("خدمي", "utility") : t("تسويقي", "marketing")})`])]} />
                {template && template.category !== "UTILITY" ? <Alert kind="info" title={t("قالب تسويقي: يصل فقط لمن وافق على العروض", "Marketing template: only reaches those who agreed to offers")} /> : null}
                {template ? <ValueFields template={template} fields={usable} values={values} onChange={(next) => { setValues(next); reset(); }} /> : null}
              </fieldset>
            ) : null}
            {missing.length && !sent ? (
              <section className="ma-em-offer" aria-label={t("بلا رقم واتساب", "Without a WhatsApp number")}>
                <strong>{lacking ? t(`${formatNumber(lacking)} بلا رقم واتساب`, `${formatNumber(lacking)} without a WhatsApp number`) : t("حُفظت كل الأرقام", "All numbers are saved")}</strong>
                <p className="ma-help">{t("اكتب الرقم مع رمز الدولة، أو اتركه فلا تصله رسالة واتساب.", "Type it with its country code, or leave it and they get no WhatsApp.")}</p>
                {picked.filter((row) => missing.includes(row.customer_id)).map((row) => (
                  <WhatsappNumberForm key={row.customer_id} customer={row} onSaved={(next) => { onNumber(row.customer_id, next); reset(); }} />
                ))}
              </section>
            ) : null}
            {template ? <PhonePreview header={template.header} body={result?.sample ?? template.body} footer={template.footer} buttons={template.buttons} /> : null}
            {result && !sent ? (
              <Alert kind={result.count ? "success" : "warning"} title={t(`تصل إلى ${formatNumber(result.count)} من ${formatNumber(picked.length || result.matched)}`, `Reaches ${formatNumber(result.count)} of ${formatNumber(picked.length || result.matched)}`)}>
                {[
                  ...Object.entries(result.skipped).map(([reason, number]) => `${reasonText(reason, t)}: ${formatNumber(number)}`),
                  left > 0 ? t(`دفع أو طلب للتو أو وصلته رسالة مجموعة خلال 3 أيام: ${formatNumber(left)}`, `Paid, ordered just now, or got a group message in the last 3 days: ${formatNumber(left)}`) : null,
                  result.count ? t(`تبدأ ${waTime(result.first_send_at)} وتستغرق نحو ${formatNumber(result.minutes)} دقيقة`, `Starts ${waTime(result.first_send_at)}, takes about ${formatNumber(result.minutes)} min`) : null,
                ].filter(Boolean).join(" · ")}
              </Alert>
            ) : null}
            {sent ? <Alert kind="success" title={t(`واتساب في الطريق إلى ${formatNumber(send.data!.count)}`, `WhatsApp on its way to ${formatNumber(send.data!.count)}`)} /> : null}
            <ErrorAlert error={count.error || send.error ? waError(count.error ?? send.error) : null} />
          </section>
        ) : null}
      </div>
    </Modal>
  );
}
