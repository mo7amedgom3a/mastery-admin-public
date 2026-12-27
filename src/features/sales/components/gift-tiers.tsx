import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { giftsKeys, giftsQueries, saveGiftTiers, type GiftTier } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { Alert, Button, Card, ErrorAlert, Field, FormActions, Loading } from "@/components/ui/kit";
import { toast } from "@/components/ui/toast";

type Draft = { recipients: string; percent: string };
const toDraft = (tier: GiftTier): Draft => ({ recipients: String(tier.recipients), percent: String(tier.percent) });
const whole = (value: string, min: number, max: number) => /^\d+$/.test(value.trim()) && Number(value) >= min && Number(value) <= max;

/** The discount by number of recipients, kept for when one order can gift several people. Not used yet. */
export function GiftTiers() {
  const t = useT();
  const queryClient = useQueryClient();
  const canEdit = useCan("giftTiers.write");
  const settings = useQuery(giftsQueries.settings());
  const [draft, setDraft] = useState<Draft[] | null>(null);
  const rows = draft ?? (settings.data?.tiers ?? []).map(toDraft);
  const save = useMutation({
    mutationFn: () => saveGiftTiers(rows.map((row) => ({ recipients: Number(row.recipients), percent: Number(row.percent) }))),
    onSuccess: (saved) => {
      queryClient.setQueryData(giftsKeys.settings, saved);
      setDraft(null);
      toast.success(t("حُفظت شرائح الخصم", "Discount tiers saved"));
    },
  });
  const counts = rows.map((row) => row.recipients.trim());
  const rowError = (row: Draft, index: number) =>
    !whole(row.recipients, 1, 100) ? t("من 1 إلى 100", "1 to 100") : counts.indexOf(row.recipients.trim()) !== index ? t("العدد مكرر", "Repeated") : undefined;
  const valid = rows.every((row, index) => !rowError(row, index) && whole(row.percent, 0, 90));
  const change = (index: number, patch: Partial<Draft>) => setDraft(rows.map((row, at) => (at === index ? { ...row, ...patch } : row)));

  return (
    <Card className="ma-section-gap" title={t("خصم الإهداء لأكثر من شخص", "Discount for gifting several people")}>
      <div className="grid gap-4">
        {settings.data && !settings.data.discount_enabled ? (
          <Alert kind="info" title={t("غير مفعّل بعد", "Not live yet")}>
            {t("تُباع الهدايا الآن بالسعر المعتاد، ولا يرى العملاء هذه الشرائح. نحفظها لحين إتاحة الإهداء لعدة أشخاص في طلب واحد.",
              "Gifts sell at the normal price and customers don't see these tiers. They are kept for when one order can gift several people.")}
          </Alert>
        ) : null}
        {settings.isLoading ? <Loading /> : null}
        <ErrorAlert error={settings.error ?? save.error} />
        {rows.map((row, index) => (
          <div key={index} className="flex flex-wrap items-start gap-3">
            <Field id={`tier-${index}-recipients`} label={t("من عدد أشخاص", "From this many people")} inputMode="numeric" disabled={!canEdit} value={row.recipients}
              error={rowError(row, index)} onChange={(recipients) => change(index, { recipients })} />
            <Field id={`tier-${index}-percent`} label={t("الخصم %", "Discount %")} inputMode="numeric" disabled={!canEdit} value={row.percent}
              error={whole(row.percent, 0, 90) ? undefined : t("من 0 إلى 90", "0 to 90")} onChange={(percent) => change(index, { percent })} />
            {canEdit ? <div className="self-center"><Button sm kind="ghost" icon="trash" label={t("حذف", "Remove")} onClick={() => setDraft(rows.filter((_, at) => at !== index))} /></div> : null}
          </div>
        ))}
        {canEdit && settings.data ? (
          <FormActions>
            <Button kind="primary" disabled={!draft || !valid || save.isPending} label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ", "Save")} onClick={() => save.mutate()} />
            <Button icon="plus" disabled={rows.length >= 20} label={t("إضافة شريحة", "Add a tier")} onClick={() => setDraft([...rows, { recipients: String(Math.max(0, ...rows.map((row) => Number(row.recipients) || 0)) + 1), percent: "" }])} />
            {draft ? <Button kind="ghost" label={t("تراجع", "Discard")} onClick={() => setDraft(null)} /> : null}
          </FormActions>
        ) : null}
      </div>
    </Card>
  );
}
