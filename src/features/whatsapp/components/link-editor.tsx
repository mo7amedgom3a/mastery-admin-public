import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { previewWhatsappAutomation, saveWhatsappAutomation, sendWhatsappTest, whatsappKeys, whatsappQueries, type CampaignAudience, type WaAutomationDetail, type WaChoice, type WaValues } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { Alert, Badge, Button, Card, ErrorAlert, Field, Loading } from "@/components/ui/kit";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { toast } from "@/components/ui/toast";
import { CustomerFilter } from "@/features/whatsapp/components/customer-filter";
import { PhonePreview } from "@/features/whatsapp/components/phone-preview";
import { ValueFields } from "@/features/whatsapp/components/value-fields";
import { categoryDef, templateId, unfilled, waError } from "@/features/whatsapp/lib";

const NONE = "none"; // the select shows nothing at all for an empty value

/** The WhatsApp side of one automatic e-mail: its approved template, what fills it, a test, and on / off. */
export function WhatsappLinkEditor({ typeKey }: { typeKey: string }) {
  const detail = useQuery({ ...whatsappQueries.automation(typeKey), refetchOnWindowFocus: false });
  if (detail.isLoading) return <Loading />;
  if (detail.error || !detail.data) return <ErrorAlert error={waError(detail.error)} />;
  return <Editor key={`${typeKey}:${detail.data.link?.revision ?? 0}`} data={detail.data} />;
}

/** As a card on the e-mail's own page; nothing for messages that never go to WhatsApp. */
export function WhatsappLinkCard({ typeKey }: { typeKey: string }) {
  const t = useT();
  const canRead = useCan("whatsapp.read");
  const detail = useQuery({ ...whatsappQueries.automation(typeKey), enabled: canRead && Boolean(typeKey), refetchOnWindowFocus: false, retry: false });
  if (!canRead || detail.isLoading || detail.error || !detail.data) return null;
  const { link } = detail.data;
  return (
    <Card
      title={t("على واتساب أيضًا", "Also on WhatsApp")}
      actions={<Badge def={link?.enabled ? { label: { ar: "تعمل", en: "On" }, tone: "success" } : { label: { ar: "لا تُرسل", en: "Off" }, tone: "neutral" }} />}
    >
      <Editor key={`${typeKey}:${link?.revision ?? 0}`} data={detail.data} />
    </Card>
  );
}

function startValues(template: WaChoice | undefined): WaValues {
  return Object.fromEntries((template?.variables ?? []).map((key) => [key, template?.fields[key] ? { field: template.fields[key] } : {}]));
}

