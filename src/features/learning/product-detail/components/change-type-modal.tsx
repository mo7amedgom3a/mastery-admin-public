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
  changeProductType,
  productKeys,
  type ChangeableProductType,
  type ProductTypeChange,
} from "@/lib/api/learning/catalog";

interface ChangeTypeModalProps {
  /** Mount the modal only while it is open: its choice resets each time. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A B2C ref (`b2c:<product_id>`): legacy-only products have no B2C type to change. */
  productRef: string;
  currentType: ChangeableProductType;
}

/**
 * Pick a new type, preview it (dry run: new slug, URL and warnings), then apply. The old URL keeps working:
 * the backend stores a redirect from the old slug.
 */
export function ChangeTypeModal({ open, onOpenChange, productRef, currentType }: ChangeTypeModalProps) {
  const t = useT();
  const queryClient = useQueryClient();
  const targets = CHANGEABLE_PRODUCT_TYPES.filter((type) => type !== currentType);
  const [target, setTarget] = useState<ChangeableProductType>(targets[0]);

  const preview = useQuery({
    queryKey: [...productKeys.all, "type-preview", productRef, target],
    queryFn: () => changeProductType(productRef, target, true),
    enabled: open,
    retry: false,
    staleTime: 0,
  });

  const apply = useMutation({
    mutationFn: () => changeProductType(productRef, target),
    onSuccess: (result: ProductTypeChange) => {
      queryClient.invalidateQueries({ queryKey: productKeys.all });
      const label = productTypeLabel(result.to_type ?? target);
      toast.success(t(`أصبح المنتج ${label.ar}`, `The product is now a ${label.en.toLowerCase()}`));
      onOpenChange(false);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : t("تعذّر تغيير النوع", "Couldn't change the type")),
  });

  const plan = preview.data;
  const blocked = preview.isError || (plan != null && plan.ok === false);
  const reason = preview.isError
    ? preview.error instanceof Error
      ? preview.error.message
      : t("لا يمكن تغيير النوع", "The type can't be changed")
    : plan?.error;
  const typeLabel = (type: string) => {
    const label = productTypeLabel(type);
    return t(label.ar, label.en);
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={t("تغيير نوع المنتج", "Change product type")}
      size="md"
      footer={
        <>
          <Button kind="secondary" label={t("إلغاء", "Cancel")} onClick={() => onOpenChange(false)} disabled={apply.isPending} />
          <Button
            kind="primary"
            label={t("تغيير النوع", "Change type")}
            onClick={() => apply.mutate()}
            disabled={apply.isPending || preview.isFetching || blocked || !plan}
            aria-busy={apply.isPending}
          />
        </>
      }
    >
      <div className="ma-stack" style={{ display: "grid", gap: 16 }}>
        <p className="ma-help" style={{ margin: 0 }}>
          {t("النوع الحالي:", "Current type:")} <strong>{typeLabel(currentType)}</strong>
        </p>
        <SegmentedChoice<ChangeableProductType>
          label={t("النوع الجديد", "New type")}
          value={target}
          onChange={setTarget}
          options={targets.map((type) => ({ value: type, label: typeLabel(type) }))}
        />

        {preview.isFetching ? (
          <p className="ma-help" style={{ margin: 0 }}>{t("جارٍ المعاينة…", "Previewing…")}</p>
        ) : blocked ? (
          <div className="cd-chip cd-chip--warn cd-chip--plain" role="alert" style={{ height: "auto", padding: "8px 12px", whiteSpace: "normal" }}>
            {reason}
          </div>
        ) : plan ? (
          <dl className="cd-dl" data-testid="type-change-preview">
            <div>
              <dt>{t("الرابط الجديد", "New URL")}</dt>
              <dd className="cd-ltr">{plan.url ?? plan.new_slug}</dd>
            </div>
            {plan.old_slug && plan.old_slug !== plan.new_slug ? (
              <div>
                <dt>{t("الرابط القديم", "Old URL")}</dt>
                <dd>
                  <span className="cd-ltr">{plan.old_slug}</span>{" "}
                  <span className="ma-help">{t("يُحوَّل إلى الجديد", "redirects to the new one")}</span>
                </dd>
              </div>
            ) : null}
            {plan.warnings?.length ? (
              <div>
                <dt>{t("انتبه", "Heads up")}</dt>
                <dd>
                  <ul style={{ margin: 0, paddingInlineStart: 18 }}>
                    {plan.warnings.map((warning: string) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </dd>
              </div>
            ) : null}
          </dl>
        ) : null}
      </div>
    </Modal>
  );
}
