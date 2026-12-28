import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { installmentsKeys, installmentsQueries, saveInstallmentPolicy, type InstallmentPolicy } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { SegmentedChoice } from "@/features/learning/product-form";
import { Button, Card, ErrorAlert, Field, FormActions, Loading } from "@/components/ui/kit";
import { toast } from "@/components/ui/toast";

import { whole } from "./numbers";

const FIELDS = {
  minimum_price_sar: [0, 1_000_000], minimum_plan_price_sar: [0, 1_000_000], reminder_days: [0, 14], first_retry_days: [1, 20], second_retry_days: [2, 27],
} as const;
type NumberField = keyof typeof FIELDS;
type Draft = Record<NumberField, string> & { suspend: boolean };
const NUMBERS = Object.keys(FIELDS) as NumberField[];

const toDraft = (p: InstallmentPolicy): Draft => ({ ...(Object.fromEntries(NUMBERS.map((key) => [key, String(p[key])])) as Record<NumberField, string>), suspend: p.suspend_access });
const toPolicy = (d: Draft): InstallmentPolicy => ({ ...(Object.fromEntries(NUMBERS.map((key) => [key, Number(d[key])])) as Record<NumberField, number>), suspend_access: d.suspend });

/** Which prices can be split, and what happens before a payment is due and after one is declined. */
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
      // The minimum decides which products can be split.
      void queryClient.invalidateQueries({ queryKey: [...installmentsKeys.all, "plans"] });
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
  const field = (key: NumberField, label: string, hint: string) => (
    <Field id={`policy-${key}`} inputMode="numeric" disabled={!canEdit} label={label} hint={hint} value={draft?.[key] ?? ""} error={errorOf(key)} onChange={(value) => change({ [key]: value })} />
  );
  return (
    <Card className="ma-section-gap" title={t("إعدادات التقسيط", "Installment settings")}>
      <div className="grid gap-4">
        {settings.isLoading ? <Loading /> : null}
        <ErrorAlert error={settings.error ?? save.error} />
        {draft ? (
          <>
            <div className="grid gap-4 md:grid-cols-2">
              {field("minimum_price_sar", t("أقل سعر للتقسيط (ريال)", "Lowest price for installments (SAR)"), t("للدورات والدبلومات والحزم، قبل الكوبون. الدبلومات المباشرة لا تُقسّط.", "For courses, diplomas and packages, before a coupon. Live diplomas are never split."))}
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
                <Button kind="primary" disabled={!edited || NUMBERS.some(errorOf) || save.isPending} label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ", "Save")} onClick={() => save.mutate(draft)} />
                {edited ? <Button kind="ghost" label={t("تراجع", "Discard")} onClick={() => setEdited(null)} /> : null}
              </FormActions>
            ) : null}
          </>
        ) : null}
      </div>
    </Card>
  );
}
