import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { previewAutomation, whatsappQueries, type CampaignMessage, type FlowAction, type FlowStage, type FlowStep, type FlowTag } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { Alert, ErrorAlert, Field, Loading } from "@/components/ui/kit";
import { CampaignMessageForm } from "@/features/emails/components/campaign-message";
import { CouponPick } from "@/features/emails/components/coupon-offers";
import { EmailPreviewPane } from "@/features/emails/components/email-preview";
import { PhonePreview } from "@/features/whatsapp/components/phone-preview";
import { ValueFields } from "@/features/whatsapp/components/value-fields";
import { templateId } from "@/features/whatsapp/lib";
import { ACTION_LABEL } from "./labels";

const NONE = "none";
const BLANK: CampaignMessage = { subject: "", preheader: "", heading: "", paragraphs: [], button_label: "", button_url: "", support_button: true, whatsapp_button: true, coupons: [], coupon_required: false };

/** One step: how long to wait, what to do, and with what. */
export function StepEditor({ step, first, onChange, tags, stages, placeholders, disabled }: {
  step: FlowStep;
  first: boolean;
  onChange: (step: FlowStep) => void;
  tags: FlowTag[];
  stages: FlowStage[];
  placeholders: Record<string, string>;
  disabled: boolean;
}) {
  const t = useT();
  const canWhatsapp = useCan("whatsapp.read");
  const [days, setDays] = useState(step.wait_hours >= 24 && step.wait_hours % 24 === 0);
  const wait = days ? step.wait_hours / 24 : step.wait_hours;
  const setWait = (value: number, inDays: boolean) => onChange({ ...step, wait_hours: Math.max(0, Math.round(value) || 0) * (inDays ? 24 : 1) });
  const actions = (Object.keys(ACTION_LABEL) as FlowAction[]).filter((key) => key !== "whatsapp" || canWhatsapp || step.action === "whatsapp");
  // The system sets automatic tags itself, so a step can only take one off.
  const choices = step.action === "add_tag" ? tags.filter((tag) => tag.kind === "manual") : tags;
  return (
    <div className="ma-em-stack">
      <fieldset className="ma-em-plain" disabled={disabled}>
        <div className="ma-em-filters ma-em-filters--flush">
          <Field id="step-wait" type="number" min={0} max={days ? 90 : 2160} label={t("انتظر", "Wait")} value={wait} onChange={(next) => setWait(Number(next), days)}
            hint={wait === 0 ? t("صفر = فورًا", "0 = at once") : first ? t("من وضع الوسم أو دخول المرحلة", "From the tag or the stage") : t("من الخطوة السابقة", "From the step before")} />
          <Field id="step-unit" label={t("الوحدة", "Unit")} value={days ? "days" : "hours"} onChange={(next) => { setDays(next === "days"); setWait(wait, next === "days"); }}
            options={[["hours", t("ساعات", "Hours")], ["days", t("أيام", "Days")]]} />
          <Field id="step-action" label={t("ثم", "Then")} value={step.action}
            onChange={(next) => onChange({ wait_hours: step.wait_hours, action: next as FlowAction, ...(next === "email" ? { message: BLANK } : {}) })}
            options={actions.map((key): [string, string] => [key, t(ACTION_LABEL[key].ar, ACTION_LABEL[key].en)])} />
        </div>
      </fieldset>
      {step.action === "email" ? <EmailStep message={step.message ?? BLANK} onChange={(message) => onChange({ ...step, message })} placeholders={placeholders} disabled={disabled} /> : null}
      {step.action === "whatsapp" ? <WhatsappStep step={step} onChange={onChange} disabled={disabled} /> : null}
      {step.action === "add_tag" || step.action === "remove_tag" ? (
        <fieldset className="ma-em-plain" disabled={disabled}>
          <Field id="step-tag" label={t("الوسم", "Tag")} value={step.tag_id ?? NONE} onChange={(next) => onChange({ ...step, tag_id: next === NONE ? undefined : next })}
            hint={step.action === "add_tag" && !choices.length ? t("أضف أولًا وسمًا للفريق من «الوسوم».", "Add a team tag under “Tags” first.") : undefined}
            options={[[NONE, t("اختر وسمًا", "Choose a tag")], ...choices.map((tag): [string, string] => [tag.tag_id, tag.name])]} />
        </fieldset>
      ) : null}
      {step.action === "move_stage" ? (
        <fieldset className="ma-em-plain" disabled={disabled}>
          <Field id="step-stage" label={t("المرحلة", "Stage")} value={step.stage_id ?? NONE} onChange={(next) => onChange({ ...step, stage_id: next === NONE ? undefined : next })}
            options={[[NONE, t("اختر مرحلة", "Choose a stage")], ...stages.map((stage): [string, string] => [stage.stage_id, stage.name])]} />
        </fieldset>
      ) : null}
    </div>
  );
}

