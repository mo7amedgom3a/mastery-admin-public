import { useState, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { campaignQueries, type AudiencePreview, type CampaignAudience, type CampaignOptions } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { AppLink } from "@/components/ui/app-link";
import { Alert, Button, Card, Field } from "@/components/ui/kit";
import { MultiSelect } from "@/components/ui/multi-select";
import { UNPAID, useDebounced } from "@/features/emails/campaigns";
import { studioError } from "@/features/emails/lib";

type Props = {
  audience: CampaignAudience;
  onChange: (audience: CampaignAudience) => void;
  options: CampaignOptions;
  disabled?: boolean;
  title?: string;
  /** For an automatic message: the rest after a campaign doesn't apply, so it isn't asked. */
  automatic?: boolean;
};

const ANY = "any";
const PERIODS = [7, 14, 30, 60, 90, 180, 365];

/** Who gets the campaign: filters on orders and customers, or a list of e-mails. */
export function CampaignAudienceForm({ audience, onChange, options, disabled = false, title, automatic = false }: Props) {
  const t = useT();
  const set = (patch: Partial<CampaignAudience>) => onChange({ ...audience, ...patch });
  const mode = audience.mode ?? "filters";
  const statuses = audience.order_statuses ?? [];
  const unpaid = UNPAID.every((status) => statuses.includes(status)) && statuses.length === UNPAID.length;
  const number = (value: string) => (value.trim() === "" ? null : Number(value));
  const basket = audience.basket ?? null;
  const more = Boolean(
    audience.order_amount_min || audience.provider || audience.coupon || audience.countries?.length || audience.inactive_days ||
      audience.signup_days_min || audience.signup_days_max || audience.owns_product_ids?.length || audience.not_owns_product_ids?.length ||
      audience.orders_max || (audience.open_ticket ?? ANY) !== ANY || (!automatic && audience.quiet_days !== undefined) || audience.wait_hours !== undefined,
  );

  return (
    <Card title={title ?? t("1. لمن تُرسل", "1. Who gets it")}>
      <fieldset className="ma-em-stack ma-em-plain" disabled={disabled}>
        <div className="ma-em-seg" role="group" aria-label={t("طريقة اختيار العملاء", "How customers are chosen")}>
          <button type="button" aria-pressed={mode === "filters"} onClick={() => set({ mode: "filters" })}>
            {t("حسب فلاتر", "By filters")}
          </button>
          <button type="button" aria-pressed={mode === "list"} onClick={() => set({ mode: "list" })}>
            {t("عملاء محددون", "Named customers")}
          </button>
        </div>

        {mode === "list" ? (
          <EmailList audience={audience} set={set} />
        ) : (
          <>
            <Group label={t("حالة الطلب", "Order status")}>
              <button
                type="button"
                className="ma-chip"
                aria-pressed={unpaid}
                onClick={() => set({ order_statuses: unpaid ? [] : UNPAID })}
              >
                {t("كل ما لم يُدفع", "Everything unpaid")}
              </button>
              {Object.entries(options.order_statuses).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className="ma-chip"
                  aria-pressed={!unpaid && statuses.includes(value)}
                  onClick={() => {
                    const current = unpaid ? [] : statuses;
                    set({ order_statuses: current.includes(value) ? current.filter((s) => s !== value) : [...current, value] });
                  }}
                >
                  {label}
                </button>
              ))}
            </Group>

            {statuses.length ? (
              <div className="ma-em-filters ma-em-filters--flush">
                <Field
                  id="aud-min"
                  type="number"
                  min={1}
                  max={100}
                  label={t("عدد هذه الطلبات من", "At least this many")}
                  hint={t("2 يعني: حاول مرتين أو أكثر.", "2 means: tried twice or more.")}
                  value={audience.orders_min ?? 1}
                  onChange={(v) => set({ orders_min: Math.max(1, number(v) ?? 1) })}
                />
                <Field
                  id="aud-days"
                  label={t("خلال", "Within")}
                  value={String(audience.order_days ?? ANY)}
                  onChange={(v) => set({ order_days: v === ANY ? null : Number(v) })}
                  options={[
                    [ANY, t("كل الفترات", "Any time")],
                    ...PERIODS.map((d): [string, string] => [String(d), t(`آخر ${d} يومًا`, `Last ${d} days`)]),
                    ...(audience.order_days && !PERIODS.includes(audience.order_days)
                      ? [[String(audience.order_days), t(`آخر ${audience.order_days} يومًا`, `Last ${audience.order_days} days`)] as [string, string]]
                      : []),
                  ]}
                />
                <Labelled label={t("نوع المنتج", "Kind of product")}>
                  <MultiSelect
                    label={t("كل الأنواع", "All kinds")}
                    options={Object.entries(options.product_types).map(([value, label]) => ({ value, label }))}
                    selected={audience.product_types ?? []}
                    onChange={(product_types) => set({ product_types })}
                  />
                </Labelled>
                <Labelled label={t("منتجات محددة", "Certain products")}>
                  <ProductSelect label={t("كل المنتجات", "All products")} selected={audience.product_ids ?? []} onChange={(product_ids) => set({ product_ids })} />
                </Labelled>
              </div>
            ) : null}

            <Group label={t("السلة والمفضلة", "Cart and wishlist")}>
              {([["cart", t("في سلته منتجات", "Has products in the cart")], ["wishlist", t("في مفضلته منتجات", "Has products in the wishlist")]] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className="ma-chip"
                  aria-pressed={basket === value}
                  onClick={() => set(basket === value ? { basket: null, basket_days: null, basket_product_types: [] } : { basket: value, basket_days: audience.basket_days ?? 30 })}
                >
                  {label}
                </button>
              ))}
            </Group>
            {basket ? (
              <div className="ma-em-filters ma-em-filters--flush">
                <Field
                  id="aud-basket-days"
                  type="number"
                  min={1}
                  max={1095}
                  label={t("أضاف منتجًا خلال آخر (أيام)", "Added a product in the last (days)")}
                  hint={t("من بدأ طلبًا بعدها لا يُحسب هنا، بل في الطلبات غير المدفوعة.", "Whoever started an order since counts under unpaid orders instead.")}
                  value={audience.basket_days ?? ""}
                  onChange={(v) => set({ basket_days: number(v) })}
                />
                <Labelled label={t("نوع المنتج", "Kind of product")}>
                  <MultiSelect
                    label={t("كل الأنواع", "All kinds")}
                    options={Object.entries(options.product_types).map(([value, label]) => ({ value, label }))}
                    selected={audience.basket_product_types ?? []}
                    onChange={(basket_product_types) => set({ basket_product_types })}
                  />
                </Labelled>
              </div>
            ) : null}
            {audience.among?.length ? (
              <div className="ma-em-row">
                <span className="ma-em-stat">
                  {t(`من بين ${formatNumber(audience.among.length)} عميل اخترتهم فقط، ما داموا يطابقون الفلاتر.`, `Only among the ${formatNumber(audience.among.length)} customers you picked, while they match the filters.`)}
                </span>
                <Button sm kind="ghost" icon="x" label={t("كل من يطابق", "Everyone who matches")} onClick={() => set({ among: [] })} />
              </div>
            ) : null}

            <div className="ma-em-filters ma-em-filters--flush">
              <Field
                id="aud-buyer"
                label={t("الشراء من قبل", "Bought before")}
                value={audience.buyer ?? ANY}
                onChange={(v) => set({ buyer: v as CampaignAudience["buyer"] })}
                options={[[ANY, t("الجميع", "Everyone")], ["never_paid", t("لم يشترِ من قبل", "Never paid")], ["has_paid", t("اشترى من قبل", "Paid before")]]}
              />
              <Field
                id="aud-sub"
                label={t("الاشتراك", "Subscription")}
                value={audience.subscription ?? ANY}
                onChange={(v) => set({ subscription: v as CampaignAudience["subscription"] })}
                options={[
                  [ANY, t("الجميع", "Everyone")],
                  ["active", t("مشترك الآن", "Subscribed now")],
                  ["ended", t("انتهى اشتراكه", "Subscription ended")],
                  ["never", t("لم يشترك", "Never subscribed")],
                ]}
              />
            </div>

            <details className="ma-em-more" open={more || undefined}>
              <summary>{t("فلاتر أخرى", "More filters")}</summary>
              <div className="ma-em-filters ma-em-filters--flush">
                {statuses.length ? (
                  <>
                    <Field id="aud-max" type="number" min={1} label={t("عدد هذه الطلبات حتى", "At most this many orders")} value={audience.orders_max ?? ""} onChange={(v) => set({ orders_max: number(v) })} />
                    <Field
                      id="aud-amount"
                      type="number"
                      min={0}
                      label={t("مبلغ الطلب من", "Order total from")}
                      value={audience.order_amount_min ?? ""}
                      onChange={(v) => set({ order_amount_min: number(v), currency: audience.currency ?? options.currencies[0] ?? "USD" })}
                    />
                    <Field
                      id="aud-currency"
                      label={t("عملة الطلب", "Order currency")}
                      value={audience.currency ?? ANY}
                      onChange={(v) => set({ currency: v === ANY ? null : v })}
                      options={[[ANY, t("كل العملات", "Any")], ...options.currencies.map((c): [string, string] => [c, c])]}
                    />
                    <Field
                      id="aud-provider"
                      label={t("طريقة الدفع", "Paid through")}
                      value={audience.provider ?? ANY}
                      onChange={(v) => set({ provider: v === ANY ? null : (v as CampaignAudience["provider"]) })}
                      options={[[ANY, t("الكل", "Any")], ["stripe", "Stripe"], ["tamara", t("تمارا", "Tamara")]]}
                    />
                    <Field id="aud-coupon" label={t("استخدم كوبون", "Used coupon")} value={audience.coupon ?? ""} onChange={(v) => set({ coupon: v || null })} maxLength={80} dir="ltr" />
                    <Field
                      id="aud-wait"
                      type="number"
                      min={0}
                      max={720}
                      label={t("انتظر بعد الطلب (ساعات)", "Wait after the order (hours)")}
                      hint={t("حتى لا تصل الرسالة لمن يدفع الآن.", "So it never reaches someone paying right now.")}
                      value={audience.wait_hours ?? (automatic ? 0 : 2)}
                      onChange={(v) => set({ wait_hours: number(v) ?? (automatic ? 0 : 2) })}
                    />
                  </>
                ) : null}
                <Labelled label={t("الدولة", "Country")}>
                  <MultiSelect
                    label={t("كل الدول", "All countries")}
                    options={options.countries.map((c) => ({ value: c.code, label: c.name }))}
                    selected={audience.countries ?? []}
                    onChange={(countries) => set({ countries })}
                  />
                </Labelled>
                <Labelled label={t("يملك أحد هذه المنتجات", "Owns one of these")}>
                  <ProductSelect label={t("لا شرط", "No condition")} selected={audience.owns_product_ids ?? []} onChange={(owns_product_ids) => set({ owns_product_ids })} />
                </Labelled>
                <Labelled label={t("لا يملك هذه المنتجات", "Owns none of these")}>
                  <ProductSelect label={t("لا شرط", "No condition")} selected={audience.not_owns_product_ids ?? []} onChange={(not_owns_product_ids) => set({ not_owns_product_ids })} />
                </Labelled>
                <Field id="aud-inactive" type="number" min={1} label={t("لم يدخل منذ (أيام)", "Inactive for (days)")} value={audience.inactive_days ?? ""} onChange={(v) => set({ inactive_days: number(v) })} />
                <Field id="aud-signup-max" type="number" min={0} label={t("سجّل خلال آخر (أيام)", "Signed up in the last (days)")} value={audience.signup_days_max ?? ""} onChange={(v) => set({ signup_days_max: number(v) })} />
                <Field id="aud-signup-min" type="number" min={0} label={t("سجّل قبل أكثر من (أيام)", "Signed up more than (days) ago")} value={audience.signup_days_min ?? ""} onChange={(v) => set({ signup_days_min: number(v) })} />
                <Field
                  id="aud-ticket"
                  label={t("تذكرة دعم مفتوحة", "Open support ticket")}
                  value={audience.open_ticket ?? ANY}
                  onChange={(v) => set({ open_ticket: v as CampaignAudience["open_ticket"] })}
                  options={[[ANY, t("لا يهم", "Either")], ["no", t("بلا تذكرة مفتوحة", "Without one")], ["yes", t("لديه تذكرة مفتوحة", "With one")]]}
                />
                {automatic ? null : <Field
                  id="aud-quiet"
                  type="number"
                  min={0}
                  max={90}
                  label={t("استبعد من وصلته حملة خلال (أيام)", "Leave out if sent a campaign within (days)")}
                  value={audience.quiet_days ?? 3}
                  onChange={(v) => set({ quiet_days: number(v) ?? 3 })}
                />}
              </div>
            </details>
          </>
        )}
      </fieldset>
    </Card>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ma-field">
      <span className="ma-label">{label}</span>
      <div className="ma-em-chips" role="group" aria-label={label}>{children}</div>
    </div>
  );
}

