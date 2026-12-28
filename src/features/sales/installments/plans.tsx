import { useState } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";

import { installmentsKeys, installmentsQueries, saveInstallmentPlan, switchInstallmentProducts, type InstallmentMode, type InstallmentPlan, type InstallmentPlanInput } from "@/lib/api";
import { formatDate, formatMinor } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { SegmentedChoice } from "@/features/learning/product-form";
import { AppLink } from "@/components/ui/app-link";
import { Alert, Badge, Button, Card, Empty, ErrorAlert, Field, FormActions, Loading } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";

import { MODE, NOT_ALLOWED } from "./labels";
import { whole } from "./numbers";

type Kind = InstallmentPlanInput["first_payment_kind"];

const toInput = (plan: InstallmentPlan): InstallmentPlanInput => ({
  name: plan.name, payments_count: plan.payments_count, first_payment_kind: plan.first_payment_kind,
  first_payment_value: plan.first_payment_value, is_active: plan.is_active, sort_order: plan.sort_order,
});

/** A plan or a switch changes what products show, here and in the products list. */
function refreshPlans(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: installmentsKeys.allPlans });
  void queryClient.invalidateQueries({ queryKey: installmentsKeys.products });
}

/** `productId` null: a default plan. */
function PlanDialog({ productId, plan, sortOrder, onClose }: { productId: string | null; plan: InstallmentPlan | null; sortOrder: number; onClose: () => void }) {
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
      refreshPlans(queryClient);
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

function usePlanToggle() {
  const t = useT();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (plan: InstallmentPlan) => saveInstallmentPlan(plan.product_id ?? null, plan.template_id, { ...toInput(plan), is_active: !plan.is_active }),
    onSuccess: (_, plan) => {
      toast.success(plan.is_active ? t("أُوقفت الخطة", "Plan switched off") : t("فُعّلت الخطة", "Plan switched on"));
      refreshPlans(queryClient);
    },
  });
}

/** One plan: its state, the buttons (when it can be changed here) and today's amounts. */
function PlanPanel({ plan, toggle, onEdit, canSwitchOn = true, tooSmall = false }: { plan: InstallmentPlan; toggle?: ReturnType<typeof usePlanToggle>; onEdit?: () => void; canSwitchOn?: boolean; tooSmall?: boolean }) {
  const t = useT();
  const examples = Object.entries(plan.examples ?? {});
  return (
    <section className="ma-panel grid gap-3" aria-label={plan.name}>
      <div className="flex flex-wrap items-center gap-2">
        <strong>{plan.name}</strong>
        <Badge def={plan.is_active ? { label: { ar: "مفعّلة", en: "On" }, tone: "success" } : { label: { ar: "موقوفة", en: "Off" }, tone: "neutral" }} />
        <span className="ma-help">{t(`${plan.payments_count} دفعات شهرية`, `${plan.payments_count} monthly payments`)}</span>
        {toggle && onEdit ? (
          <span className="flex flex-wrap gap-2" style={{ marginInlineStart: "auto" }}>
            <Button sm label={t("تعديل", "Edit")} onClick={onEdit} />
            <Button sm kind={plan.is_active ? "ghost" : "primary"} disabled={toggle.isPending || (!plan.is_active && !canSwitchOn)} label={plan.is_active ? t("إيقاف", "Switch off") : t("تفعيل", "Switch on")} onClick={() => toggle.mutate(plan)} />
          </span>
        ) : null}
      </div>
      {examples.length ? (
        <details className="ma-table-wrap" open={plan.payments_count <= 4}>
          <summary className="ma-help cursor-pointer">{t(`مواعيد ومبالغ ${plan.payments_count} دفعات`, `Dates and amounts of ${plan.payments_count} payments`)}</summary>
          <table className="ma-table">
            <thead>
              <tr>
                <th>{t("لو اشترى اليوم", "If bought today")}</th>
                {examples.map(([currency]) => <th key={currency}>{currency}</th>)}
              </tr>
            </thead>
            <tbody>
              {examples[0][1].map((payment, index) => (
                <tr key={payment.number}>
                  <td>{formatDate(payment.due_at)}</td>
                  {examples.map(([currency, payments]) => <td key={currency} className="ma-num">{formatMinor(payments[index].amount_minor, currency)}</td>)}
                </tr>
              ))}
              <tr>
                <td><strong>{t("الإجمالي", "Total")}</strong></td>
                {examples.map(([currency, payments]) => <td key={currency} className="ma-num"><strong>{formatMinor(payments.reduce((sum, p) => sum + p.amount_minor, 0), currency)}</strong></td>)}
              </tr>
            </tbody>
          </table>
        </details>
      ) : tooSmall ? <p className="ma-help">{t("لا تظهر للعملاء بهذا السعر: إحدى الدفعات أقل من الحد الأدنى، أو الدفعة الأولى أكبر من السعر.", "Customers don't see it at this price: a payment is too small, or the first one is above the price.")}</p> : null}
    </section>
  );
}

