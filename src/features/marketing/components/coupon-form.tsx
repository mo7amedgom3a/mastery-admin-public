import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { listCategories, type Coupon, type CouponInput } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Button, ErrorAlert, Field, FormActions } from "@/components/ui/kit";
import { MultiSelect } from "@/components/ui/multi-select";
import { CouponProductPicker, type LiveCohorts } from "@/features/marketing/components/coupon-product-picker";

type FormState = {
  code: string;
  name: string;
  description: string;
  kind: "percent" | "fixed";
  value: string;
  maxDiscount: string;
  minSubtotal: string;
  usageLimit: string;
  perCustomerLimit: string;
  startsAt: string;
  endsAt: string;
  productIds: string[];
  /** Live diplomas narrowed to some cohorts. */
  liveCohorts: LiveCohorts;
  categoryIds: string[];
  firstPurchaseOnly: boolean;
  /** Shown on every price it covers, with no code typed. */
  autoApply: boolean;
  isActive: boolean;
  /** Valid on every subscription plan (product type scope). */
  subscriptions: boolean;
  /** Valid on every one-off product (course, diploma, …) but not on subscriptions. */
  oneOffProducts: boolean;
  subscriptionDuration: "once" | "repeating" | "forever";
  subscriptionMonths: string;
  liveDiplomas: boolean;
};

/** Product types that together mean "every product except subscriptions". Live diplomas are left
 * out: a coupon reaches them only when it lists `live_diploma` or names the live product. */
const ONE_OFF_TYPES = ["course", "diploma", "package", "bundle", "consultation"] as const;

const toMajor = (minor: number | null | undefined) => (minor == null ? "" : String(minor / 100));
const toMinor = (major: string) => (major.trim() === "" ? null : Math.round(Number(major) * 100));
const toInt = (value: string) => (value.trim() === "" ? null : Number.parseInt(value, 10));

/** The form edits whole days. A day nobody changed keeps the exact time already saved. */
const keepTime = (day: string, saved: string | null | undefined) => (saved && saved.slice(0, 10) === day ? saved : day || null);

const oneOffTypes = (coupon?: Coupon) =>
  (coupon?.product_types ?? []).filter((type) => type !== "subscription" && type !== "live_diploma");

function initialState(coupon?: Coupon): FormState {
  return {
    code: coupon?.code ?? "",
    name: coupon?.name ?? "",
    description: coupon?.description ?? "",
    kind: coupon?.kind ?? "percent",
    value: coupon ? String(coupon.value) : "",
    maxDiscount: toMajor(coupon?.max_discount_minor),
    minSubtotal: toMajor(coupon?.min_subtotal_minor),
    usageLimit: coupon?.usage_limit != null ? String(coupon.usage_limit) : "",
    perCustomerLimit: coupon?.per_customer_limit != null ? String(coupon.per_customer_limit) : "1",
    startsAt: coupon?.starts_at?.slice(0, 10) ?? "",
    endsAt: coupon?.ends_at?.slice(0, 10) ?? "",
    productIds: coupon?.product_ids ?? [],
    liveCohorts: coupon?.live_cohorts ?? {},
    categoryIds: coupon?.category_ids ?? [],
    firstPurchaseOnly: coupon?.first_purchase_only ?? false,
    autoApply: coupon?.auto_apply ?? false,
    isActive: coupon?.is_active ?? true,
    subscriptions: (coupon?.product_types ?? []).includes("subscription"),
    oneOffProducts: oneOffTypes(coupon).length > 0,
    liveDiplomas: (coupon?.product_types ?? []).includes("live_diploma"),
    subscriptionDuration: coupon?.subscription_duration ?? "once",
    subscriptionMonths: coupon?.subscription_months != null ? String(coupon.subscription_months) : "3",
  };
}

function Check({ id, label, hint, checked, onChange }: { id: string; label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="ma-check" htmlFor={id}>
      <input id={id} type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>
        {label}
        {hint ? <span className="ma-member__meta"> · {hint}</span> : null}
      </span>
    </label>
  );
}