export function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ma-field">
      <span className="ma-label">{label}</span>
      {children}
    </div>
  );
}

function EmailList({ audience, set }: { audience: CampaignAudience; set: (patch: Partial<CampaignAudience>) => void }) {
  const t = useT();
  const [text, setText] = useState((audience.emails ?? []).join("\n"));
  const picked = audience.customer_ids?.length ?? 0;
  return (
    <>
      <Field
        id="aud-emails"
        type="textarea"
        rows={5}
        dir="ltr"
        label={t("بريد العملاء", "Customers' e-mails")}
        hint={t("بريد في كل سطر، حتى 500.", "One per line, up to 500.")}
        value={text}
        onChange={(value) => {
          setText(value);
          set({ emails: value.split(/[\s,;،]+/).filter(Boolean) });
        }}
      />
      {picked ? (
        <div className="ma-em-row">
          <span className="ma-em-stat">{t(`و${formatNumber(picked)} عميل محدد من قبل.`, `And ${formatNumber(picked)} customers already picked.`)}</span>
          <Button sm kind="ghost" icon="x" label={t("إزالتهم", "Remove them")} onClick={() => set({ customer_ids: [] })} />
        </div>
      ) : null}
    </>
  );
}

export function ProductSelect({ label, selected, onChange }: { label: string; selected: string[]; onChange: (ids: string[]) => void }) {
  const [query, setQuery] = useState("");
  const term = useDebounced(query.trim(), 300);
  const found = useQuery({ ...campaignQueries.products({ q: term || undefined }), placeholderData: keepPreviousData });
  const chosen = useQuery({ ...campaignQueries.products({ ids: selected }), enabled: selected.length > 0, placeholderData: keepPreviousData });
  const options = new Map(selected.map((id) => [id, "…"]));
  for (const product of [...(chosen.data?.items ?? []), ...(found.data?.items ?? [])]) options.set(product.product_id, product.title);
  return (
    <MultiSelect
      label={label}
      options={[...options].map(([value, name]) => ({ value, label: name }))}
      selected={selected}
      onChange={onChange}
      onSearch={setQuery}
    />
  );
}