/** The plans every product offers, unless it has active plans of its own. */
export function DefaultPlansCard() {
  const t = useT();
  const canEdit = useCan("installments.configure");
  const plans = useQuery(installmentsQueries.defaultPlans());
  const toggle = usePlanToggle();
  const [editing, setEditing] = useState<InstallmentPlan | "new" | null>(null);
  const items = plans.data?.items ?? [];
  return (
    <Card title={t("الخطط العامة", "Default plans")} actions={canEdit ? <Button sm icon="plus" label={t("إضافة خطة", "Add a plan")} onClick={() => setEditing("new")} /> : null}>
      <div className="grid gap-4">
        <p className="ma-help">{t("تظهر لكل المنتجات والباقات السنوية ضمن نطاق السعر. إذا كان للمنتج خطط مفعّلة خاصة به، تظهر خططه بدلًا منها.", "Offered on every product and annual plan within the price range. A product with active plans of its own shows those instead.")}</p>
        {plans.isLoading ? <Loading /> : null}
        <ErrorAlert error={plans.error ?? toggle.error} />
        {plans.data && !items.some((plan) => plan.is_active) ? (
          <Alert kind="warning" title={t("لا خطة عامة مفعّلة", "No default plan is on")}>{t("يظهر التقسيط فقط للمنتجات التي لها خطط خاصة.", "Only products with plans of their own offer installments.")}</Alert>
        ) : null}
        {items.map((plan) => <PlanPanel key={plan.template_id} plan={plan} {...(canEdit ? { toggle, onEdit: () => setEditing(plan) } : {})} />)}
      </div>
      {editing ? <PlanDialog productId={null} plan={editing === "new" ? null : editing} sortOrder={items.length} onClose={() => setEditing(null)} /> : null}
    </Card>
  );
}

