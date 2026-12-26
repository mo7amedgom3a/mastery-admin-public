import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";

import {
  listProducts,
  productKeys,
  productQueries,
  restoreProduct,
  runLegacySweep,
  setProductStatus,
  setProductsStatusBulk,
  type Product,
  type ProductAvailability,
  type ProductStatus,
  type ProductOrigin,
  type ProductSort,
  type ProductSource,
  type ProductListStatus,
} from "@/lib/api";
import { formatAmount, formatDateTime, formatNumber } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { badgeLabel, dateValue } from "@/lib/export/columns";
import { AppLink } from "@/components/ui/app-link";
import { toast } from "@/components/ui/toast";
import { Alert, Avatar, Badge, Button, ErrorAlert, PageHead } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { type Column } from "@/components/ui/data-table";
import { PagedList, type ListFilter } from "@/components/ui/paged-list";
import { BulkTypeModal, type BulkTypeProduct } from "../components/bulk-type-modal";
import { can, canOnProduct } from "@/lib/permissions";
import { initialsOf, productStatusBadge } from "@/lib/status";
import { CatalogInsightsPanel } from "@/features/learning/components/catalog-insights-panel";
import { productHref } from "@/lib/refs";
import { SourceBadge } from "@/components/ui/source-badge";
import { productTypeLabel } from "@/lib/product-types";

const MAX_TRAINER_AVATARS = 3;

/** Every trainer of a product; a consultation's expert and legacy rows only fill `instructor`. */
function trainersOf(row: Pick<Product, "instructor" | "instructor_avatar" | "instructors">) {
  if (row.instructors?.length) return row.instructors;
  return row.instructor ? [{ name: row.instructor, avatar_url: row.instructor_avatar ?? null }] : [];
}

/**
 * One catalog over every product type: B2C products (`b2c.products`, only `published` ones are sold) and the
 * legacy courses/packages no B2C product represents yet (`source` = `legacy`). A `?type=` tab narrows the list
 * (course, diploma, package, bundle, consultation, live_diploma); "all" lists everything.
 */
const ALL_PRODUCT_TYPES = "course,diploma,package,bundle,consultation,live_diploma";

