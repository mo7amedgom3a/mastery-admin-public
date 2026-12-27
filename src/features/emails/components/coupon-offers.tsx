import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { campaignQueries, type CouponChoice, type CouponOffer } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Alert, Badge, Button, Field } from "@/components/ui/kit";
import { MultiSelect } from "@/components/ui/multi-select";
import { useDebounced } from "@/features/emails/campaigns";
import { Labelled, ProductSelect } from "@/features/emails/components/campaign-audience";

const ANY = "any";
const MAX_OFFERS = 10;

/** Coupons to pick from by code or name, plus the ones already chosen whatever became of them. */
function useCoupons(ids: string[]) {
  const [query, setQuery] = useState("");
  const term = useDebounced(query.trim(), 300);
  const found = useQuery({ ...campaignQueries.coupons({ q: term || undefined }), placeholderData: keepPreviousData });
  const chosen = useQuery({ ...campaignQueries.coupons({ ids }), enabled: ids.length > 0, placeholderData: keepPreviousData });
  const known = new Map<string, CouponChoice>();
  for (const coupon of [...(found.data?.items ?? []), ...(chosen.data?.items ?? [])]) known.set(coupon.promotion_id, coupon);
  const options = [...new Set([...ids, ...(found.data?.items ?? []).map((c) => c.promotion_id)])].map((id) => {
    const coupon = known.get(id);
    return { value: id, label: coupon ? [coupon.code, coupon.discount, coupon.name].filter(Boolean).join(" · ") : "…" };
  });
  return { known, options, search: setQuery, error: found.error };
}

function hasConditions(offer: CouponOffer) {
  return Boolean(
    offer.product_types?.length || offer.product_ids?.length || (offer.orders_min ?? 1) > 1 || offer.amount_min ||
      (offer.buyer ?? ANY) !== ANY || offer.countries?.length,
  );
}

/** Where checkout itself takes the coupon, so nobody expects it to work elsewhere. */
function scopeOf(coupon: CouponChoice, types: Record<string, string>, t: ReturnType<typeof useT>) {
  return [
    coupon.product_types.length ? t("يعمل على: ", "Works on: ") + coupon.product_types.map((type) => types[type] ?? type).join("، ") : null,
    coupon.product_ids.length ? t("يعمل على منتجات محددة", "Works on certain products") : null,
    coupon.by_category ? t("يعمل على أقسام محددة", "Works on certain categories") : null,
    coupon.first_purchase_only ? t("لأول عملية شراء فقط", "First purchase only") : null,
    coupon.ends_at ? t(`ينتهي ${formatDate(coupon.ends_at)}`, `Ends ${formatDate(coupon.ends_at)}`) : null,
  ].filter(Boolean).join(" · ");
}

