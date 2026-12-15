import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { setSubscriptionPlanCardFeatures, setSubscriptionPlanComparison, subscriptionKeys, type SubscriptionPlan } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { toast } from "@/components/ui/toast";
import { Button, Card, ErrorAlert, Field, FormActions, IconButton } from "@/components/ui/kit";
import { ToggleField } from "@/features/learning/product-form";

import { LOCALES, cardFeaturesFor } from "../lib";
import { HelpLabel } from "./help-label";
import { PlanCard } from "./plan-card";
import { usePlanPreviewPatch } from "./plan-preview-draft";

const MAX_ITEMS = 20;

/** Ordered single-line editor with move up/down, for the plan card bullets of one language. */
function OrderedItems({
  label,
  items,
  onChange,
  dir,
  placeholder,
  disabled,
}: {
  label: string;
  items: string[];
  onChange: (items: string[]) => void;
  dir: "rtl" | "ltr";
  placeholder: string;
  disabled: boolean;
}) {
  const t = useT();
  const move = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };
  return (
    <div className="ma-field">
      <span className="ma-label">{label}</span>
      <ol className="ma-orderlist">
        {items.map((item, index) => (
          <li className="ma-orderlist__row" key={index}>
            <span className="ma-num ma-muted">{index + 1}</span>
            <input className="ma-input" dir={dir} value={item} placeholder={placeholder} maxLength={200} disabled={disabled}
              onChange={(event) => onChange(items.map((v, i) => (i === index ? event.target.value : v)))} />
            {disabled ? null : (
              <>
                <IconButton icon="chevron" label={t("لأعلى", "Move up")} onClick={() => move(index, -1)} style={{ transform: "rotate(180deg)" }} />
                <IconButton icon="chevron" label={t("لأسفل", "Move down")} onClick={() => move(index, 1)} />
                <IconButton icon="trash" label={t("حذف", "Remove")} onClick={() => onChange(items.filter((_, i) => i !== index))} />
              </>
            )}
          </li>
        ))}
      </ol>
      {disabled ? null : (
        <div>
          <Button kind="soft" sm icon="plus" label={t("إضافة عنصر", "Add item")} disabled={items.length >= MAX_ITEMS}
            onClick={() => onChange([...items, ""])} />
        </div>
      )}
      <span className="ma-help">{t(`حتى ${MAX_ITEMS} عنصرًا، 200 حرف لكل عنصر.`, `Up to ${MAX_ITEMS} items, 200 characters each.`)}</span>
    </div>
  );
}