/** The installments of one product or subscription plan: on, off or by its price, and its plans with today's amounts. */
export function InstallmentPlans({ productId, subscription = false }: { productId: string; subscription?: boolean }) {
  const t = useT();
  const queryClient = useQueryClient();
  const canEdit = useCan("installments.configure");
  const plans = useQuery(installmentsQueries.plans(productId));
  const [editing, setEditing] = useState<InstallmentPlan | "new" | null>(null);
  const toggle = usePlanToggle();
  const change = useMutation({
    mutationFn: (mode: InstallmentMode) => switchInstallmentProducts({ product_ids: [productId], mode }),
    onSuccess: () => {
      toast.success(t("حُفظ إعداد التقسيط", "Installment setting saved"));
      refreshPlans(queryClient);
    },
  });
  const data = plans.data;
  const own = data?.items.filter((plan) => plan.product_id) ?? [];
  const defaults = data?.items.filter((plan) => !plan.product_id && plan.is_active) ?? [];
  const usesOwn = own.some((plan) => plan.is_active);
  // Live diplomas and unpriced products can't be split, whatever is chosen here.
  const canChoose = data !== undefined && (data.reason == null || ["switched_off", "below_minimum", "above_maximum"].includes(data.reason));
  const price = formatMinor(data?.price_sar_minor ?? 0, "SAR");

  return (
    <Card title={t("التقسيط المباشر", "Installments")} actions={canEdit && data?.eligible ? <Button sm icon="plus" label={t("إضافة خطة", "Add a plan")} onClick={() => setEditing("new")} /> : null}>
      <div className="grid gap-4">
        <p className="ma-help">
          {subscription
            ? t("سنة واحدة مقسمة على دفعات شهرية بالبطاقة. لا تتجدد تلقائيًا، ونذكّر العميل قبل نهايتها.", "One year split into monthly card payments. It doesn't renew by itself; the customer is reminded before it ends.")
            : t("يفتح الوصول بعد الدفعة الأولى، ثم تُسحب الباقية من البطاقة كل شهر.", "Access opens after the first payment; the rest is charged to the card each month.")}
        </p>
        {plans.isLoading ? <Loading /> : null}
        <ErrorAlert error={plans.error ?? toggle.error ?? change.error} />
        {data && canChoose && canEdit ? (
          <SegmentedChoice<InstallmentMode> label={t("التقسيط لهذا المنتج", "Installments for this product")} value={data.mode} onChange={(mode) => mode !== data.mode && !change.isPending && change.mutate(mode)}
            options={(["default", "on", "off"] as const).map((value) => ({ value, label: t(MODE[value].ar, MODE[value].en) }))} />
        ) : null}
        {data && !data.enabled ? <Alert kind="warning" title={t("التقسيط موقوف لكل المنتجات", "Installments are off for every product")}>{t("لا تُعرض أي خطة على العملاء، والعقود القائمة مستمرة.", "No plan is offered. Existing contracts continue.")}</Alert> : null}
        {data && !data.eligible ? (
          <Alert kind="warning" title={t("لا يظهر التقسيط لهذا المنتج", "Installments aren't offered for this product")}>
            {data.reason === "below_minimum"
              ? t(`سعره ${price}، ونطاق التقسيط يبدأ من ${formatMinor(data.minimum_price_sar * 100, "SAR")}. اختر «متاح دائمًا» لتستثنيه.`, `It costs ${price} and installments start at ${formatMinor(data.minimum_price_sar * 100, "SAR")}. Choose “Always on” to make an exception.`)
              : data.reason === "above_maximum"
                ? t(`سعره ${price}، ونطاق التقسيط ينتهي عند ${formatMinor((data.maximum_price_sar ?? 0) * 100, "SAR")}. اختر «متاح دائمًا» لتستثنيه.`, `It costs ${price} and installments end at ${formatMinor((data.maximum_price_sar ?? 0) * 100, "SAR")}. Choose “Always on” to make an exception.`)
                : data.reason ? t(NOT_ALLOWED[data.reason].ar, NOT_ALLOWED[data.reason].en) : null}
          </Alert>
        ) : null}
        {own.length ? <h3 className="ma-label">{t("خطط هذا المنتج", "Plans of this product")}</h3> : null}
        {own.map((plan) => <PlanPanel key={plan.template_id} plan={plan} canSwitchOn={data?.eligible} tooSmall={data?.eligible} {...(canEdit ? { toggle, onEdit: () => setEditing(plan) } : {})} />)}
        {data?.eligible && !usesOwn ? (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="ma-label">{t("الخطط العامة المعروضة الآن", "Default plans offered now")}</h3>
              <AppLink className="ma-link" to="/sales/installments?tab=settings">{t("تعديل الخطط العامة", "Change the default plans")}</AppLink>
            </div>
            {defaults.length ? defaults.map((plan) => <PlanPanel key={plan.template_id} plan={plan} tooSmall />) : <Empty text={t("لا خطة عامة مفعّلة، فلا يظهر التقسيط لهذا المنتج.", "No default plan is on, so this product has no installments.")} />}
          </>
        ) : null}
      </div>
      {editing ? <PlanDialog productId={productId} plan={editing === "new" ? null : editing} sortOrder={own.length} onClose={() => setEditing(null)} /> : null}
    </Card>
  );
}