function Editor({ data }: { data: WaAutomationDetail }) {
  const t = useT();
  const queryClient = useQueryClient();
  const canPublish = useCan("whatsapp.publish");
  const canSend = useCan("whatsapp.send");
  const linked = data.link ? templateId({ name: data.link.template_name, language: data.link.language }) : NONE;
  const suggested = data.templates.find((row) => row.suggested);
  const [chosen, setChosen] = useState(data.link || !suggested ? linked : templateId(suggested));
  const template = data.templates.find((row) => templateId(row) === chosen);
  const [values, setValues] = useState<WaValues>(() => data.link?.values ?? startValues(template));
  const saved = data.link?.audience ?? null;
  const [audience, setAudience] = useState<CampaignAudience | null>(saved);
  const filterChanged = JSON.stringify(audience) !== JSON.stringify(saved);
  const [confirm, setConfirm] = useState(false);
  const [samples, setSamples] = useState<Record<string, string>>({});
  const missing = template ? unfilled(template, values) : [];
  const key = template ? `${chosen}|${JSON.stringify(values)}` : "";

  useEffect(() => {
    if (!template) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      previewWhatsappAutomation(data.type_key, { template_name: template.name, language: template.language, values }, controller.signal)
        .then((next) => setSamples(next.values)).catch(() => undefined);
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const save = useMutation({
    mutationFn: (enabled: boolean) => {
      const target = enabled && template
        ? { template_name: template.name, language: template.language, values }
        : { template_name: data.link!.template_name, language: data.link!.language, values: data.link!.values };
      return saveWhatsappAutomation(data.type_key, { ...target, ...(enabled && filterChanged ? { audience } : {}), enabled, revision: data.link?.revision ?? 0 });
    },
    onSuccess: (next) => {
      setConfirm(false);
      queryClient.setQueryData(whatsappKeys.automation(data.type_key), next);
      void queryClient.invalidateQueries({ queryKey: whatsappKeys.automations() });
      toast.success(next.link?.enabled ? t("تُرسل على واتساب من الآن", "Goes out on WhatsApp from now on") : t("أُوقفت على واتساب", "Stopped on WhatsApp"));
    },
    onError: (error) => {
      setConfirm(false);
      toast.error(t("تعذّر الحفظ", "Couldn't save"), waError(error));
      void queryClient.invalidateQueries({ queryKey: whatsappKeys.automation(data.type_key) });
    },
  });
  const test = useMutation({
    mutationFn: () => sendWhatsappTest({ name: template!.name, language: template!.language, values: samples }),
    onSuccess: ({ to_number }) => toast.success(t("في الطريق إلى رقمك", "On its way to your number"), to_number),
    onError: (error) => toast.error(t("تعذّر الإرسال", "Couldn't send"), waError(error)),
  });

  if (!data.templates.length && !data.link) {
    return (
      <div className="ma-em-stack">
        <p className="ma-em-stat">{t("لا يوجد قالب معتمد يمكن إرساله بعد.", "There is no approved template to send yet.")}</p>
        <div><Button sm href="/whatsapp/templates" label={t("افتح القوالب", "Open templates")} /></div>
      </div>
    );
  }
  const changed = filterChanged || chosen !== linked || JSON.stringify(values) !== JSON.stringify(data.link?.values ?? {});
  const on = Boolean(data.link?.enabled);
  return (
    <div className="ma-em-stack">
      {data.link && !data.templates.some((row) => templateId(row) === linked) ? (
        <Alert kind="danger" title={t("القالب المختار لم يعد معتمدًا", "The chosen template is no longer approved")}>
          {t("لا تُرسل هذه الرسالة على واتساب حتى تختار قالبًا آخر.", "This message doesn't go out on WhatsApp until you choose another.")}
        </Alert>
      ) : null}
      <Field
        id={`wa-template-${data.type_key}`}
        label={t("القالب", "Template")}
        value={template ? chosen : NONE}
        disabled={!canPublish}
        onChange={(next) => {
          setChosen(next);
          setValues(next === linked && data.link ? data.link.values : startValues(data.templates.find((row) => templateId(row) === next)));
        }}
        options={[[NONE, t("اختر قالبًا معتمدًا", "Choose an approved template")], ...data.templates.map((row): [string, string] => [templateId(row), row.suggested ? t(`${row.name} (كُتب لهذه الرسالة)`, `${row.name} (written for this message)`) : row.name])]}
      />
      {template ? (
        <>
          <div className="ma-em-chips"><Badge def={categoryDef(template.category)} /></div>
          {template.opt_in ? <Alert kind="info" title={t("تصل فقط لمن وافق على العروض", "Only reaches customers who agreed to offers")} /> : null}
          <ValueFields template={template} fields={data.fields} values={values} onChange={setValues} disabled={!canPublish} />
          {data.audience === "customer" ? <CustomerFilter audience={audience} onChange={setAudience} disabled={!canPublish} /> : null}
          <PhonePreview header={template.header} body={template.body} footer={template.footer} buttons={template.buttons} values={samples} />
        </>
      ) : null}
      <div className="ma-em-row">
        {canPublish && template && (!on || changed) ? (
          <Button kind="primary" label={on ? t("حفظ التغيير", "Save change") : t("تشغيل على واتساب", "Turn on for WhatsApp")} disabled={missing.length > 0 || save.isPending} onClick={() => setConfirm(true)} />
        ) : null}
        {canPublish && on ? <Button label={t("إيقاف على واتساب", "Stop on WhatsApp")} disabled={save.isPending} onClick={() => save.mutate(false)} /> : null}
        {canSend && template ? <Button icon="send" label={t("تجربة إلى رقمي", "Test to my number")} disabled={missing.length > 0 || test.isPending} onClick={() => test.mutate()} /> : null}
      </div>
      {missing.length ? <p className="ma-em-stat">{t("حدد قيمة كل متغير لتشغيلها.", "Choose a value for every variable to turn it on.")}</p> : null}
      <ConfirmModal
        open={confirm}
        onOpenChange={setConfirm}
        title={t("إرسالها على واتساب؟", "Send it on WhatsApp?")}
        message={data.title}
        description={data.audience === "admin"
          ? t("تصل للموظفين الذين حفظوا رقمهم، مع البريد، من المرة القادمة.", "Staff who saved their number get it with the e-mail, from the next one on.")
          : audience
            ? t("تصل للعملاء الذين يطابقون الفلتر ولديهم رقم، من المرة القادمة. تحتسب ميتا تكلفة كل رسالة.", "Customers who match the filter and have a number get it, from the next one on. Meta charges for each message.")
            : t("تصل للعملاء الذين لديهم رقم، مع البريد، من المرة القادمة. تحتسب ميتا تكلفة كل رسالة.", "Customers with a number get it with the e-mail, from the next one on. Meta charges for each message.")}
        confirmLabel={t("إرسال على واتساب", "Send on WhatsApp")}
        tone="primary"
        loading={save.isPending}
        onConfirm={() => save.mutate(true)}
      />
    </div>
  );
}
