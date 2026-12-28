import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { installmentsKeys, installmentsQueries, saveInstallmentPlan, type InstallmentPlan, type InstallmentPlanInput } from "@/lib/api";
import { formatDate, formatMinor } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { SegmentedChoice } from "@/features/learning/product-form";
import { Alert, Badge, Button, Card, Empty, ErrorAlert, Field, FormActions, Loading } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";

import { NOT_ALLOWED } from "./labels";
import { whole } from "./numbers";

type Kind = InstallmentPlanInput["first_payment_kind"];

const toInput = (plan: InstallmentPlan): InstallmentPlanInput => ({
  name: plan.name, payments_count: plan.payments_count, first_payment_kind: plan.first_payment_kind,
  first_payment_value: plan.first_payment_value, is_active: plan.is_active, sort_order: plan.sort_order,
});

function PlanDialog({ productId, plan, sortOrder, onClose }: { productId: string; plan: InstallmentPlan | null; sortOrder: number; onClose: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [name, setName] = useState(plan?.name ?? "");
  const [count, setCount] = useState(String(plan?.payments_count ?? 3));
  const [kind, setKind] = useState<Kind>(plan?.first_payment_kind ?? "equal");
  // Fixed amounts are stored in US cents and typed in dollars.
  const [value, setValue] = useState(plan?.first_payment_value ? String(plan.first_payment_kind === "fixed" ? plan.first_payment_value / 100 : plan.first_payment_value) : "");
  const [order, setOrder] = useState(String(plan?.sort_order ?? sortOrder));

  const countError = whole(count, 2, 12) ? undefined : t("من 2 إلى 12", "2 to 12");
  const valueError =
    kind === "percent" && !whole(value, 1, 90) ? t("من 1 إلى 90", "1 to 90")
      : kind === "fixed" && !(/^\d+(\.\d{1,2})?$/.test(value.trim()) && Number(value) > 0) ? t("اكتب مبلغًا بالدولار", "Enter an amount in dollars") : undefined;
  const orderError = whole(order, 0, 1000) ? undefined : t("رقم صحيح", "A whole number");
  const save = useMutation({
    mutationFn: () => saveInstallmentPlan(productId, plan?.template_id ?? null, {
      name: name.trim(), payments_count: Number(count), first_payment_kind: kind,
      first_payment_value: kind === "equal" ? null : kind === "fixed" ? Math.round(Number(value) * 100) : Number(value),
      is_active: plan?.is_active ?? false, sort_order: Number(order),
    }),
    onSuccess: () => {
      toast.success(plan ? t("حُفظت الخطة", "Plan saved") : t("أُضيفت الخطة. فعّلها لتظهر للعملاء.", "Plan added. Switch it on to offer it."));
      void queryClient.invalidateQueries({ queryKey: installmentsKeys.plans(productId) });
      onClose();
    },
  });

  return (
    <Modal open onOpenChange={(open) => !open && onClose()} title={plan ? t("تعديل خطة التقسيط", "Edit installment plan") : t("خطة تقسيط جديدة", "New installment plan")}
      footer={
        <FormActions>
          <Button kind="primary" disabled={!name.trim() || Boolean(countError ?? valueError ?? orderError) || save.isPending} label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ", "Save")} onClick={() => save.mutate()} />
          <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={onClose} />
        </FormActions>
      }>
      <div className="grid gap-4">
        <Field id="plan-name" label={t("الاسم", "Name")} required maxLength={120} value={name} onChange={setName} hint={t("يراه العميل عند الدفع، مثل «3 دفعات».", "Customers see it at checkout, e.g. “3 payments”.")} />
        <Field id="plan-count" label={t("عدد الدفعات", "Number of payments")} required inputMode="numeric" value={count} error={countError} onChange={setCount}
          hint={t("الأولى عند الشراء، ثم دفعة كل شهر.", "The first at purchase, then one each month.")} />
        <SegmentedChoice<Kind> label={t("الدفعة الأولى", "First payment")} value={kind} onChange={(next) => { setKind(next); setValue(""); }}
          options={[{ value: "equal", label: t("مساوية للباقي", "Same as the rest") }, { value: "percent", label: t("نسبة من السعر", "Percent of the price") }, { value: "fixed", label: t("مبلغ محدد", "Set amount") }]} />
        {kind !== "equal" ? (
          <Field id="plan-value" label={kind === "percent" ? t("النسبة %", "Percent %") : t("المبلغ بالدولار", "Amount in US dollars")} required inputMode="decimal" value={value} error={value ? valueError : undefined} onChange={setValue}
            hint={kind === "fixed" ? t("يُحوَّل إلى الريال أو الدرهم عند الشراء.", "Converted to SAR or AED at purchase.") : undefined} />
        ) : null}
        <Field id="plan-order" label={t("ترتيب العرض", "Display order")} inputMode="numeric" value={order} error={orderError} onChange={setOrder} />
        {plan ? <p className="ma-help">{t("التعديل للمشتريات الجديدة فقط. العقود القائمة لا تتغير.", "Applies to new purchases only. Existing contracts don't change.")}</p> : null}
        <ErrorAlert error={save.error} />
      </div>
    </Modal>
  );
}

/**
 * The installment plans of a product or subscription plan, with today's amounts in each currency. `prepaidYears`: the
 * years the subscription plan sells at once; installments share that dialog, as a way to pay one year.
 */
export function InstallmentPlans({ productId, prepaidYears }: { productId: string; prepaidYears?: number[] }) {
  const t = useT();
  const subscription = prepaidYears !== undefined;
  const queryClient = useQueryClient();
  const canEdit = useCan("installments.configure");
  const plans = useQuery(installmentsQueries.plans(productId));
  const [editing, setEditing] = useState<InstallmentPlan | "new" | null>(null);
  const toggle = useMutation({
    mutationFn: (plan: InstallmentPlan) => saveInstallmentPlan(productId, plan.template_id, { ...toInput(plan), is_active: !plan.is_active }),
    onSuccess: (_, plan) => {
      toast.success(plan.is_active ? t("أُوقفت الخطة", "Plan switched off") : t("فُعّلت الخطة", "Plan switched on"));
      void queryClient.invalidateQueries({ queryKey: installmentsKeys.plans(productId) });
    },
  });
  const data = plans.data;

  return (
    <Card title={t("خطط التقسيط المباشر", "Installment plans")} actions={canEdit && data?.eligible ? <Button sm icon="plus" label={t("إضافة خطة", "Add a plan")} onClick={() => setEditing("new")} /> : null}>
      <div className="grid gap-4">
        <p className="ma-help">
          {subscription
            ? t("سنة واحدة مقسمة على دفعات شهرية بالبطاقة. لا تتجدد تلقائيًا، ونذكّر العميل قبل نهايتها.", "One year split into monthly card payments. It doesn't renew by itself; the customer is reminded before it ends.")
            : t("يفتح الوصول بعد الدفعة الأولى، ثم تُسحب الباقية من البطاقة كل شهر.", "Access opens after the first payment; the rest is charged to the card each month.")}
        </p>
        {plans.isLoading ? <Loading /> : null}
        <ErrorAlert error={plans.error ?? toggle.error} />
        {data && !data.enabled ? <Alert kind="warning" title={t("التقسيط موقوف في إعدادات الخادم", "Installments are off in the server settings")}>{t("لا تُعرض أي خطة على العملاء، والعقود القائمة مستمرة.", "No plan is offered. Existing contracts continue.")}</Alert> : null}
        {data && !data.eligible ? <Alert kind="warning" title={t("هذا المنتج غير متاح للتقسيط", "This product can't be paid in installments")}>{data.reason === "below_minimum"
          ? t(`سعره ${formatMinor(data.price_sar_minor ?? 0, "SAR")}، والحد الأدنى للتقسيط ${formatMinor(data.minimum_price_sar * 100, "SAR")}. يغيّره فريق المبيعات من صفحة التقسيط المباشر.`, `It costs ${formatMinor(data.price_sar_minor ?? 0, "SAR")} and installments start at ${formatMinor(data.minimum_price_sar * 100, "SAR")}. The sales team can change that on the Installments page.`)
          : data.reason ? t(NOT_ALLOWED[data.reason].ar, NOT_ALLOWED[data.reason].en) : null}</Alert> : null}
        {data?.eligible && prepaidYears && !prepaidYears.includes(1) && data.items.some((plan) => plan.is_active) ? (
          <Alert kind="warning" title={t("لا يرى العملاء هذه الخطط الآن", "Customers can't see these plans now")}>
            {t("أضف «سنة واحدة» إلى سنوات الدفع المقدم في تبويب «البيانات والسعر».", "Add “1 year” to the prepaid years in the Details & price tab.")}
          </Alert>
        ) : null}
        {data && !data.items.length ? <Empty text={t("لا خطط بعد، فلا يظهر التقسيط للعملاء.", "No plans yet, so customers aren't offered installments.")} /> : null}
        {data?.items.map((plan) => (
          <section key={plan.template_id} className="ma-panel grid gap-3" aria-label={plan.name}>
            <div className="flex flex-wrap items-center gap-2">
              <strong>{plan.name}</strong>
              <Badge def={plan.is_active ? { label: { ar: "مفعّلة", en: "On" }, tone: "success" } : { label: { ar: "موقوفة", en: "Off" }, tone: "neutral" }} />
              {canEdit ? (
                <span className="flex flex-wrap gap-2" style={{ marginInlineStart: "auto" }}>
                  <Button sm label={t("تعديل", "Edit")} onClick={() => setEditing(plan)} />
                  <Button sm kind={plan.is_active ? "ghost" : "primary"} disabled={toggle.isPending || (!plan.is_active && !data.eligible)} label={plan.is_active ? t("إيقاف", "Switch off") : t("تفعيل", "Switch on")} onClick={() => toggle.mutate(plan)} />
                </span>
              ) : null}
            </div>
            {Object.keys(plan.examples ?? {}).length ? (
              <details className="ma-table-wrap" open={plan.payments_count <= 4}>
                <summary className="ma-help cursor-pointer">{t(`مواعيد ومبالغ ${plan.payments_count} دفعات`, `Dates and amounts of ${plan.payments_count} payments`)}</summary>
                <table className="ma-table">
                  <thead>
                    <tr>
                      <th>{t("لو اشترى اليوم", "If bought today")}</th>
                      {Object.keys(plan.examples ?? {}).map((currency) => <th key={currency}>{currency}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {Object.values(plan.examples ?? {})[0].map((payment, index) => (
                      <tr key={payment.number}>
                        <td>{formatDate(payment.due_at)}</td>
                        {Object.entries(plan.examples ?? {}).map(([currency, payments]) => <td key={currency} className="ma-num">{formatMinor(payments[index].amount_minor, currency)}</td>)}
                      </tr>
                    ))}
                    <tr>
                      <td><strong>{t("الإجمالي", "Total")}</strong></td>
                      {Object.entries(plan.examples ?? {}).map(([currency, payments]) => <td key={currency} className="ma-num"><strong>{formatMinor(payments.reduce((sum, p) => sum + p.amount_minor, 0), currency)}</strong></td>)}
                    </tr>
                  </tbody>
                </table>
              </details>
            ) : data.eligible ? <p className="ma-help">{t("لا يمكن عرض هذه الخطة: إحدى الدفعات أقل من الحد الأدنى أو الدفعة الأولى أكبر من السعر.", "This plan can't be offered: a payment is too small, or the first one is above the price.")}</p> : null}
          </section>
        ))}
      </div>
      {editing ? <PlanDialog productId={productId} plan={editing === "new" ? null : editing} sortOrder={data?.items.length ?? 0} onClose={() => setEditing(null)} /> : null}
    </Card>
  );
}
