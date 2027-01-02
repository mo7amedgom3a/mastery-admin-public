import { useQueries, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";

import { Icon } from "@/components/ui/icon";
import { liveDiplomaQueries } from "@/lib/api/learning/live-diplomas";
import { getProduct, listProducts } from "@/lib/api/learning/catalog";
import { useT } from "@/lib/i18n";

type Item = {
  id: string;
  title: string;
  type: string;
  status: string;
  price: number | null;
  currency: string | null;
  image: string | null;
  instructor: string | null;
};

const TYPES: { key: string; ar: string; en: string }[] = [
  { key: "", ar: "الكل", en: "All" },
  { key: "live_diploma", ar: "بث مباشر", en: "Live" },
  { key: "diploma", ar: "دبلومات", en: "Diplomas" },
  { key: "course", ar: "دورات", en: "Courses" },
  { key: "package,bundle", ar: "باقات", en: "Packages" },
  { key: "consultation", ar: "استشارات", en: "Consultations" },
];

const TYPE_LABEL: Record<string, [string, string]> = {
  live_diploma: ["بث مباشر", "Live"],
  diploma: ["دبلوم", "Diploma"],
  course: ["دورة", "Course"],
  package: ["باقة", "Package"],
  bundle: ["باقة", "Bundle"],
  consultation: ["استشارة", "Consultation"],
};

function useDebounced<T>(value: T, ms = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

function toItem(p: {
  product_id: string | null;
  title: string | null;
  slug: string;
  product_type: string;
  status: string;
  price: number | null;
  price_currency: string | null;
  square_image?: string | null;
  image?: string | null;
  instructor: string | null;
}): Item | null {
  if (!p.product_id) return null;
  return {
    id: String(p.product_id),
    title: p.title ?? p.slug,
    type: p.product_type,
    status: p.status,
    price: p.price,
    currency: p.price_currency,
    image: p.square_image || p.image || null,
    instructor: p.instructor,
  };
}

/** Live diploma (product id) -> the cohorts a coupon works on; one that isn't here is covered with all its cohorts. */
export type LiveCohorts = Record<string, string[]>;

/**
 * Products a coupon applies to, as cards. A chosen live diploma can be narrowed to some of its cohorts. Search and type filters run on the server and list only
 * published products, so a live diploma is found by name however large the catalogue is. Products
 * already on the coupon that are no longer on sale stay visible, flagged, so they can be removed.
 */
export function CouponProductPicker({
  selected,
  onChange,
  liveCohorts,
  onLiveCohortsChange,
}: {
  selected: string[];
  onChange: (ids: string[]) => void;
  liveCohorts: LiveCohorts;
  onLiveCohortsChange: (next: LiveCohorts) => void;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const term = useDebounced(query.trim());

  const results = useQuery({
    queryKey: ["marketing", "coupons", "product-picker", term, type],
    queryFn: () =>
      listProducts({ source: "b2c", status: "published", limit: 60, sort: "updated", query: term || undefined, product_type: type || undefined }),
    staleTime: 60_000,
    placeholderData: (previous) => previous,
  });

  // Selected products may be archived or outside the current search: read each one once.
  const details = useQueries({
    queries: selected.map((id) => ({
      queryKey: ["marketing", "coupons", "product-picker", "one", id],
      queryFn: () => getProduct(`b2c:${id}`),
      staleTime: 5 * 60_000,
    })),
  });

  const found = useMemo(() => (results.data?.items ?? []).map(toItem).filter((item): item is Item => item !== null), [results.data]);
  const known = useMemo(() => {
    const map = new Map<string, Item>();
    for (const detail of details) {
      const item = detail.data ? toItem(detail.data.product) : null;
      if (item) map.set(item.id, item);
    }
    for (const item of found) map.set(item.id, item);
    return map;
  }, [details, found]);

  // Cohorts to choose from, and which products are the recording of a cohort.
  const live = useQuery({ ...liveDiplomaQueries.list(), staleTime: 60_000 });
  const diplomas = useMemo(() => new Map((live.data ?? []).map((item) => [String(item.product_id), item])), [live.data]);
  const recordings = useMemo(
    () => new Map((live.data ?? []).flatMap((item) => (item.cohorts ?? []).flatMap((cohort) => (cohort.recording ? [[String(cohort.recording.product_id), cohort.cohort_number] as const] : [])))),
    [live.data],
  );
  const narrowable = [...new Set([...selected, ...Object.keys(liveCohorts)])].flatMap((id) => diplomas.get(id) ?? []);
  const setCohorts = (productId: string, ids: string[]) => {
    const { [productId]: _before, ...rest } = liveCohorts;
    onLiveCohortsChange(ids.length > 0 ? { ...rest, [productId]: ids } : rest);
  };

  const selectedSet = new Set(selected);
  const toggle = (id: string) => onChange(selectedSet.has(id) ? selected.filter((value) => value !== id) : [...selected, id]);
  const inactive = selected.filter((id) => known.get(id) && known.get(id)?.status !== "published");
  const typeLabel = (key: string) => {
    const label = TYPE_LABEL[key];
    return label ? t(label[0], label[1]) : key;
  };
  const price = (item: Item) =>
    item.price != null ? `${item.price.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${item.currency ?? ""}`.trim() : t("بلا سعر", "No price");

  const card = (item: Item, mode: "selected" | "result") => {
    const on = selectedSet.has(item.id);
    const offSale = item.status !== "published";
    return (
      <button
        key={`${mode}-${item.id}`}
        type="button"
        className="ma-pp-card"
        data-on={on ? "" : undefined}
        data-off={offSale ? "" : undefined}
        aria-pressed={on}
        onClick={() => toggle(item.id)}
      >
        <span className="ma-pp-card__media">
          {item.image ? <img src={item.image} alt="" loading="lazy" /> : <Icon name="layers" />}
        </span>
        <span className="ma-pp-card__body">
          <span className="ma-pp-card__title">{item.title}</span>
          <span className="ma-pp-card__meta">
            <span className="ma-pp-card__type" data-type={item.type}>{typeLabel(item.type)}</span>
            {recordings.has(item.id) ? <span className="ma-pp-card__type">{t(`تسجيل الدفعة ${recordings.get(item.id)}`, `Cohort ${recordings.get(item.id)} recording`)}</span> : null}
            <bdi>{price(item)}</bdi>
            {offSale ? <span className="ma-pp-card__warn">{t("غير منشور — لا يُطبَّق", "Not on sale — never applies")}</span> : null}
          </span>
          {item.instructor ? <span className="ma-pp-card__sub">{item.instructor}</span> : null}
        </span>
        <span className="ma-pp-card__tick" aria-hidden="true">
          {on ? <Icon name={mode === "selected" ? "x" : "check"} /> : null}
        </span>
      </button>
    );
  };

  const selectedItems = selected.map((id) => known.get(id)).filter((item): item is Item => Boolean(item));
  const loadingSelected = selected.length - selectedItems.length;

  return (
    <div className="ma-pp">
      <div className="ma-pp__head">
        <strong>{t("المنتجات المشمولة", "Products")}</strong>
        <span className="ma-pp__count">
          {selected.length === 0 ? t("لم يُحدَّد منتج", "None selected") : t(`المحدّد: ${selected.length}`, `Selected: ${selected.length}`)}
        </span>
        {selected.length > 0 ? (
          <button type="button" className="ma-link" onClick={() => onChange([])}>
            {t("مسح الكل", "Clear all")}
          </button>
        ) : null}
      </div>

      {selected.length > 0 ? (
        <div className="ma-pp__selected">
          {inactive.length > 0 ? (
            <p className="ma-pp__alert" role="status">
              {t(
                `${inactive.length} من المنتجات المحدّدة غير منشورة، والكوبون لا يُطبَّق عليها. احذفها واختر المنتج المعروض للبيع.`,
                `${inactive.length} selected product(s) are not on sale, so the coupon never applies to them. Remove them and pick the product on sale.`,
              )}
              <button type="button" className="ma-link" onClick={() => onChange(selected.filter((id) => !inactive.includes(id)))}>
                {t("إزالة غير المنشورة", "Remove those")}
              </button>
            </p>
          ) : null}
          <div className="ma-pp__grid">
            {selectedItems.map((item) => card(item, "selected"))}
            {loadingSelected > 0 ? <span className="ma-pp__empty">{t("جارٍ التحميل…", "Loading…")}</span> : null}
          </div>
        </div>
      ) : null}

      {narrowable.map((diploma) => {
        const productId = String(diploma.product_id);
        const chosen = liveCohorts[productId] ?? [];
        // A finished cohort sells no seats; one already on the coupon stays, so it can be removed.
        const cohorts = (diploma.cohorts ?? [])
          .filter((cohort) => cohort.status !== "ended" || chosen.includes(cohort.cohort_id))
          .toSorted((a, b) => b.cohort_number - a.cohort_number);
        return (
          <div key={productId} className="ma-pp__tools">
            <strong>{t(`الدفعات التي يسري عليها: ${diploma.title}`, `Cohorts covered: ${diploma.title}`)}</strong>
            <div className="ma-pp__types" role="group" aria-label={t(`دفعات ${diploma.title}`, `Cohorts of ${diploma.title}`)}>
              <button type="button" className="ma-chip" aria-pressed={chosen.length === 0} onClick={() => setCohorts(productId, [])}>
                {t("كل الدفعات", "All cohorts")}
              </button>
              {cohorts.map((cohort) => (
                <button
                  key={cohort.cohort_id}
                  type="button"
                  className="ma-chip"
                  aria-pressed={chosen.includes(cohort.cohort_id)}
                  onClick={() => setCohorts(productId, chosen.includes(cohort.cohort_id) ? chosen.filter((id) => id !== cohort.cohort_id) : [...chosen, cohort.cohort_id])}
                >
                  {t(`الدفعة ${cohort.cohort_number}`, `Cohort ${cohort.cohort_number}`)}
                  {cohort.status === "ended" ? ` (${t("انتهت", "ended")})` : cohort.status === "open" ? ` (${t("مفتوحة", "open")})` : ""}
                </button>
              ))}
            </div>
          </div>
        );
      })}
      {live.isError && selected.length > 0 ? <p className="ma-pp__hint">{t("تعذّر تحميل دفعات الدبلومات المباشرة.", "Couldn't load live cohorts.")}</p> : null}

      <div className="ma-pp__tools">
        <input
          className="ma-input"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("ابحث باسم المنتج أو الرابط…", "Search by title or slug…")}
          aria-label={t("ابحث عن منتج", "Search products")}
        />
        <div className="ma-pp__types" role="group" aria-label={t("النوع", "Type")}>
          {TYPES.map((option) => (
            <button key={option.key || "all"} type="button" className="ma-chip" aria-pressed={type === option.key} onClick={() => setType(option.key)}>
              {t(option.ar, option.en)}
            </button>
          ))}
        </div>
      </div>
      <p className="ma-pp__hint">{t("تظهر المنتجات المنشورة فقط. تسجيل دفعة سابقة منتج مستقل: لا يسري عليه إلا كوبون اخترته له بالاسم هنا.", "Only published products are listed. A past cohort's recording is a product of its own: only a coupon that names it here applies.")}</p>

      <div className="ma-pp__grid ma-pp__grid--results" aria-busy={results.isFetching}>
        {results.isError ? (
          <span className="ma-pp__empty">{t("تعذّر تحميل المنتجات.", "Couldn't load products.")}</span>
        ) : found.length === 0 ? (
          <span className="ma-pp__empty">{results.isLoading ? t("جارٍ التحميل…", "Loading…") : t("لا نتائج مطابقة.", "No matches.")}</span>
        ) : (
          found.map((item) => card(item, "result"))
        )}
      </div>
    </div>
  );
}
