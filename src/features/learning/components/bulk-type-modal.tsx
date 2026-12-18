import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/kit";
import { toast } from "@/components/ui/toast";
import { SegmentedChoice } from "@/features/learning/product-form";
import { useT } from "@/lib/i18n";
import { productTypeLabel } from "@/lib/product-types";
import {
  CHANGEABLE_PRODUCT_TYPES,
  changeProductsTypeBulk,
  productKeys,
  type BulkTypeResult,
  type ChangeableProductType,
} from "@/lib/api/learning/catalog";

/** The bulk type route accepts at most this many refs per call. */
const CHUNK = 200;

export interface BulkTypeProduct {
  ref: string;
  title: string;
  product_type?: string | null;
}

type Row = BulkTypeResult["results"][number];

async function runBulk(refs: string[], target: ChangeableProductType, dryRun: boolean) {
  const rows: Row[] = [];
  let changed = 0;
  for (let start = 0; start < refs.length; start += CHUNK) {
    const result = await changeProductsTypeBulk(refs.slice(start, start + CHUNK), target, dryRun);
    rows.push(...result.results);
    changed += result.changed;
  }
  return { rows, changed };
}

/**
 * Change the type of the selected products in one go: a dry run lists what each product becomes (or why it
 * can't), then "Apply" changes the ones that can. Failures stay per product.
 */
export function BulkTypeModal({
  products,
  onClose,
  onDone,
}: {
  /** `null` = closed. */
  products: BulkTypeProduct[] | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const open = products !== null;
  // The page mounts this modal only while it is open, so the choice starts fresh each time.
  const [target, setTarget] = useState<ChangeableProductType>("course");

  const refs = (products ?? []).map((product) => product.ref);
  const preview = useQuery({
    queryKey: [...productKeys.all, "bulk-type-preview", target, refs],
    queryFn: () => runBulk(refs, target, true),
    enabled: open && refs.length > 0,
    retry: false,
    staleTime: 0,
  });

  const apply = useMutation({
    mutationFn: () => runBulk(refs, target, false),
    onSuccess: ({ rows, changed }) => {
      queryClient.invalidateQueries({ queryKey: productKeys.all });
      const failed = rows.filter((row) => !row.ok).length;
      if (failed) toast.error(t(`تغيّر ${changed}، وتعذّر ${failed}`, `${changed} changed, ${failed} failed`));
      else toast.success(t(`تم تغيير نوع ${changed} منتج`, `Changed the type of ${changed} products`));
      onDone();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : t("تعذّر تغيير النوع", "Couldn't change the type")),
  });

  const typeLabel = (type: string | null | undefined) => {
    const label = productTypeLabel(type);
    return t(label.ar, label.en);
  };
  const titleOf = new Map((products ?? []).map((product) => [product.ref, product.title]));
  const rows = preview.data?.rows ?? [];
  const willChange = rows.filter((row) => row.ok && row.from_type !== row.to_type).length;

  return (
    <Modal
      open={open}
      onOpenChange={(next) => !next && !apply.isPending && onClose()}
      title={t("تغيير نوع المنتجات المحددة", "Change the type of the selected products")}
      size="lg"
      footer={
        <>
          <Button kind="ghost" label={t("إلغاء", "Cancel")} disabled={apply.isPending} onClick={onClose} />
          <Button
            kind="primary"
            label={t(`تطبيق (${willChange})`, `Apply (${willChange})`)}
            disabled={apply.isPending || preview.isFetching || willChange === 0}
            onClick={() => apply.mutate()}
            data-testid="catalog-bulk-type-confirm"
          />
        </>
      }
    >
      <SegmentedChoice<ChangeableProductType>
        label={t("النوع الجديد", "New type")}
        value={target}
        onChange={setTarget}
        options={CHANGEABLE_PRODUCT_TYPES.map((type) => ({ value: type, label: typeLabel(type) }))}
      />
      <p className="ma-help">
        {t(
          "الروابط القديمة تُحوَّل إلى الجديدة. الباقات والحزم والاستشارات لا يتغير نوعها.",
          "Old links redirect to the new ones. Bundles, packages and consultations keep their type.",
        )}
      </p>
      {preview.isFetching ? (
        <p className="ma-help">{t("جارٍ المعاينة…", "Previewing…")}</p>
      ) : preview.isError ? (
        <p role="alert">{preview.error instanceof Error ? preview.error.message : t("تعذّرت المعاينة", "Couldn't preview")}</p>
      ) : (
        <ul style={{ maxHeight: "18rem", overflow: "auto", paddingInlineStart: "1.25rem" }} data-testid="catalog-bulk-type-preview">
          {rows.map((row) => (
            <li key={row.ref}>
              <strong>{row.title ?? titleOf.get(row.ref) ?? row.ref}</strong>
              <span className="ma-cell-sub">
                {" · "}
                {!row.ok
                  ? `✗ ${row.error ?? ""}`
                  : row.from_type === row.to_type
                    ? t("النوع نفسه، لا تغيير", "Already this type")
                    : `${typeLabel(row.from_type)} → ${typeLabel(row.to_type)} · ${row.new_slug ?? ""}`}
              </span>
              {row.ok && row.warnings?.length ? (
                <ul className="ma-cell-sub" style={{ paddingInlineStart: "1rem" }}>
                  {row.warnings.map((warning: string) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
