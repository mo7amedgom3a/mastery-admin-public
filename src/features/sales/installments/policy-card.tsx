import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { installmentsKeys, installmentsQueries, saveInstallmentPolicy, type InstallmentPolicy } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { SegmentedChoice } from "@/features/learning/product-form";
import { Alert, Button, Card, ErrorAlert, Field, FormActions, Loading } from "@/components/ui/kit";
import { toast } from "@/components/ui/toast";

import { whole } from "./numbers";

const FIELDS = {
  minimum_price_sar: [0, 1_000_000], minimum_plan_price_sar: [0, 1_000_000], reminder_days: [0, 14], first_retry_days: [1, 20], second_retry_days: [2, 27],
} as const;
type NumberField = keyof typeof FIELDS;
/** `maximum`: empty for no upper limit. */
type Draft = Record<NumberField, string> & { suspend: boolean; enabled: boolean; maximum: string };
const NUMBERS = Object.keys(FIELDS) as NumberField[];

const toDraft = (p: InstallmentPolicy): Draft => ({
  ...(Object.fromEntries(NUMBERS.map((key) => [key, String(p[key])])) as Record<NumberField, string>),
  suspend: p.suspend_access, enabled: p.is_enabled, maximum: p.maximum_price_sar == null ? "" : String(p.maximum_price_sar),
});
const toPolicy = (d: Draft): InstallmentPolicy => ({
  ...(Object.fromEntries(NUMBERS.map((key) => [key, Number(d[key])])) as Record<NumberField, number>),
  suspend_access: d.suspend, is_enabled: d.enabled, maximum_price_sar: d.maximum.trim() ? Number(d.maximum) : null,
});

/** Whether installments are offered at all, for which prices, and what happens before a payment is due and after one is declined. */
export function InstallmentPolicyCard() {
  const t = useT();
  const queryClient = useQueryClient();
  const canEdit = useCan("installments.configure");
  const settings = useQuery(installmentsQueries.settings());
  const [edited, setEdited] = useState<Draft | null>(null);
  const draft = edited ?? (settings.data ? toDraft(settings.data) : null);
  const save = useMutation({
    mutationFn: (d: Draft) => saveInstallmentPolicy(toPolicy(d)),
    onSuccess: (saved) => {
      queryClient.setQueryData(installmentsKeys.settings, saved);
      setEdited(null);
      // The switch and the price range decide which products can be split.
      void queryClient.invalidateQueries({ queryKey: installmentsKeys.allPlans });
      void queryClient.invalidateQueries({ queryKey: installmentsKeys.products });
      toast.success(t("حُفظت إعدادات التقسيط", "Installment settings saved"));
    },
  });
  const change = (patch: Partial<Draft>) => draft && setEdited({ ...draft, ...patch });
  const errorOf = (key: NumberField): string | undefined => {
    if (!draft) return undefined;
    const [min, max] = FIELDS[key];
    if (!whole(draft[key], min, max)) return t(`من ${min} إلى ${max}`, `${min} to ${max}`);
    return key === "second_retry_days" && Number(draft.second_retry_days) <= Number(draft.first_retry_days) ? t("بعد المحاولة الثانية", "After the second try") : undefined;
  };
  const maximumError = !draft?.maximum.trim() ? undefined
    : !whole(draft.maximum, 1, 1_000_000) ? t("من 1 إلى 1000000، أو اتركه فارغًا", "1 to 1000000, or leave it empty")
      : Number(draft.maximum) < Number(draft.minimum_price_sar) ? t("أقل من بداية النطاق", "Lower than the start of the range") : undefined;
  const field = (key: NumberField, label: string, hint: string) => (
    <Field id={`policy-${key}`} inputMode="numeric" disabled={!canEdit} label={label} hint={hint} value={draft?.[key] ?? ""} error={errorOf(key)} onChange={(value) => change({ [key]: value })} />
  );
  return (
    <Card title={t("إعدادات التقسيط", "Installment settings")}>
      <div className="grid gap-4">
        {settings.isLoading ? <Loading /> : null}
        <ErrorAlert error={settings.error ?? save.error} />
        {draft ? (
          <>
            {canEdit ? (
              <SegmentedChoice label={t("التقسيط في المتجر", "Installments in the store")} value={draft.enabled ? "on" : "off"}
                options={[{ value: "on", label: t("مفعّل", "On") }, { value: "off", label: t("موقوف للجميع", "Off for everyone") }]}
                onChange={(value) => change({ enabled: value === "on" })} />
            ) : null}
            {!draft.enabled ? (
              <Alert kind="warning" title={t("لا يستطيع أي عميل بدء تقسيط جديد", "No customer can start new installments")}>{t("العقود القائمة تستمر في مواعيدها.", "Existing contracts continue on their dates.")}</Alert>
            ) : null}
            <div className="grid gap-4 md:grid-cols-3">
              {field("minimum_price_sar", t("من سعر (ريال)", "From price (SAR)"), t("0 يعني بلا حد أدنى. السعر قبل الكوبون.", "0 means no minimum. The price before a coupon."))}
              <Field id="policy-maximum_price_sar" inputMode="numeric" disabled={!canEdit} label={t("إلى سعر (ريال)", "To price (SAR)")} hint={t("اتركه فارغًا بلا حد أعلى.", "Leave empty for no maximum.")}
                value={draft.maximum} error={maximumError} onChange={(maximum) => change({ maximum })} />
              {field("minimum_plan_price_sar", t("أقل سعر للاشتراك السنوي (ريال)", "Lowest annual plan price (SAR)"), t("0 يعني أي سعر", "0 allows any price"))}
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              {field("reminder_days", t("التذكير قبل الموعد (أيام)", "Remind before the due date (days)"), t("0 يعني بلا تذكير", "0 sends no reminder"))}
              {field("first_retry_days", t("المحاولة الثانية بعد (أيام)", "Second try after (days)"), t("من رفض البطاقة يوم الموعد", "Counted from the decline on the due date"))}
              {field("second_retry_days", t("المحاولة الأخيرة بعد (أيام)", "Last try after (days)"), t("من الرفض الأول، ثم يتابعه الفريق", "Counted from the first decline; then your team follows up"))}
            </div>
            {canEdit ? (
              <SegmentedChoice label={t("الوصول بين المحاولة الثانية والسداد", "Access after the second try is declined")} value={draft.suspend ? "stop" : "keep"}
                options={[{ value: "stop", label: t("يتوقف حتى السداد", "Stops until paid") }, { value: "keep", label: t("يبقى مفتوحًا", "Stays open") }]}
                onChange={(value) => change({ suspend: value === "stop" })} />
            ) : (
              <p className="ma-help">{draft.suspend ? t("يتوقف الوصول إذا رُفضت المحاولة الثانية، ويعود فور السداد.", "Access stops when the second try is declined, and returns once paid.") : t("يبقى الوصول مفتوحًا عند التأخر.", "Access stays open when a payment is late.")}</p>
            )}
            {canEdit ? (
              <FormActions>
                <Button kind="primary" disabled={!edited || Boolean(maximumError) || NUMBERS.some(errorOf) || save.isPending} label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ", "Save")} onClick={() => save.mutate(draft)} />
                {edited ? <Button kind="ghost" label={t("تراجع", "Discard")} onClick={() => setEdited(null)} /> : null}
              </FormActions>
            ) : null}
          </>
        ) : null}
      </div>
    </Card>
  );
}