export default function CatalogPage({ defaultType }: { defaultType?: string } = {}) {
  const t = useT();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const type = defaultType ?? searchParams.get("type") ?? "all";

  const selectType = (next: string) => {
    if (next === "all") navigate("/learning/catalog");
    else if (next === "course") navigate("/learning/courses");
    else if (next === "diploma") navigate("/learning/diplomas");
    else if (next === "live_diploma") navigate("/learning/live");
    else if (next === "package") navigate("/learning/bundles");
    else if (next === "bundle") navigate("/learning/packages");
    else {
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          params.set("type", next);
          return params;
        },
        { replace: true },
      );
    }
  };

  const facets = useQuery(productQueries.facets()).data;
  const counts = new Map((facets?.product_types ?? []).map((option) => [option.value, option.count]));

  const tabs: { value: string; ar: string; en: string; count?: number }[] = [
    { value: "all", ar: "الكل", en: "All" },
    { value: "course", ...productTypeLabel("course"), count: counts.get("course") },
    { value: "diploma", ...productTypeLabel("diploma"), count: counts.get("diploma") },
    { value: "live_diploma", ...productTypeLabel("live_diploma"), count: counts.get("live_diploma") },
    { value: "package", ...productTypeLabel("package"), count: counts.get("package") },
    { value: "bundle", ...productTypeLabel("bundle"), count: counts.get("bundle") },
  ];

  const pageTitle = (() => {
    switch (type) {
      case "course":
        return t("الدورات", "Courses");
      case "diploma":
        return t("الدبلومات", "Diplomas");
      case "live_diploma":
        return t("الدبلومات المباشرة", "Live diplomas");
      case "package":
        return t("الباقات", "Bundles");
      case "bundle":
        return t("الحزم", "Packages");
      default:
        return t("الكتالوج", "Catalog");
    }
  })();

  const createHref = (() => {
    switch (type) {
      case "package":
        return "/learning/bundles/new";
      case "bundle":
        return "/learning/packages/new";
      case "consultation":
        return "/learning/consultations/new";
      case "live_diploma":
        return "/learning/live-diplomas/new";
      default:
        return "/learning/courses/new";
    }
  })();

  const legacyQueryClient = useQueryClient();
  const sweep = useMutation({
    mutationFn: runLegacySweep,
    onSuccess: () => {
      toast.success(t("بدأ جلب التحديثات من LMS", "Pulling updates from the LMS"));
      // LMS → B2C only: new LMS items show as drafts once the background sweep finishes.
      window.setTimeout(() => void legacyQueryClient.invalidateQueries({ queryKey: productKeys.all }), 8000);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : t("تعذّر جلب التحديثات من LMS", "Couldn't pull LMS updates")),
  });

  const createLabel = (() => {
    switch (type) {
      case "package":
        return t("إنشاء باقة", "Create bundle");
      case "bundle":
        return t("إنشاء حزمة", "Create package");
      case "consultation":
        return t("إنشاء استشارة", "Create consultation");
      case "live_diploma":
        return t("إنشاء دبلوم مباشر", "Create live diploma");
      case "diploma":
        return t("إنشاء دبلوم", "Create diploma");
      default:
        return t("إنشاء دورة", "Create course");
    }
  })();

  return (
    <>
      <PageHead
        title={pageTitle}
        sub={t("كل منتجات المتجر وحالة نشرها.", "Every storefront product and its publishing state.")}
        actions={
          <>
            {can("catalog.update") ? (
              <Button
                label={t("جلب التحديثات من LMS", "Pull updates from LMS")}
                disabled={sweep.isPending}
                onClick={() => sweep.mutate()}
                data-testid="legacy-sweep"
              />
            ) : null}
            {can(type === "live_diploma" ? "liveDiplomas.create" : "catalog.write") ? <Button kind="primary" icon="plus" label={createLabel} href={createHref} /> : null}
          </>
        }
      />

      <nav className="ma-pagetabs" role="tablist" aria-label={t("أنواع المنتجات", "Product types")} style={{ marginBlock: "var(--space-3)" }}>
        {tabs.map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={type === tab.value}
            className={`ma-pagetab ${type === tab.value ? "is-active" : ""}`}
            onClick={() => selectType(tab.value)}
          >
            {t(tab.ar, tab.en)}
            {tab.count != null ? <span className="cd-tab__n">{formatNumber(tab.count)}</span> : null}
          </button>
        ))}
      </nav>

      <CatalogList types={type === "all" ? "" : type} />
    </>
  );
}

const STATUSES: { value: ProductListStatus; ar: string; en: string }[] = [
  { value: "published", ar: "منشور", en: "Published" },
  { value: "unpublished", ar: "غير منشور", en: "Unpublished" },
  { value: "draft", ar: "مسودة", en: "Draft" },
  { value: "archived", ar: "مؤرشف", en: "Archived" },
  // Soft-deleted products are hidden from every other view of the list.
  { value: "deleted", ar: "محذوف", en: "Deleted" },
];

/** Why a course/diploma/package can't really be sold (`availability_issue` from the backend). */
const AVAILABILITY_REASONS: Record<string, { ar: string; en: string }> = {
  lms_unlinked: { ar: "غير مرتبط بـ LMS", en: "Not linked to the LMS" },
  lms_missing: { ar: "غير موجود في LMS", en: "Missing from the LMS" },
  lms_inactive: { ar: "معطّل في LMS", en: "Inactive in the LMS" },
  no_price: { ar: "بلا سعر", en: "No price" },
  zero_price: { ar: "سعر صفري غير صالح", en: "Zero price that isn't a free USD price" },
};

/** Why the admin list thinks a course/diploma has the wrong type (`type_review`, `?type_review=true`). */
const TYPE_REVIEW_REASONS: Record<string, { ar: string; en: string }> = {
  live_cohort: { ar: "دفعة مباشرة مستوردة كدبلوم مسجل", en: "Live cohort imported as a recorded diploma" },
  slug_mismatch: { ar: "الرابط لا يطابق النوع", en: "Slug doesn't match the type" },
  course_candidate: { ar: "ربما دورة وليست دبلوماً", en: "Maybe a course, not a diploma" },
};

const refOf = (product: Product) => product.ref ?? `b2c:${product.product_id}`;
/** Bulk status changes accept at most this many refs per call. */
const BULK_CHUNK = 200;