/** The coupons an e-mail gives out, in order: each customer gets the first that fits them and works on their order. */
export function CouponOffers({
  offers,
  onChange,
  required,
  onRequired,
  orders = true,
  disabled = false,
}: {
  offers: CouponOffer[];
  onChange: (offers: CouponOffer[]) => void;
  required: boolean;
  onRequired: (required: boolean) => void;
  /** Whether the e-mail is about an order: conditions on its product, amount and tries need one. */
  orders?: boolean;
  disabled?: boolean;
}) {
  const t = useT();
  const options = useQuery(campaignQueries.options());
  const ids = [...new Set(offers.map((offer) => offer.promotion_id))];
  const coupons = useCoupons(ids);
  const types = options.data?.product_types ?? {};
  const update = (index: number, patch: Partial<CouponOffer>) => onChange(offers.map((offer, i) => (i === index ? { ...offer, ...patch } : offer)));
  const move = (index: number, by: -1 | 1) => {
    const next = [...offers];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    onChange(next);
  };

  return (
    <fieldset className="ma-em-stack ma-em-plain" disabled={disabled}>
      <p className="ma-em-stat">
        {t(
          "اختر كوبونًا أو أكثر. يحصل كل عميل على أول كوبون تنطبق عليه شروطه ويقبله الدفع لطلبه، ويظهر الكود في الرسالة ويُضاف إلى رابط الزر.",
          "Choose one or more coupons. Each customer gets the first one whose conditions fit them and that checkout accepts for their order. The code shows in the e-mail and is added to the button link.",
        )}
      </p>
      <Labelled label={t("الكوبونات", "Coupons")}>
        <MultiSelect
          label={t("اختر من القائمة", "Choose from the list")}
          options={coupons.options}
          selected={ids}
          onSearch={coupons.search}
          searchPlaceholder={t("ابحث بالكود أو الاسم", "Search by code or name")}
          onChange={(values) =>
            onChange([...offers.filter((offer) => values.includes(offer.promotion_id)), ...values.filter((id) => !ids.includes(id)).map((promotion_id) => ({ promotion_id }))].slice(0, MAX_OFFERS))
          }
        />
      </Labelled>
      {coupons.error ? <Alert kind="danger" title={t("تعذّر تحميل الكوبونات", "Couldn't load the coupons")} /> : null}

      {offers.map((offer, index) => {
        const coupon = coupons.known.get(offer.promotion_id);
        const id = `offer-${index}`;
        const number = (value: string) => (value.trim() === "" ? null : Number(value));
        return (
          <section key={`${offer.promotion_id}:${index}`} className="ma-em-offer" aria-label={coupon?.code}>
            <div className="ma-em-offer__head">
              <span className="ma-em-row">
                <strong>{index + 1}. <bdi>{coupon?.code ?? "…"}</bdi></strong>
                {coupon ? <Badge def={{ label: { ar: `خصم ${coupon.discount}`, en: `${coupon.discount} off` }, tone: "success" }} /> : null}
                {coupon && !coupon.working ? <Badge def={{ label: { ar: "لا يعمل الآن", en: "Not working now" }, tone: "danger" }} /> : null}
              </span>
              {disabled ? null : (
                <span className="ma-em-row">
                  {offers.length > 1 ? (
                    <>
                      <Button sm kind="ghost" label={t("أعلى", "Up")} disabled={index === 0} onClick={() => move(index, -1)} />
                      <Button sm kind="ghost" label={t("أسفل", "Down")} disabled={index === offers.length - 1} onClick={() => move(index, 1)} />
                    </>
                  ) : null}
                  <Button sm kind="ghost" icon="x" aria-label={t("إزالة الكوبون", "Remove coupon")} onClick={() => onChange(offers.filter((_, i) => i !== index))} />
                </span>
              )}
            </div>
            {coupon ? <p className="ma-em-stat">{scopeOf(coupon, types, t)}</p> : null}
            <details className="ma-em-more" open={hasConditions(offer) || undefined}>
              <summary>{hasConditions(offer) ? t("لمن هذا الكوبون", "Who gets this coupon") : t("لكل العملاء · أضف شروطًا", "Everyone · add conditions")}</summary>
              <div className="ma-em-filters ma-em-filters--flush">
                {orders ? (
                  <>
                    <Labelled label={t("نوع المنتج في الطلب", "Kind of product in the order")}>
                      <MultiSelect
                        label={t("كل الأنواع", "All kinds")}
                        options={Object.entries(types).map(([value, label]) => ({ value, label }))}
                        selected={offer.product_types ?? []}
                        onChange={(product_types) => update(index, { product_types })}
                      />
                    </Labelled>
                    <Labelled label={t("منتجات محددة في الطلب", "Certain products in the order")}>
                      <ProductSelect label={t("كل المنتجات", "All products")} selected={offer.product_ids ?? []} onChange={(product_ids) => update(index, { product_ids })} />
                    </Labelled>
                    <Field
                      id={`${id}-tries`}
                      type="number"
                      min={1}
                      max={100}
                      label={t("حاول الدفع على الأقل (مرات)", "Tried to pay at least (times)")}
                      value={offer.orders_min ?? 1}
                      onChange={(value) => update(index, { orders_min: Math.max(1, number(value) ?? 1) })}
                    />
                    <Field id={`${id}-amount`} type="number" min={0} label={t("مبلغ الطلب من (دولار)", "Order total from (USD)")} value={offer.amount_min ?? ""} onChange={(value) => update(index, { amount_min: number(value) || null })} />
                  </>
                ) : null}
                <Field
                  id={`${id}-buyer`}
                  label={t("الشراء من قبل", "Bought before")}
                  value={offer.buyer ?? ANY}
                  onChange={(value) => update(index, { buyer: value as CouponOffer["buyer"] })}
                  options={[[ANY, t("الجميع", "Everyone")], ["never_paid", t("لم يشترِ من قبل", "Never paid")], ["has_paid", t("اشترى من قبل", "Paid before")]]}
                />
                <Labelled label={t("الدولة", "Country")}>
                  <MultiSelect
                    label={t("كل الدول", "All countries")}
                    options={(options.data?.countries ?? []).map((country) => ({ value: country.code, label: country.name }))}
                    selected={offer.countries ?? []}
                    onChange={(countries) => update(index, { countries })}
                  />
                </Labelled>
              </div>
            </details>
          </section>
        );
      })}

      {offers.length || required ? (
        <label className="ma-check">
          <input type="checkbox" checked={required} onChange={(event) => onRequired(event.target.checked)} />
          <span>{t("لا ترسل لمن لا ينطبق عليه أي كوبون", "Don't send to customers who get no coupon")}</span>
        </label>
      ) : null}
    </fieldset>
  );
}

/** One coupon for one customer: no conditions, and the e-mail isn't sent without it. */
export function CouponPick({ offers, onChange, disabled = false }: { offers: CouponOffer[]; onChange: (offers: CouponOffer[]) => void; disabled?: boolean }) {
  const t = useT();
  const options = useQuery(campaignQueries.options());
  const ids = offers.slice(0, 1).map((offer) => offer.promotion_id);
  const coupons = useCoupons(ids);
  const coupon = ids.length ? coupons.known.get(ids[0]) : undefined;
  return (
    <fieldset className="ma-em-plain" disabled={disabled}>
      <Labelled label={t("كوبون لهذا العميل (اختياري)", "A coupon for this customer (optional)")}>
        <div className="ma-em-filters ma-em-filters--flush">
          <MultiSelect
            label={t("بلا كوبون", "No coupon")}
            options={coupons.options}
            selected={ids}
            onSearch={coupons.search}
            searchPlaceholder={t("ابحث بالكود أو الاسم", "Search by code or name")}
            onChange={(values) => onChange(values.filter((id) => !ids.includes(id)).slice(0, 1).map((promotion_id) => ({ promotion_id })))}
          />
        </div>
        <span className="ma-help">
          {coupon ? scopeOf(coupon, options.data?.product_types ?? {}, t) : t("يظهر الكود في الرسالة ويُضاف إلى رابط الزر.", "The code shows in the e-mail and is added to the button link.")}
        </span>
      </Labelled>
    </fieldset>
  );
}
