import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { sendWhatsappToCohort, whatsappKeys, whatsappQueries, type WaValues } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { Alert, Button, ErrorAlert, Field, Loading } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";
import { PhonePreview } from "@/features/whatsapp/components/phone-preview";
import { ValueFields } from "@/features/whatsapp/components/value-fields";
import { reasonText, templateId, unfilled, waError } from "@/features/whatsapp/lib";

/** One approved template to everyone with a paid seat in the cohort: count first, then send. */
export function CohortMessageButton({ cohortId, disabled }: { cohortId: string; disabled?: boolean }) {
  const t = useT();
  const canSend = useCan("whatsapp.send");
  const canRead = useCan("whatsapp.read");
  const [open, setOpen] = useState(false);
  if (!canSend || !canRead) return null;
  return (
    <>
      <Button sm icon="send" label={t("رسالة واتساب للمسجّلين", "WhatsApp to all students")} disabled={disabled} onClick={() => setOpen(true)} />
      {open ? <CohortMessageModal cohortId={cohortId} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function CohortMessageModal({ cohortId, onClose }: { cohortId: string; onClose: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const templates = useQuery(whatsappQueries.templates());
  const fields = useQuery(whatsappQueries.cohortFields());
  const [chosen, setChosen] = useState("none");
  const [values, setValues] = useState<WaValues>({});
  const choices = (templates.data?.remote ?? []).filter((row) => row.sendable).sort((a, b) => Number(b.category === "UTILITY") - Number(a.category === "UTILITY"));
  const template = choices.find((row) => templateId(row) === chosen);
  const input = () => ({ template_name: template!.name, language: template!.language, values });
  const count = useMutation({ mutationFn: () => sendWhatsappToCohort(cohortId, { ...input(), confirm: false }) });
  const send = useMutation({
    mutationFn: () => sendWhatsappToCohort(cohortId, { ...input(), confirm: true }),
    onSuccess: (result) => {
      toast.success(t(`في الطريق إلى ${formatNumber(result.count)}`, `On its way to ${formatNumber(result.count)}`), t("تابع وصولها في سجل واتساب.", "Follow it in the WhatsApp log."));
      void queryClient.invalidateQueries({ queryKey: whatsappKeys.all });
      onClose();
    },
  });
  const reset = () => { count.reset(); send.reset(); };
  const ready = template && unfilled(template, values).length === 0;
  const result = count.data;
  return (
    <Modal
      open
      onOpenChange={(next) => (next ? null : onClose())}
      size="lg"
      title={t("رسالة واتساب للمسجّلين في الدفعة", "WhatsApp to the cohort's students")}
      footer={
        <>
          {result ? (
            <Button kind="primary" icon="send" label={t(`إرسال إلى ${formatNumber(result.count)}`, `Send to ${formatNumber(result.count)}`)} disabled={!result.count || send.isPending} onClick={() => send.mutate()} />
          ) : (
            <Button kind="primary" label={t("كم شخصًا تصل؟", "How many get it?")} disabled={!ready || count.isPending} onClick={() => count.mutate()} />
          )}
          <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={onClose} />
        </>
      }
    >
      {templates.isLoading || fields.isLoading ? <Loading /> : null}
      <ErrorAlert error={templates.error ?? fields.error} />
      <div className="ma-em-stack">
        <Field id="wa-cohort-template" label={t("القالب", "Template")} value={chosen} onChange={(next) => { setChosen(next); setValues({}); reset(); }}
          options={[["none", t("اختر قالبًا معتمدًا", "Choose an approved template")], ...choices.map((row): [string, string] => [templateId(row), row.name])]} />
        {template ? <ValueFields template={template} fields={fields.data?.fields ?? []} values={values} onChange={(next) => { setValues(next); reset(); }} /> : null}
        {template?.category !== undefined && template.category !== "UTILITY" ? <Alert kind="info" title={t("قالب تسويقي: يصل فقط لمن وافق على العروض", "Marketing template: only reaches those who agreed to offers")} /> : null}
        {template ? <PhonePreview header={template.header} body={result?.sample ?? template.body} footer={template.footer} buttons={template.buttons} /> : null}
        {result ? (
          <Alert kind={result.count ? "success" : "warning"} title={t(`تصل إلى ${formatNumber(result.count)} من ${formatNumber(result.buyers)}`, `Reaches ${formatNumber(result.count)} of ${formatNumber(result.buyers)}`)}>
            {Object.entries(result.skipped).map(([reason, number]) => `${reasonText(reason, t)}: ${formatNumber(number)}`).join(" · ")}
          </Alert>
        ) : null}
        <ErrorAlert error={count.error || send.error ? waError(count.error ?? send.error) : null} />
      </div>
    </Modal>
  );
}