type BulkPlan = { status: ProductStatus; products: Product[]; title: string };

function CatalogList({ types }: { types: string }) {
  const t = useT();
  const lang = useLang();
  const queryClient = useQueryClient();
  const reasonLabel = (issue: string) => {
    const reason = AVAILABILITY_REASONS[issue];
    return reason ? t(reason.ar, reason.en) : issue;
  };

  const toggle = useMutation({
    mutationFn: (product: Product) =>
      setProductStatus(
        refOf(product),
        product.status === "published" ? (product.source === "legacy" ? "draft" : "unpublished") : "published",
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: productKeys.all }),
  });
  // Publishing a product flagged unavailable waits for a confirmation.
  const [confirmPublish, setConfirmPublish] = useState<Product | null>(null);
  const togglePublish = (product: Product) => {
    if (product.status !== "published" && product.availability_issue) setConfirmPublish(product);
    else toggle.mutate(product);
  };

  // Row selection (B2C products only) and bulk status changes.
  const [selected, setSelected] = useState<Map<string, Product>>(new Map());
  const toggleSelected = (product: Product) =>
    setSelected((previous) => {
      const next = new Map(previous);
      if (next.has(refOf(product))) next.delete(refOf(product));
      else next.set(refOf(product), product);
      return next;
    });
  const [bulkPlan, setBulkPlan] = useState<BulkPlan | null>(null);
  const [typePlan, setTypePlan] = useState<BulkTypeProduct[] | null>(null);
  const canChangeType = can("catalog.update");
  // Selecting several products changes any type, so it needs the whole catalog (publish, or change type).
  const canPublishAll = can("catalog.publish");
  const canBulk = canPublishAll || canChangeType;
  const bulk = useMutation({
    mutationFn: async (plan: BulkPlan) => {
      const refs = plan.products.map(refOf);
      let changed = 0;
      const failures: string[] = [];
      for (let start = 0; start < refs.length; start += BULK_CHUNK) {
        const result = await setProductsStatusBulk(refs.slice(start, start + BULK_CHUNK), plan.status);
        changed += result.changed;
        failures.push(...result.results.filter((row) => !row.ok).map((row) => `${row.ref}: ${row.error ?? ""}`));
      }
      return { changed, failures };
    },
    onSuccess: ({ changed, failures }) => {
      setBulkPlan(null);
      setSelected(new Map());
      queryClient.invalidateQueries({ queryKey: productKeys.all });
      if (failures.length) {
        toast.error(t(`تغيّر ${changed}، وتعذّر ${failures.length}`, `${changed} changed, ${failures.length} failed`));
        console.warn("bulk status failures", failures);
      } else {
        toast.success(t(`تم تغيير حالة ${changed} منتج`, `Changed the status of ${changed} products`));
      }
    },
  });

  // Every published product the availability rule flags, across all pages.
  const findUnavailable = useMutation({
    mutationFn: async () => {
      const products: Product[] = [];
      for (let offset = 0; ; offset += BULK_CHUNK) {
        const page = await listProducts({
          product_type: types || "course,diploma,package",
          status: "published",
          source: "b2c",
          availability: "unavailable",
          limit: BULK_CHUNK,
          offset,
        });
        products.push(...page.items);
        if (page.items.length < BULK_CHUNK || products.length >= page.total) break;
      }
      return products;
    },
    onSuccess: (products) => {
      if (!products.length) {
        toast.success(t("لا منتجات منشورة غير متاحة", "No published product is unavailable"));
        return;
      }
      setBulkPlan({
        status: "unpublished",
        products,
        title: t("إلغاء نشر كل المنتجات غير المتاحة", "Unpublish every unavailable product"),
      });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : t("تعذّر التحميل", "Couldn't load")),
  });

  const restore = useMutation({
    mutationFn: (product: Product) => restoreProduct(product.ref ?? `b2c:${product.product_id}`),
    onSuccess: (view) => {
      toast.success(t("تمت استعادة المنتج", "Product restored"));
      queryClient.invalidateQueries({ queryKey: productKeys.all });
      return view;
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : t("تعذّرت الاستعادة", "Couldn't restore")),
  });

  const columns: Column<Product>[] = [
    {
      key: "select",
      header: "",
      width: "2.5rem",
      cell: (row) =>
        canBulk && row.source === "b2c" && row.status !== "deleted" ? (
          <input
            type="checkbox"
            aria-label={t(`تحديد ${row.title ?? row.slug}`, `Select ${row.title ?? row.slug}`)}
            checked={selected.has(refOf(row))}
            onChange={() => toggleSelected(row)}
            data-testid="catalog-select"
          />
        ) : null,
    },
    {
      key: "title",
      header: t("العنوان", "Title"),
      exportValue: (row) => row.title ?? row.slug,
      width: "16rem",
      sortKey: "title",
      cell: (row) => (
        <AppLink to={productHref(row.ref ?? `b2c:${row.product_id}`)} className="ma-cell-flex ma-link ma-link--plain">
          <Avatar
            initials={initialsOf(row.title ?? row.slug)}
            src={row.image ?? row.square_image ?? (row as unknown as { squareImage?: string | null }).squareImage}
            color="var(--teal)"
            alt={row.title ?? row.slug}
            square
          />
          <span>
            <span className="ma-cell-main">{row.title ?? row.slug}</span>
            <span className="ma-cell-sub">
              {[
                (() => {
                  const label = productTypeLabel(row.product_type);
                  return t(label.ar, label.en);
                })(),
                row.category,
                row.origin === "migrated" ? t("منقول من المنصة القديمة", "Migrated") : null,
                row.type_review
                  ? `⚠ ${(() => {
                      const reason = TYPE_REVIEW_REASONS[row.type_review];
                      return reason ? t(reason.ar, reason.en) : row.type_review;
                    })()}`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ") || "—"}
            </span>
          </span>
        </AppLink>
      ),
    },
    {
      key: "instructor",
      header: t("المدرب", "Instructor"),
      exportValue: (row) => trainersOf(row).map((trainer) => trainer.name).join(t("، ", ", ")),
      cell: (row) => {
        const trainers = trainersOf(row);
        if (!trainers.length) return "—";
        const hidden = trainers.length - MAX_TRAINER_AVATARS;
        return (
          <span className="ma-cell-flex">
            <span className="ma-avatar-stack">
              {trainers.slice(0, MAX_TRAINER_AVATARS).map((trainer, index) => (
                <Avatar
                  key={index}
                  initials={initialsOf(trainer.name)}
                  src={trainer.avatar_url}
                  color="var(--sky)"
                  alt={trainer.name}
                />
              ))}
              {hidden > 0 && <Avatar initials={`+${hidden}`} />}
            </span>
            <span className="ma-cell-main">
              {trainers.map((trainer) => trainer.name.trim()).join(t("، ", ", "))}
            </span>
          </span>
        );
      },
    },
    {
      key: "price",
      header: t("السعر", "Price"),
      exportKind: "money",
      exportCurrency: (row) => row.price_currency ?? "USD",
      exportValue: (row) => row.price ?? null,
      align: "end",
      sortKey: "price",
      cell: (row) => (row.price != null ? formatAmount(row.price, row.price_currency ?? "USD") : "—"),
    },
    {
      key: "orders",
      header: t("طلبات مدفوعة", "Paid orders"),
      exportKind: "number",
      exportValue: (row) => row.paid_orders,
      align: "end",
      sortKey: "paid_orders",
      cell: (row) => <span className="ma-num">{formatNumber(row.paid_orders)}</span>,
    },
    {
      key: "rating",
      header: t("التقييم", "Rating"),
      exportKind: "number",
      exportValue: (row) => row.rating ?? null,
      align: "end",
      sortKey: "rating",
      cell: (row) =>
        row.rating != null ? (
          <span className="ma-num" title={t(`${row.review_count} تقييم`, `${row.review_count} reviews`)}>
            ★ {row.rating.toFixed(1)} <span className="ma-cell-sub">({formatNumber(row.review_count ?? 0)})</span>
          </span>
        ) : (
          "—"
        ),
    },
    {
      key: "tags",
      header: t("الوسوم", "Tags"),
      exportValue: (row) => (row.tags ?? []).join(", "),
      cell: (row) => {
        const tags = row.tags ?? [];
        if (!tags.length) return "—";
        return (
          <span className="ma-cell-tags" title={tags.join(", ")}>
            {tags.slice(0, 1).map((tag) => (
              <span key={tag} className="ma-tag">
                {tag}
              </span>
            ))}
            {tags.length > 1 ? <bdi className="ma-cell-sub">+{tags.length - 1}</bdi> : null}
          </span>
        );
      },
    },
    {
      key: "status",
      header: t("الحالة", "Status"),
      exportValue: (row) =>
        [
          badgeLabel(productStatusBadge(row.status), lang),
          row.source,
          row.availability_issue ? reasonLabel(row.availability_issue) : null,
        ]
          .filter(Boolean)
          .join(" · "),
      cell: (row) => (
        <span className="ma-cell-flex">
          <Badge def={productStatusBadge(row.status)} />
          <SourceBadge source={row.source} />
          {row.availability_issue ? (
            <span title={reasonLabel(row.availability_issue)} data-testid="catalog-unavailable">
              <Badge def={{ label: { ar: "غير متاح", en: "Unavailable" }, tone: "danger" }} />
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: "updated",
      header: t("آخر تحديث", "Updated"),
      exportKind: "datetime",
      exportValue: (row) => dateValue(row.updated_at),
      sortKey: "updated",
      cell: (row) => formatDateTime(row.updated_at),
    },
    {
      key: "actions",
      header: "",
      align: "end",
      cell: (row) =>
        !canOnProduct(row.product_type, row.status === "deleted" ? "delete" : "publish") ? null : row.status === "deleted" ? (
          <Button
            sm
            kind="soft"
            icon="refresh"
            disabled={restore.isPending}
            label={t("استعادة", "Restore")}
            onClick={() => restore.mutate(row)}
          />
        ) : (
          <Button
            sm
            disabled={toggle.isPending}
            label={row.status === "published" ? t("إلغاء النشر", "Unpublish") : t("نشر", "Publish")}
            onClick={() => togglePublish(row)}
          />
        ),
    },
  ];

  const facets = useQuery(productQueries.facets(types || undefined)).data;

  /** Single-choice filters. */
  const filters: ListFilter[] = [
    {
      key: "status",
      label: t("كل الحالات", "All states"),
      options: STATUSES.map((item) => ({ value: item.value, label: t(item.ar, item.en) })),
    },
    {
      key: "source",
      label: t("كل الأنظمة", "All systems"),
      options: [
        { value: "b2c", label: t("المتجر (B2C)", "B2C products") },
        { value: "legacy", label: t("النظام القديم (غير منقول)", "Legacy (not migrated)") },
      ],
    },
    {
      key: "origin",
      label: t("كل المصادر", "All origins"),
      options: [
        { value: "migrated", label: t("منقول من المنصة القديمة", "Migrated from legacy") },
        { value: "native", label: t("المتجر الجديد", "Native") },
      ],
    },
    {
      key: "availability",
      label: t("الإتاحة: الكل", "Availability: all"),
      options: [
        { value: "unavailable", label: t("غير متاح للبيع", "Unavailable") },
        { value: "available", label: t("متاح", "Available") },
      ],
    },
    {
      key: "type_review",
      label: t("مراجعة النوع: الكل", "Type review: all"),
      options: [
        { value: "true", label: t("نوعه يحتاج مراجعة", "Type needs review") },
        { value: "false", label: t("نوعه سليم", "Type looks right") },
      ],
    },
    {
      key: "purchased",
      label: t("المبيعات: الكل", "Sales: all"),
      options: [
        { value: "true", label: t("بيع مرة على الأقل", "Purchased") },
        { value: "false", label: t("لم يُشترَ", "Never purchased") },
      ],
    },
  ];

  /**
   * Multi-select facet filters, the way the storefront search page holds its facets: the current
   * product types / categories / tags with counts, several selectable at once. The type facet only
   * shows on the "All" tab — a type tab already fixes the type.
   */
  const multiFilters: ListFilter[] = [
    ...(types
      ? []
      : [
          {
            key: "product_type",
            label: t("كل الأنواع", "All types"),
            options: (facets?.product_types ?? []).map((item) => {
              const label = productTypeLabel(item.value);
              return { value: item.value, label: `${t(label.ar, label.en)} (${item.count})` };
            }),
          },
        ]),
    {
      key: "category",
      label: t("كل التصنيفات", "All categories"),
      options: (facets?.categories ?? []).map((item) => ({ value: item.value, label: `${item.label} (${item.count})` })),
    },
    {
      key: "tag",
      label: t("كل الوسوم", "All tags"),
      options: (facets?.tags ?? []).map((item) => ({ value: item.value, label: `${item.label} (${item.count})` })),
    },
  ];

  const sortOptions: { value: ProductSort; label: string }[] = [
    { value: "updated", label: t("آخر تحديث", "Last updated") },
    { value: "created", label: t("تاريخ الإنشاء", "Created") },
    { value: "price", label: t("السعر", "Price") },
    { value: "title", label: t("العنوان", "Title") },
    { value: "paid_orders", label: t("الطلبات المدفوعة", "Paid orders") },
    { value: "rating", label: t("التقييم", "Rating") },
  ];

  return (
    <>
      <CatalogInsightsPanel productType={types || ALL_PRODUCT_TYPES} />
      <ErrorAlert error={toggle.error} title={t("تعذّر تغيير حالة النشر", "Couldn't change the publishing state")} />
      <ErrorAlert error={bulk.error} title={t("تعذّر تغيير حالة النشر", "Couldn't change the publishing state")} />
      {selected.size ? (
        <div className="ma-cell-flex" style={{ marginBlock: "var(--space-2)", flexWrap: "wrap" }} data-testid="catalog-bulk-bar">
          <strong>{t(`${formatNumber(selected.size)} محدد`, `${formatNumber(selected.size)} selected`)}</strong>
          {canPublishAll ? (
            <>
              <Button
                sm
                kind="danger"
                label={t("إلغاء نشر المحدد", "Unpublish selected")}
                onClick={() =>
                  setBulkPlan({
                    status: "unpublished",
                    products: [...selected.values()],
                    title: t("إلغاء نشر المنتجات المحددة", "Unpublish the selected products"),
                  })
                }
              />
              <Button
                sm
                label={t("نشر المحدد", "Publish selected")}
                onClick={() =>
                  setBulkPlan({
                    status: "published",
                    products: [...selected.values()],
                    title: t("نشر المنتجات المحددة", "Publish the selected products"),
                  })
                }
              />
            </>
          ) : null}
          {canChangeType ? (
            <Button
              sm
              kind="soft"
              label={t("تغيير النوع…", "Change type…")}
              onClick={() =>
                setTypePlan(
                  [...selected.values()].map((item) => ({
                    ref: refOf(item),
                    title: item.title ?? item.slug ?? refOf(item),
                    product_type: item.product_type,
                  })),
                )
              }
              data-testid="catalog-bulk-type"
            />
          ) : null}
          <Button sm kind="ghost" icon="x" label={t("إلغاء التحديد", "Clear")} onClick={() => setSelected(new Map())} />
        </div>
      ) : null}
      <PagedList
        key={types || "all"}
        queryKeyBase={productKeys.list({ product_type: types })}
        fetchPage={({ query, offset, limit, filters: chosen, multi, sort }) =>
          listProducts({
            product_type: multi?.product_type?.length ? multi.product_type.join(",") : types || undefined,
            status: (chosen.status || undefined) as ProductListStatus | undefined,
            category: multi?.category?.length ? multi.category.join(",") : undefined,
            tag: multi?.tag?.length ? multi.tag.join(",") : undefined,
            source: (chosen.source || undefined) as ProductSource | undefined,
            origin: (chosen.origin || undefined) as ProductOrigin | undefined,
            purchased: chosen.purchased ? chosen.purchased === "true" : undefined,
            type_review: chosen.type_review ? chosen.type_review === "true" : undefined,
            availability: (chosen.availability || undefined) as ProductAvailability | undefined,
            sort: sort?.key as ProductSort | undefined,
            order: sort?.dir,
            query,
            limit,
            offset,
          })
        }
        sort={{ options: sortOptions, initial: { key: "updated", dir: "desc" } }}
        columns={columns}
        searchPlaceholder={t("ابحث بالعنوان أو الرابط…", "Search title or slug…")}
        toolbar={canPublishAll ? (
          <Button
            sm
            kind="soft"
            label={t("إلغاء نشر غير المتاح", "Unpublish unavailable")}
            disabled={findUnavailable.isPending || bulk.isPending}
            onClick={() => findUnavailable.mutate()}
            data-testid="catalog-unpublish-unavailable"
          />
        ) : null}
        filters={filters}
        multiFilters={multiFilters}
        empty={t("لا عناصر.", "No items.")}
        exportConfig={{
          filename: "catalog",
          title: t("الكتالوج", "Catalog"),
          pdf: true,
          fetchSize: 200,
          extraColumns: [
            { key: "type", header: t("النوع", "Type"), value: (row) => { const label = productTypeLabel(row.product_type); return t(label.ar, label.en); } },
            { key: "category", header: t("التصنيف", "Category"), value: (row) => row.category ?? "" },
          ],
        }}
      />
      <Modal
        open={bulkPlan !== null}
        onOpenChange={(open) => !open && !bulk.isPending && setBulkPlan(null)}
        title={bulkPlan?.title}
        footer={
          <>
            <Button kind="ghost" label={t("إلغاء", "Cancel")} disabled={bulk.isPending} onClick={() => setBulkPlan(null)} />
            <Button
              kind={bulkPlan?.status === "published" ? "primary" : "danger"}
              label={t(`تأكيد (${bulkPlan?.products.length ?? 0})`, `Confirm (${bulkPlan?.products.length ?? 0})`)}
              disabled={bulk.isPending}
              onClick={() => bulkPlan && bulk.mutate(bulkPlan)}
              data-testid="catalog-bulk-confirm"
            />
          </>
        }
      >
        {bulkPlan?.status === "published" && bulkPlan.products.some((item) => item.availability_issue) ? (
          <Alert kind="warning" title={t("بعضها غير متاح للبيع", "Some of these can't really be sold")}>
            {t(
              "المنتجات المعلّمة «غير متاح» ستظهر في المتجر لكن التسجيل فيها سيفشل.",
              "Products flagged unavailable will show on the storefront, but enrolling in them fails.",
            )}
          </Alert>
        ) : null}
        <p>
          {bulkPlan?.status === "published"
            ? t("ستظهر هذه المنتجات في المتجر والبحث.", "These products will show on the storefront and in search.")
            : t(
                "ستختفي هذه المنتجات من المتجر والبحث والتوصيات. المشتركون الحاليون يحتفظون بوصولهم.",
                "These products leave the storefront, search and recommendations. Existing learners keep their access.",
              )}
        </p>
        <ul style={{ maxHeight: "16rem", overflow: "auto", paddingInlineStart: "1.25rem" }}>
          {bulkPlan?.products.map((item) => (
            <li key={refOf(item)}>
              {item.title ?? item.slug}
              {item.availability_issue ? <span className="ma-cell-sub"> · {reasonLabel(item.availability_issue)}</span> : null}
            </li>
          ))}
        </ul>
      </Modal>
      {typePlan ? (
        <BulkTypeModal
          products={typePlan}
          onClose={() => setTypePlan(null)}
          onDone={() => {
            setTypePlan(null);
            setSelected(new Map());
          }}
        />
      ) : null}
      <Modal
        open={confirmPublish !== null}
        onOpenChange={(open) => !open && setConfirmPublish(null)}
        title={t("نشر منتج غير متاح؟", "Publish an unavailable product?")}
        footer={
          <>
            <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={() => setConfirmPublish(null)} />
            <Button
              kind="primary"
              label={t("نشر على أي حال", "Publish anyway")}
              onClick={() => {
                if (confirmPublish) toggle.mutate(confirmPublish);
                setConfirmPublish(null);
              }}
            />
          </>
        }
      >
        <p>
          {confirmPublish?.title ?? confirmPublish?.slug}:{" "}
          <strong>{confirmPublish?.availability_issue ? reasonLabel(confirmPublish.availability_issue) : ""}</strong>
        </p>
        <p>
          {t(
            "سيظهر في المتجر لكن التسجيل أو الشراء قد يفشل حتى يُصلَح في LMS أو يُضاف سعر.",
            "It will show on the storefront, but enrolling or buying may fail until it is fixed in the LMS or priced.",
          )}
        </p>
      </Modal>
    </>
  );
}