/** The plan's column in the storefront's compare-plans table: name per language, position, hidden. */
function ComparisonCard({ plan }: { plan: SubscriptionPlan }) {
  const t = useT();
  const queryClient = useQueryClient();
  const writable = can("subscriptionsWrite.write");
  const saved = plan.comparison_settings;
  const [labelAr, setLabelAr] = useState(saved?.label_ar ?? "");
  const [labelEn, setLabelEn] = useState(saved?.label_en ?? "");
  const [order, setOrder] = useState(saved?.sort_order == null ? "" : String(saved.sort_order));
  const [hidden, setHidden] = useState(Boolean(saved?.hidden));
  const orderValue = order.trim() === "" ? null : Number(order);
  const orderInvalid = orderValue !== null && (!Number.isInteger(orderValue) || orderValue < 0 || orderValue > 1000);

  const save = useMutation({
    mutationFn: () =>
      setSubscriptionPlanComparison(plan.plan_id, {
        hidden,
        sort_order: orderValue,
        label_ar: labelAr.trim() || null,
        label_en: labelEn.trim() || null,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: subscriptionKeys.all });
      toast.success(t("تم حفظ إعدادات جدول المقارنة", "Comparison settings saved"));
    },
  });

  return (
    <Card title={<HelpLabel text={t("جدول المقارنة", "Comparison table")} help="comparison" />}>
      <fieldset className="ma-form" disabled={!writable}>
        <Field id="cmp-label-ar" label={t("اسم العمود بالعربية", "Column name (Arabic)")} value={labelAr} onChange={setLabelAr}
          dir="rtl" maxLength={80} placeholder={t("فارغ = اسم الباقة، مثل «ماستري بلس — سنوي»", "Empty = plan title")} />
        <Field id="cmp-label-en" label={t("اسم العمود بالإنجليزية", "Column name (English)")} value={labelEn} onChange={setLabelEn}
          dir="ltr" maxLength={80} placeholder="Mastery Plus — Yearly" />
        <Field id="cmp-order" type="number" label={t("الترتيب", "Order")} value={order} onChange={setOrder} dir="ltr" min={0} max={1000}
          error={orderInvalid ? t("رقم صحيح من 0 إلى 1000", "A whole number from 0 to 1000") : undefined}
          hint={t("الأصغر أولاً. فارغ = الشهرية قبل السنوية والأرخص أولاً.", "Lower first. Empty = monthly before yearly, cheaper first.")} />
        <ToggleField id="cmp-hidden" label={t("إخفاء الباقة من جدول المقارنة", "Hide from the comparison table")} checked={hidden} onChange={setHidden} />
        <ErrorAlert error={save.error} title={t("تعذّر الحفظ", "Couldn't save")} />
        {writable ? (
          <FormActions>
            <Button kind="primary" label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ إعدادات المقارنة", "Save comparison settings")}
              disabled={save.isPending || orderInvalid} onClick={() => save.mutate()} />
          </FormActions>
        ) : null}
      </fieldset>
    </Card>
  );
}

/** The bullet list shown on the plan card, per language, with a live card preview. */
export function PlanCardItemsTab({ plan }: { plan: SubscriptionPlan }) {
  const t = useT();
  const queryClient = useQueryClient();
  const writable = can("subscriptionsWrite.write");
  const [ar, setAr] = useState<string[]>(cardFeaturesFor(plan, "ar"));
  const [en, setEn] = useState<string[]>(cardFeaturesFor(plan, "en"));

  const clean = (items: string[]) => items.map((i) => i.trim()).filter(Boolean);
  const save = useMutation({
    mutationFn: () => setSubscriptionPlanCardFeatures(plan.plan_id, { [LOCALES.ar]: clean(ar), [LOCALES.en]: clean(en) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: subscriptionKeys.all });
      toast.success(t("تم حفظ عناصر البطاقة", "Card items saved"));
    },
  });

  usePlanPreviewPatch({ card_features: clean(ar) });

  const preview: SubscriptionPlan = { ...plan, card_features_by_locale: { [LOCALES.ar]: clean(ar), [LOCALES.en]: clean(en) } };

  return (
    <div className="ma-cols ma-cols--main-side">
      <div className="ma-stack">
      <Card title={<HelpLabel text={t("عناصر البطاقة", "Card items")} help="cardItems" />}>
        <div className="ma-form">
          <OrderedItems label={t("بالعربية", "Arabic")} items={ar} onChange={setAr} dir="rtl" placeholder="وصول غير محدود لكل الدورات" disabled={!writable} />
          <OrderedItems label={t("بالإنجليزية", "English")} items={en} onChange={setEn} dir="ltr" placeholder="Unlimited access to every course" disabled={!writable} />
          <ErrorAlert error={save.error} title={t("تعذّر الحفظ", "Couldn't save")} />
          {writable ? (
            <FormActions>
              <Button kind="primary" label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ العناصر", "Save items")} disabled={save.isPending} onClick={() => save.mutate()} />
            </FormActions>
          ) : null}
        </div>
      </Card>
      <ComparisonCard plan={plan} />
      </div>
      <Card title={t("معاينة البطاقة", "Card preview")}>
        <PlanCard plan={preview} showStats={false} />
      </Card>
    </div>
  );
}