/** The live count beside the filters, with the first customers it found. */
export function AudienceCount({ preview, error, loading, unpaid }: { preview?: AudiencePreview; error: unknown; loading: boolean; unpaid: boolean }) {
  const t = useT();
  return (
    <Card title={t("العملاء المطابقون الآن", "Customers who match now")}>
      <div className="ma-em-stack" aria-live="polite" aria-busy={loading}>
        {error ? (
          <p className="ma-em-stat">{studioError(error)?.message}</p>
        ) : preview ? (
          <>
            <p className="ma-em-count" style={{ opacity: loading ? 0.5 : 1 }}>
              <strong>{formatNumber(preview.count)}</strong> {t("عميل", "customers")}
            </p>
            {preview.opted_out ? (
              <p className="ma-em-stat">{t(`${formatNumber(preview.opted_out)} آخرون أوقفوا هذه الرسائل ولن تصلهم.`, `${formatNumber(preview.opted_out)} more stopped these e-mails and won't get it.`)}</p>
            ) : null}
            {preview.over_limit ? <Alert kind="warning" title={t("العدد أكبر من الحد الأقصى. أضف فلاتر.", "Too many. Add filters.")} /> : null}
            {preview.unknown_emails.length ? (
              <Alert kind="warning" title={t("ليسوا عملاء لدينا", "Not our customers")}>
                <bdi>{preview.unknown_emails.join("، ")}</bdi>
              </Alert>
            ) : null}
            {preview.items.length ? (
              <ul className="ma-em-people">
                {preview.items.map((person) => (
                  <li key={person.customer_id}>
                    <AppLink to={`/customers/${person.customer_id}`}>{person.full_name || person.email}</AppLink>
                    <small>
                      {[person.product, person.orders > 1 ? t(`${person.orders} طلبات`, `${person.orders} orders`) : null].filter(Boolean).join(" · ") || <bdi>{person.email}</bdi>}
                    </small>
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : (
          <p className="ma-em-stat">{t("جارٍ العد…", "Counting…")}</p>
        )}
        <p className="ma-em-stat">
          {unpaid ? t("لا تصل الرسالة لمن اشترى المنتج بعد ذلك. ", "Whoever bought the product since is left out. ") : null}
          {t("نتحقق من كل عميل مرة أخرى قبل الإرسال إليه.", "Each customer is checked again right before their e-mail.")}
        </p>
      </div>
    </Card>
  );
}
