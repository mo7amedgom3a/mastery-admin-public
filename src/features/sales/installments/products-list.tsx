import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { installmentsKeys, installmentsQueries, listInstallmentProducts, switchInstallmentProducts, type InstallmentMode, type InstallmentProduct, type InstallmentProductsParams } from "@/lib/api";
import { formatMinor } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { productTabHref } from "@/lib/refs";
import { AppLink } from "@/components/ui/app-link";
import { Alert, Badge, ErrorAlert } from "@/components/ui/kit";
import type { Column } from "@/components/ui/data-table";
import { PagedList, type ListFilter } from "@/components/ui/paged-list";
import { SelectField } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";

import { MODE } from "./labels";

const TYPES = {
  course: { ar: "دورة", en: "Course" },
  diploma: { ar: "دبلومة", en: "Diploma" },
  package: { ar: "حزمة", en: "Package" },
  bundle: { ar: "باقة منتجات", en: "Bundle" },
  curriculum: { ar: "منهج", en: "Curriculum" },
} as const;
const MODES = ["default", "on", "off"] as const satisfies readonly InstallmentMode[];

/** Every published product, whether customers can split its price, and the switch for each. */
export function InstallmentProductsList() {
  const t = useT();
  const queryClient = useQueryClient();
  const canEdit = useCan("installments.configure");
  const settings = useQuery(installmentsQueries.settings());
  const change = useMutation({
    mutationFn: ({ row, mode }: { row: InstallmentProduct; mode: InstallmentMode }) => switchInstallmentProducts({ product_ids: [row.product_id], mode }),
    onSuccess: (_, { row, mode }) => {
      toast.success(`${row.title}: ${t(MODE[mode].ar, MODE[mode].en)}`);
      void queryClient.invalidateQueries({ queryKey: installmentsKeys.products });
      void queryClient.invalidateQueries({ queryKey: installmentsKeys.plans(row.product_id) });
    },
  });
  const typeLabel = (type: string) => (type in TYPES ? t(TYPES[type as keyof typeof TYPES].ar, TYPES[type as keyof typeof TYPES].en) : type);

  const columns: Column<InstallmentProduct>[] = [
    {
      key: "title", header: t("المنتج", "Product"),
      cell: (row) => (
        <AppLink className="ma-link ma-link--plain" to={productTabHref(`b2c:${row.product_id}`, "installments")}>
          <span className="ma-cell-main"><bdi>{row.title}</bdi></span>
          <span className="ma-cell-sub">{typeLabel(row.product_type)}</span>
        </AppLink>
      ),
    },
    {
      key: "price", header: t("السعر", "Price"),
      cell: (row) => (
        <>
          <span className="ma-num">{formatMinor(Math.round(row.price_sar * 100), "SAR")}</span>
          <span className="ma-cell-sub ma-num">{formatMinor(Math.round(row.price_usd * 100), "USD")}</span>
        </>
      ),
    },
    {
      key: "offered", header: t("في المتجر", "In the store"),
      cell: (row) => <Badge def={row.offered && settings.data?.is_enabled !== false ? { label: { ar: "يظهر التقسيط", en: "Offered" }, tone: "success" } : { label: { ar: "لا يظهر", en: "Not offered" }, tone: "neutral" }} />,
    },
    { key: "plans", header: t("الخطط", "Plans"), cell: (row) => (row.own_plans ? t(`خاصة به (${row.own_plans})`, `Its own (${row.own_plans})`) : t("العامة", "Default")) },
    {
      key: "mode", header: t("التقسيط", "Installments"),
      cell: (row) =>
        canEdit ? (
          <SelectField<InstallmentMode>
            label={t(`التقسيط: ${row.title}`, `Installments: ${row.title}`)}
            value={row.mode}
            onChange={(mode) => mode !== row.mode && change.mutate({ row, mode })}
            options={MODES.map((value) => ({ value, label: t(MODE[value].ar, MODE[value].en) }))}
          />
        ) : t(MODE[row.mode].ar, MODE[row.mode].en),
    },
  ];
  const filters: ListFilter[] = [
    {
      key: "state", label: t("كل المنتجات", "All products"),
      options: [
        { value: "on", label: t("يظهر لها التقسيط", "Offered") },
        { value: "off", label: t("لا يظهر لها", "Not offered") },
        { value: "changed", label: t("غيّرها الفريق", "Set by your team") },
      ],
    },
    { key: "product_type", label: t("كل الأنواع", "All types"), options: Object.keys(TYPES).map((value) => ({ value, label: typeLabel(value) })) },
  ];

  return (
    <div className="grid gap-4">
      {settings.data && !settings.data.is_enabled ? (
        <Alert kind="warning" title={t("التقسيط موقوف لكل المنتجات", "Installments are off for every product")}>
          {t("شغّله من تبويب «الخطط والإعدادات».", "Switch it on in the Plans and settings tab.")}
        </Alert>
      ) : null}
      <ErrorAlert error={change.error} />
      <PagedList
        queryKeyBase={installmentsKeys.products}
        fetchPage={({ query, offset, limit, filters: selected }) =>
          listInstallmentProducts({
            query: query || undefined,
            state: (selected.state || undefined) as InstallmentProductsParams["state"],
            product_type: (selected.product_type || undefined) as InstallmentProductsParams["product_type"],
            limit,
            offset,
          })
        }
        columns={columns}
        filters={filters}
        searchPlaceholder={t("ابحث باسم المنتج…", "Search products…")}
        empty={t("لا منتجات مطابقة.", "No matching products.")}
      />
      <p className="ma-help">{t("الدبلومات المباشرة، والحزم التي تضم واحدًا منها، لا تُقسّط ولا تظهر هنا. الباقات السنوية تُضبط من صفحة كل باقة.", "Live diplomas, and packages that include one, are never split and aren't listed. Annual subscription plans are set on their own pages.")}</p>
    </div>
  );
}