/** Create/edit form of a native coupon. Amounts are typed in dollars and sent in cents. */
export function CouponForm({
  coupon,
  pending,
  error,
  submitLabel,
  cancelHref,
  onSubmit,
}: {
  coupon?: Coupon;
  pending: boolean;
  error: unknown;
  submitLabel: string;
  cancelHref: string;
  onSubmit: (body: CouponInput) => void;
}) {
  const t = useT();
  const [form, setForm] = useState<FormState>(() => initialState(coupon));
  const set = <K extends keyof FormState>(key: K) => (value: FormState[K]) => setForm((prev) => ({ ...prev, [key]: value }));
  // Reports and customers already know a used code at its value.
  const locked = Boolean(coupon && coupon.stats.redemptions + coupon.stats.reserved > 0);

  // Made for one customer, or by a marketer: these never apply by themselves.
  const personal = Boolean(coupon?.customer_id) || coupon?.source === "referral" || coupon?.source === "ai_path";

  const categories = useQuery({
    queryKey: ["marketing", "coupons", "category-options"],
    queryFn: () => listCategories({ limit: 200 }),
    staleTime: 5 * 60_000,
  });
  const categoryOptions = (categories.data?.items ?? [])
    .filter((c) => c.category_id)
    .map((c) => ({ value: String(c.category_id), label: c.name ?? String(c.category_id) }));

  // Cohorts of a diploma the coupon no longer covers are not sent.
  const liveCohorts = Object.fromEntries(Object.entries(form.liveCohorts).filter(([id, cohorts]) => cohorts.length > 0 && (form.liveDiplomas || form.productIds.includes(id))));
  const setProducts = (ids: string[]) =>
    setForm((prev) => ({
      ...prev,
      productIds: ids,
      // Taking a diploma off the coupon forgets its cohorts.
      liveCohorts: Object.fromEntries(Object.entries(prev.liveCohorts).filter(([id]) => ids.includes(id) || !prev.productIds.includes(id))),
    }));

  // Shown under each field once the user tries to save (BUG-032: the button used to just do nothing).
  const [attempted, setAttempted] = useState(false);
  const errors = {
    code: !form.code.trim() ? t("اكتب كود الكوبون.", "Enter the coupon code.") : null,
    value:
      form.value === "" || Number(form.value) <= 0
        ? t("أدخل قيمة خصم أكبر من صفر.", "Enter a discount greater than zero.")
        : form.kind === "percent" && Number(form.value) > 100
          ? t("النسبة لا تتجاوز 100%.", "A percentage can't exceed 100%.")
          : null,
    endsAt:
      form.startsAt && form.endsAt && form.endsAt <= form.startsAt
        ? t("تاريخ الانتهاء يجب أن يكون بعد تاريخ البدء.", "The end date must be after the start date.")
        : null,
    months:
      form.subscriptionDuration === "repeating" && !(Number(form.subscriptionMonths) >= 1 && Number(form.subscriptionMonths) <= 36)
        ? t("من 1 إلى 36 شهرًا.", "Between 1 and 36 months.")
        : null,
    autoApply:
      form.autoApply && !personal && Object.keys(liveCohorts).length > 0
        ? t("كوبون لدفعات محددة لا يُطبَّق تلقائيًا. اختر «كل الدفعات» أو أوقف التطبيق التلقائي.", "A coupon for some cohorts can't apply automatically. Choose “All cohorts” or turn automatic off.")
        : null,
  };
  const invalid = Object.values(errors).some(Boolean);
  const shown = (message: string | null) => (attempted ? message : null);

  const submit = () =>
    onSubmit({
      code: form.code.trim(),
      kind: form.kind,
      value: form.value,
      name: form.name.trim() || null,
      description: form.description.trim() || null,
      currency_code: "USD",
      max_discount_minor: form.kind === "percent" ? toMinor(form.maxDiscount) : null,
      min_subtotal_minor: toMinor(form.minSubtotal),
      usage_limit: toInt(form.usageLimit),
      per_customer_limit: toInt(form.perCustomerLimit),
      starts_at: keepTime(form.startsAt, coupon?.starts_at),
      ends_at: keepTime(form.endsAt, coupon?.ends_at),
      product_ids: form.productIds,
      live_cohorts: liveCohorts,
      category_ids: form.categoryIds,
      first_purchase_only: form.firstPurchaseOnly,
      auto_apply: form.autoApply && !personal,
      is_active: form.isActive,
      customer_id: coupon?.customer_id ?? null,
      product_types: [
        // A coupon saved for only some of these types keeps them.
        ...(form.oneOffProducts ? (oneOffTypes(coupon).length ? oneOffTypes(coupon) : ONE_OFF_TYPES) : []),
        ...(form.liveDiplomas ? (["live_diploma"] as const) : []),
        ...(form.subscriptions ? (["subscription"] as const) : []),
      ],
      subscription_duration: form.subscriptionDuration,
      subscription_months: form.subscriptionDuration === "repeating" ? toInt(form.subscriptionMonths) : null,
    });

  return (
    <form
      className="ma-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setAttempted(true);
        if (pending || invalid) return;
        submit();
      }}
    >
      <div className="ma-form-grid ma-form-grid--2">
        <Field
          id="coupon-code"
          label={t("الكود", "Code")}
          hint={locked ? t("لا يمكن تغييره بعد الاستخدام.", "Locked after first use.") : t("ما يكتبه العميل عند الدفع، مثل SUMMER25.", "What the customer types at checkout, e.g. SUMMER25.")}
          dir="ltr"
          required
          disabled={locked}
          error={shown(errors.code)}
          value={form.code}
          onChange={(v) => set("code")(v.toUpperCase().replace(/\s+/g, ""))}
        />
        <Field id="coupon-name" label={t("الاسم الداخلي", "Internal name")} value={form.name} onChange={set("name")} />
        <Field
          id="coupon-kind"
          label={t("نوع الخصم", "Discount type")}
          options={[
            ["percent", t("نسبة مئوية", "Percentage")],
            ["fixed", t("مبلغ ثابت (USD)", "Fixed amount (USD)")],
          ]}
          disabled={locked}
          value={form.kind}
          onChange={(v) => set("kind")(v as FormState["kind"])}
        />
        <Field
          id="coupon-value"
          type="number"
          label={form.kind === "percent" ? t("النسبة (%)", "Percent (%)") : t("المبلغ (USD)", "Amount (USD)")}
          min={0}
          max={form.kind === "percent" ? 100 : undefined}
          step="0.01"
          dir="ltr"
          required
          disabled={locked}
          error={shown(errors.value)}
          value={form.value}
          onChange={set("value")}
        />
        {form.kind === "percent" ? (
          <Field id="coupon-max" type="number" label={t("أقصى خصم (USD)", "Max discount (USD)")} hint={t("اختياري.", "Optional.")} min={0} step="0.01" dir="ltr" value={form.maxDiscount} onChange={set("maxDiscount")} />
        ) : (
          <span aria-hidden="true" />
        )}
        <Field id="coupon-min" type="number" label={t("أدنى قيمة للطلب (USD)", "Minimum order (USD)")} hint={t("مثال: 300 لطلبات فوق 300$.", "e.g. 300 for orders over $300.")} min={0} step="0.01" dir="ltr" value={form.minSubtotal} onChange={set("minSubtotal")} />
        <Field id="coupon-usage" type="number" label={t("حد الاستخدام الكلي", "Total uses")} hint={t("فارغ = بلا حد.", "Empty = unlimited.")} min={1} dir="ltr" value={form.usageLimit} onChange={set("usageLimit")} />
        <Field id="coupon-per-customer" type="number" label={t("لكل عميل", "Uses per customer")} hint={t("فارغ = بلا حد.", "Empty = unlimited.")} min={1} dir="ltr" value={form.perCustomerLimit} onChange={set("perCustomerLimit")} />
        <Field id="coupon-start" type="date" label={t("يبدأ", "Starts")} value={form.startsAt} max={form.endsAt || undefined} onChange={set("startsAt")} />
        <Field id="coupon-end" type="date" label={t("ينتهي", "Ends")} value={form.endsAt} min={form.startsAt || undefined} error={shown(errors.endsAt)} onChange={set("endsAt")} />
      </div>

      <div className="ma-field">
        <span className="ma-label">{t("يسري على", "Applies to")}</span>
        <CouponProductPicker selected={form.productIds} onChange={setProducts} liveCohorts={form.liveCohorts} onLiveCohortsChange={set("liveCohorts")} />
        <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
          <MultiSelect label={t("كل الفئات", "All categories")} options={categoryOptions} selected={form.categoryIds} onChange={set("categoryIds")} searchPlaceholder={t("ابحث عن فئة…", "Search categories…")} />
        </div>
        <span className="ma-help">
          {t(
            "بدون اختيار يسري الكوبون على الطلب كله عدا الدبلومات المباشرة. لخصم دبلوم مباشر اختره من قائمة المنتجات أو فعّل «يسري على كل الدبلومات المباشرة».",
            "With nothing selected the coupon applies to the whole order except live diplomas. To discount a live diploma, pick it in the products list or tick “Valid on every live diploma”.",
          )}
        </span>
      </div>

      <Check
        id="coupon-one-off"
        label={t("يسري على كل المنتجات (بدون الاشتراكات)", "Valid on every product (not subscriptions)")}
        hint={t("الدورات والدبلومات والباقات والاستشارات (عدا الدبلومات المباشرة)", "courses, diplomas, packages, bundles, consultations (not live diplomas)")}
        checked={form.oneOffProducts}
        onChange={set("oneOffProducts")}
      />
      <Check
        id="coupon-live"
        label={t("يسري على كل الدبلومات المباشرة", "Valid on every live diploma")}
        hint={t("يُدخله العميل في نافذة الدفع بصفحة الدبلوم", "the customer enters it in the diploma page's pay dialog")}
        checked={form.liveDiplomas}
        onChange={set("liveDiplomas")}
      />
      <Check
        id="coupon-subscriptions"
        label={t("يسري على الاشتراكات", "Valid on subscriptions")}
        hint={t("كل خطط الاشتراك والوصول غير المحدود", "every subscription / unlimited-access plan")}
        checked={form.subscriptions}
        onChange={set("subscriptions")}
      />
      {form.subscriptions || form.productIds.length > 0 ? (
        <div className="ma-form-grid ma-form-grid--2">
          <Field
            id="coupon-sub-duration"
            label={t("مدة الخصم على الاشتراك", "Discount length on subscriptions")}
            options={[
              ["once", t("أول فترة فقط", "First period only")],
              ["repeating", t("عدد من الأشهر", "A number of months")],
              ["forever", t("كل التجديدات", "Every renewal")],
            ]}
            value={form.subscriptionDuration}
            onChange={(v) => set("subscriptionDuration")(v as FormState["subscriptionDuration"])}
            hint={t("يُطبَّق في Stripe على فواتير الاشتراك.", "Applied by Stripe to the subscription invoices.")}
          />
          {form.subscriptionDuration === "repeating" ? (
            <Field
              id="coupon-sub-months"
              type="number"
              dir="ltr"
              min={1}
              max={36}
              label={t("عدد الأشهر", "Months")}
              required
              error={shown(errors.months)}
              value={form.subscriptionMonths}
              onChange={set("subscriptionMonths")}
            />
          ) : (
            <span aria-hidden="true" />
          )}
        </div>
      ) : null}

      {personal ? null : (
        <Check
          id="coupon-auto"
          label={t("يُطبَّق تلقائيًا على الأسعار", "Apply to prices automatically")}
          hint={t(
            "يظهر السعر بعد الخصم في كل المتجر بجانب السعر الأصلي مشطوبًا، ويدفعه العميل دون كتابة الكود. إن وُجد أكثر من كوبون تلقائي يُطبَّق الأكبر خصمًا",
            "The whole store shows the discounted price beside the original struck through, and customers pay it without typing the code. With several automatic coupons, the largest discount applies",
          )}
          checked={form.autoApply}
          onChange={set("autoApply")}
        />
      )}
      {shown(errors.autoApply) ? <p className="ma-help ma-help--error" role="alert">{errors.autoApply}</p> : null}
      <Check id="coupon-first" label={t("أول عملية شراء فقط", "First purchase only")} hint={t("للعملاء الذين لم يدفعوا من قبل", "customers with no paid order yet")} checked={form.firstPurchaseOnly} onChange={set("firstPurchaseOnly")} />
      <Check id="coupon-active" label={t("مفعّل", "Active")} checked={form.isActive} onChange={set("isActive")} />
      <Field id="coupon-description" type="textarea" rows={3} label={t("ملاحظات", "Notes")} value={form.description} onChange={set("description")} />

      {attempted && invalid ? (
        <p className="ma-help ma-help--error" role="alert">
          {t("راجع الحقول المعلَّمة أعلاه قبل الحفظ. الحقول التي تحمل * إجبارية.", "Fix the highlighted fields above. Fields marked * are required.")}
        </p>
      ) : null}
      <ErrorAlert error={error} title={t("تعذّر حفظ الكوبون", "Couldn't save the coupon")} />
      <FormActions>
        <Button type="submit" kind="primary" icon="check" label={pending ? t("جارٍ الحفظ…", "Saving…") : submitLabel} disabled={pending} />
        <Button kind="ghost" label={t("إلغاء", "Cancel")} href={cancelHref} />
      </FormActions>
    </form>
  );
}