function EmailStep({ message, onChange, placeholders, disabled }: { message: CampaignMessage; onChange: (message: CampaignMessage) => void; placeholders: Record<string, string>; disabled: boolean }) {
  const canWrite = useCan("emailCampaigns.write");
  const coupons = message.coupons ?? [];
  return (
    <div className={canWrite ? "ma-em-reminder" : undefined}>
      <div className="ma-em-stack">
        <CampaignMessageForm bare message={message} onChange={onChange} placeholders={placeholders} disabled={disabled} />
        <CouponPick offers={coupons} disabled={disabled} onChange={(next) => onChange({ ...message, coupons: next, coupon_required: next.length > 0 })} />
      </div>
      {canWrite ? <EmailPreviewPane input={{ message, coupons }} render={previewAutomation} showText={false} startWidth="mobile" /> : null}
    </div>
  );
}

function WhatsappStep({ step, onChange, disabled }: { step: FlowStep; onChange: (step: FlowStep) => void; disabled: boolean }) {
  const t = useT();
  const templates = useQuery(whatsappQueries.templates());
  const fields = useQuery(whatsappQueries.broadcastFields());
  if (templates.isLoading || fields.isLoading) return <Loading />;
  if (!templates.data || !fields.data) return <ErrorAlert error={templates.error ?? fields.error} />;
  const chosen = step.template_name ? `${step.template_name}|${step.language ?? "ar"}` : NONE;
  const usable = templates.data.remote.filter((row) => row.sendable);
  const template = usable.find((row) => templateId(row) === chosen);
  const pick = (id: string) => {
    const next = usable.find((row) => templateId(row) === id);
    onChange({ ...step, template_name: next?.name, language: next?.language, values: {} });
  };
  return (
    <div className="ma-em-reminder">
      <fieldset className="ma-em-stack ma-em-plain" disabled={disabled}>
        <Field id="step-template" label={t("قالب واتساب معتمد", "Approved WhatsApp template")} value={chosen} onChange={pick}
          options={[
            [NONE, t("اختر قالبًا", "Choose a template")],
            ...(step.template_name && !template ? [[chosen, t(`${step.template_name} (غير متاح)`, `${step.template_name} (unavailable)`)] as [string, string]] : []),
            ...usable.map((row): [string, string] => [templateId(row), `${row.name} (${row.category === "UTILITY" ? t("خدمي", "utility") : t("تسويقي", "marketing")})`]),
          ]} />
        {!usable.length ? <Alert kind="warning" title={t("لا يوجد قالب معتمد بعد", "There is no approved template yet")} /> : null}
        {template && template.category !== "UTILITY" ? <Alert kind="info" title={t("قالب تسويقي: يصل فقط لمن وافق على العروض", "Marketing template: only reaches those who agreed to offers")} /> : null}
        {template ? <ValueFields template={template} fields={fields.data.fields} values={step.values ?? {}} onChange={(values) => onChange({ ...step, values })} disabled={disabled} /> : null}
        <p className="ma-help">{t("من لا رقم واتساب له لا تصله، وينتقل إلى الخطوة التالية.", "Whoever has no WhatsApp number doesn't get it and goes on to the next step.")}</p>
      </fieldset>
      {template ? <PhonePreview header={template.header} body={template.body} footer={template.footer} buttons={template.buttons} /> : null}
    </div>
  );
}
