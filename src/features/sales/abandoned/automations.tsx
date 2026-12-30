import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  abandonedKeys,
  abandonedQueries,
  createAutomation,
  previewAutomation,
  previewSavedAutomation,
  saveAutomation,
  setAutomationStatus,
  testAutomation,
  type Automation,
  type AutomationKind,
  type AutomationList,
  type AutomationView,
  whatsappQueries,
} from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { Alert, Badge, Button, Card, ErrorAlert, Field, Loading } from "@/components/ui/kit";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";
import { cleanAudience, useDebounced } from "@/features/emails/campaigns";
import { CampaignMessageForm } from "@/features/emails/components/campaign-message";
import { CouponOffers } from "@/features/emails/components/coupon-offers";
import { EmailPreviewPane } from "@/features/emails/components/email-preview";
import { RULE_STATUS, studioError } from "@/features/emails/lib";
import { CustomerFilter } from "@/features/whatsapp/components/customer-filter";
import { WhatsappLinkEditor } from "@/features/whatsapp/components/link-editor";
import { VIEW_LABEL, WAIT_FROM, waitLabel } from "./labels";

const VIEWS: AutomationView[] = ["unpaid", "cart", "wishlist"];

/** The e-mails that follow these customers by themselves, on the page's own three moments. */
export function Automations() {
  const t = useT();
  const canWrite = useCan("emailCampaigns.write");
  const list = useQuery(abandonedQueries.automations());
  const [choosing, setChoosing] = useState(false);
  const [editing, setEditing] = useState<{ kind: AutomationKind } | { item: Automation } | null>(null);
  if (list.isLoading) return <Loading />;
  if (!list.data) return <ErrorAlert error={list.error} />;
  const { items, kinds } = list.data;
  return (
    <div className="ma-em-stack">
      <div className="ma-em-row">
        <p className="ma-em-stat">
          {t("تُرسل كل رسالة وحدها في وقتها. قبل كل إرسال نتحقق: من دفع، أو أكمل طلبًا آخر، أو أوقف الرسائل، لا تصله.", "Each e-mail goes out by itself when due. Right before it does, we check: whoever paid, completed another order or opted out doesn't get it.")}
        </p>
        {canWrite ? <Button kind="primary" icon="plus" label={t("رسالة تلقائية جديدة", "New automatic e-mail")} onClick={() => setChoosing(true)} /> : null}
      </div>
      {VIEWS.map((view) => {
        const rows = items.filter((item) => item.view === view);
        return (
          <Card key={view} title={t(VIEW_LABEL[view].ar, VIEW_LABEL[view].en)}>
            {rows.length ? (
              <div className="ma-em-stack">
                {rows.map((item) => <AutomationRow key={item.rule_id} item={item} days={list.data.result_days} onEdit={() => setEditing({ item })} />)}
              </div>
            ) : (
              <p className="ma-em-stat">{t("لا رسائل تلقائية هنا بعد.", "No automatic e-mails here yet.")}</p>
            )}
          </Card>
        );
      })}
      <Modal open={choosing} onOpenChange={setChoosing} title={t("ابدأ من رسالة جاهزة", "Start from a ready e-mail")}>
        <div className="ma-em-stack">
          {VIEWS.map((view) => (
            <div key={view} className="ma-field">
              <span className="ma-label">{t(VIEW_LABEL[view].ar, VIEW_LABEL[view].en)}</span>
              <div className="ma-em-presets">
                {kinds.filter((kind) => kind.view === view).map((kind) => (
                  <button key={kind.key} type="button" className="ma-em-var" onClick={() => { setChoosing(false); setEditing({ kind }); }}>
                    <strong>{kind.name}</strong>
                    <span>{kind.description}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Modal>
      {editing ? <AutomationDialog key={"item" in editing ? editing.item.rule_id : editing.kind.key} target={editing} placeholders={list.data.placeholders} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}

function useStore() {
  const queryClient = useQueryClient();
  return (next?: Automation) => {
    if (next) {
      queryClient.setQueryData<AutomationList>(abandonedKeys.automations(), (current) =>
        current && { ...current, items: current.items.map((item) => (item.rule_id === next.rule_id ? { ...next, pending: item.pending, sent_customers: item.sent_customers, paid_after: item.paid_after } : item)) });
    }
    void queryClient.invalidateQueries({ queryKey: abandonedKeys.automations() });
    void queryClient.invalidateQueries({ queryKey: ["emails", "rules"] });
  };
}

function AutomationRow({ item, days, onEdit }: { item: Automation; days: number; onEdit: () => void }) {
  const t = useT();
  const canWrite = useCan("emailCampaigns.write");
  const canSend = useCan("emailCampaigns.send");
  const canTest = useCan("emailCampaigns.test");
  const canWhatsapp = useCan("whatsapp.read");
  // The same message on WhatsApp: its template, its own filter, on or off.
  const beside = useQuery({ ...whatsappQueries.automations(), enabled: canWhatsapp }).data?.items.find((row) => row.rule_id === item.rule_id);
  const [whatsapp, setWhatsapp] = useState(false);
  const store = useStore();
  const [asking, setAsking] = useState<"active" | "archived" | null>(null);
  const on = item.status === "active";
  const change = useMutation({
    mutationFn: (status: "active" | "paused" | "archived") => setAutomationStatus(item.rule_id, status),
    onSuccess: (next, status) => {
      store(status === "archived" ? undefined : next);
      toast.success(status === "active" ? t("تعمل الآن", "It's on") : status === "paused" ? t("أُوقفت", "It's off") : t("أُزيلت من القائمة", "Removed from the list"));
    },
    onError: (error) => toast.error(t("تعذّر التغيير", "Couldn't change it"), studioError(error)?.message),
    onSettled: () => setAsking(null),
  });
  const test = useMutation({
    mutationFn: () => testAutomation(item.rule_id),
    onSuccess: (sent) => toast.success(t("أُرسلت نسخة تجريبية", "Test sent"), sent.sent_to),
    onError: (error) => toast.error(t("تعذّر إرسال التجربة", "Couldn't send the test"), studioError(error)?.message),
  });
  const wait = waitLabel(item.wait_hours);
  return (
    <section className="ma-em-offer" aria-label={item.name}>
      <div className="ma-em-offer__head">
        <span className="ma-em-row">
          <strong>{item.name}</strong>
          <Badge def={RULE_STATUS[item.status]} />
          {item.coupons.length ? <Badge def={{ label: { ar: "مع كوبون", en: "With a coupon" }, tone: "info" }} /> : null}
          {item.audience ? <Badge def={{ label: { ar: "لعملاء محددين", en: "Some customers only" }, tone: "info" }} /> : null}
          {beside?.link?.enabled ? <Badge def={beside.link.problem ? { label: { ar: "قالب واتساب غير متاح", en: "WhatsApp template unavailable" }, tone: "danger" } : { label: { ar: "وعلى واتساب", en: "Also on WhatsApp" }, tone: "success" }} /> : null}
        </span>
        <span className="ma-em-row">
          {canSend ? (
            on ? <Button sm label={t("إيقاف", "Turn off")} disabled={change.isPending} onClick={() => change.mutate("paused")} />
              : <Button sm kind="primary" label={t("تشغيل", "Turn on")} disabled={change.isPending} onClick={() => setAsking("active")} />
          ) : null}
          <Button sm icon={canWrite ? "edit" : "eye"} label={canWrite ? t("تعديل", "Edit") : t("عرض", "View")} onClick={onEdit} />
          {beside ? <Button sm icon="send" label={t("واتساب", "WhatsApp")} onClick={() => setWhatsapp(true)} /> : null}
          {canTest ? <Button sm kind="ghost" icon="mail" label={t("أرسل تجربة لي", "Send me a test")} disabled={test.isPending} onClick={() => test.mutate()} /> : null}
          {canSend && !on ? <Button sm kind="ghost" icon="trash" aria-label={t(`إزالة ${item.name}`, `Remove ${item.name}`)} onClick={() => setAsking("archived")} /> : null}
        </span>
      </div>
      <p>{item.subject}</p>
      <p className="ma-em-stat">
        {[
          t(`بعد ${wait.ar} ${WAIT_FROM[item.view].ar}`, `${wait.en} ${WAIT_FROM[item.view].en}`),
          item.cap_days ? t(`مرة كل ${waitLabel(item.cap_days * 24).ar} للعميل`, `once every ${waitLabel(item.cap_days * 24).en} per customer`) : null,
          item.pending ? t(`${formatNumber(item.pending)} بالانتظار`, `${formatNumber(item.pending)} waiting`) : null,
        ].filter(Boolean).join(" · ")}
      </p>
      {item.sent_customers ? (
        <p className="ma-em-stat">
          {t(
            `آخر ${days} يومًا: وصلت إلى ${formatNumber(item.sent_customers)} عميل، ودفع ${formatNumber(item.paid_after)} منهم خلال 14 يومًا (${Math.round((item.paid_after / item.sent_customers) * 100)}%).`,
            `Last ${days} days: reached ${formatNumber(item.sent_customers)} customers; ${formatNumber(item.paid_after)} paid within 14 days (${Math.round((item.paid_after / item.sent_customers) * 100)}%).`,
          )}
        </p>
      ) : null}
      {beside && whatsapp ? (
        <Modal open onOpenChange={setWhatsapp} size="lg" title={t(`على واتساب: ${item.name}`, `On WhatsApp: ${item.name}`)}>
          <div className="ma-em-stack">
            <p className="ma-em-stat">{t("تخرج مع البريد في الوقت نفسه، ولمن يصله البريد فقط. تعمل عندما تكون الرسالة التلقائية نفسها تعمل.", "It goes out with the e-mail, at the same time and only to who gets the e-mail. It works while the automatic message itself is on.")}</p>
            <WhatsappLinkEditor typeKey={beside.type_key} />
          </div>
        </Modal>
      ) : null}
      <ConfirmModal
        open={asking !== null}
        onOpenChange={(open) => (open ? null : setAsking(null))}
        tone={asking === "archived" ? "danger" : "primary"}
        title={asking === "archived" ? t("إزالة هذه الرسالة؟", "Remove this e-mail?") : t("تشغيل هذه الرسالة؟", "Turn this e-mail on?")}
        message={item.subject}
        description={asking === "archived"
          ? t("تبقى نتائجها محفوظة في قواعد الإرسال.", "Its results stay under the sending rules.")
          : t("تصل تلقائيًا إلى العملاء الذين يتوقفون من الآن. من توقف قبل التشغيل لا تصله؛ راسلهم من القائمة.", "It goes by itself to customers who stop from now on. Those who stopped before aren't included; e-mail them from the list.")}
        confirmLabel={asking === "archived" ? t("إزالة", "Remove") : t("تشغيل", "Turn on")}
        loading={change.isPending}
        onConfirm={() => (asking ? change.mutate(asking) : null)}
      />
    </section>
  );
}

function AutomationDialog({ target, placeholders, onClose }: { target: { kind: AutomationKind } | { item: Automation }; placeholders: Record<string, string>; onClose: () => void }) {
  const t = useT();
  const canWrite = useCan("emailCampaigns.write");
  const canStudio = useCan("emails.read");
  const store = useStore();
  const item = "item" in target ? target.item : null;
  const start = "item" in target ? target.item : target.kind;
  const [name, setName] = useState(start.name);
  const [wait, setWait] = useState(String(start.wait_hours));
  const [cap, setCap] = useState(String(start.cap_days ?? 14));
  const [message, setMessage] = useState(start.message);
  const [coupons, setCoupons] = useState(item?.coupons ?? []);
  const [required, setRequired] = useState(item ? item.coupon_required : "kind" in target && target.kind.needs_coupon);
  const [audience, setAudience] = useState(item?.audience ?? null);
  const kind = "kind" in target ? target.kind : null;
  const hours = Number(wait);
  const settled = useDebounced(hours, 500);
  const reach = useQuery({ ...abandonedQueries.reach(kind?.key ?? "", settled), enabled: Boolean(kind) && settled >= 1, placeholderData: keepPreviousData });
  const save = useMutation({
    mutationFn: () => {
      const body = { name: name.trim(), wait_hours: hours, cap_days: Number(cap), message: message ?? undefined, coupons, coupon_required: required && coupons.length > 0, audience };
      return item ? saveAutomation(item.rule_id, { ...body, revision: item.revision }) : createAutomation({ ...body, kind: kind!.key });
    },
    onSuccess: (next) => {
      store(item ? next : undefined);
      toast.success(item ? t("حُفظت", "Saved") : t("أُضيفت، وهي متوقفة حتى تشغّلها", "Added. It stays off until you turn it on"));
      onClose();
    },
  });
  const ready = name.trim() && hours >= 1 && Number(cap) >= 1 && (!message || (message.subject.trim() && message.paragraphs.length));
  return (
    <Modal
      open
      size="xl"
      onOpenChange={(open) => (open ? null : onClose())}
      title={item ? item.name : t("رسالة تلقائية جديدة", "New automatic e-mail")}
      footer={
        <>
          {canWrite ? <Button kind="primary" label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : item ? t("حفظ", "Save") : t("إضافة", "Add")} disabled={!ready || save.isPending} onClick={() => save.mutate()} /> : null}
          <Button kind="ghost" label={canWrite ? t("إلغاء", "Cancel") : t("إغلاق", "Close")} onClick={onClose} />
        </>
      }
    >
      <div className="ma-em-stack">
        {item?.status === "active" ? <Alert kind="info" title={t("هذه الرسالة تعمل الآن: الحفظ يغيّر ما يصل للعملاء مباشرة.", "This e-mail is on: saving changes what customers get at once.")} /> : null}
        <div className="ma-em-reminder">
          <div className="ma-em-stack">
            <fieldset className="ma-em-stack ma-em-plain" disabled={!canWrite}>
              <Field id="auto-name" label={t("الاسم (يراه الفريق فقط)", "Name (only the team sees it)")} value={name} onChange={setName} required maxLength={120} />
              <div className="ma-em-filters ma-em-filters--flush">
                <Field
                  id="auto-wait"
                  type="number"
                  min={item?.min_wait_hours ?? 1}
                  max={1440}
                  label={t("تُرسل بعد (ساعات)", "Send after (hours)")}
                  hint={t(WAIT_FROM[start.view].ar, WAIT_FROM[start.view].en)}
                  value={wait}
                  onChange={setWait}
                />
                <Field id="auto-cap" type="number" min={1} max={365} label={t("مرة واحدة للعميل كل (أيام)", "Once per customer every (days)")} value={cap} onChange={setCap} />
              </div>
              <CustomerFilter audience={audience} onChange={(next) => setAudience(next && cleanAudience(next))} disabled={!canWrite} title={t("من تصله هذه الرسالة", "Who gets this message")} />
              {kind && reach.data && !audience ? (
                <p className="ma-em-stat">{t(`لو كانت تعمل خلال آخر ${reach.data.days} يومًا لانطبقت على ${formatNumber(reach.data.customers)} عميل.`, `Over the last ${reach.data.days} days it would have applied to ${formatNumber(reach.data.customers)} customers.`)}</p>
              ) : null}
            </fieldset>
            {message ? (
              <CampaignMessageForm bare message={message} onChange={setMessage} placeholders={placeholders} disabled={!canWrite || save.isPending} />
            ) : (
              <Alert kind="info" title={t("كُتبت هذه الرسالة في استوديو الرسائل", "This e-mail was written in the Email studio")}>
                {canStudio && item?.template_id ? <Button sm icon="edit" href={`/emails/templates/${item.template_id}/studio`} label={t("عدّلها هناك", "Edit it there")} /> : null}
              </Alert>
            )}
            <div className="ma-field">
              <span className="ma-label">{t("كوبون (اختياري)", "Coupon (optional)")}</span>
              <CouponOffers offers={coupons} onChange={setCoupons} required={required} onRequired={setRequired} disabled={!canWrite} />
            </div>
          </div>
          {message ? (
            <EmailPreviewPane key="form" input={{ message, coupons }} render={previewAutomation} showText={false} startWidth="mobile" />
          ) : (
            <EmailPreviewPane key="saved" input={item?.rule_id ?? ""} render={(id, signal) => previewSavedAutomation(id, signal)} showText={false} startWidth="mobile" />
          )}
        </div>
        <ErrorAlert error={studioError(save.error)?.message} />
      </div>
    </Modal>
  );
}
