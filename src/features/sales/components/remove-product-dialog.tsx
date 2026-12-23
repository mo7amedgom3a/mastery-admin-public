import { useState } from "react";
import { useMutation } from "@tanstack/react-query";

import { changeEntitlementStatus, type AdminEntitlement } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Button, ErrorAlert, Field, FormActions } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";

/** Takes a product away from a customer, with what is inside it. Money is not returned here. */
export function RemoveProductDialog({ title, items, onClose, onChanged }: { title: string; items: AdminEntitlement[]; onClose: () => void; onChanged: () => void }) {
  const t = useT();
  const [reason, setReason] = useState("");
  const remove = useMutation({
    // One after the other: repeating a removal is harmless, so a retry after a failure finishes the rest.
    mutationFn: async () => {
      for (const item of items) await changeEntitlementStatus(item.entitlement_id, "revoke", reason.trim());
    },
    onSuccess: () => {
      toast.success(t("تم حذف المنتج من العميل", "Product removed from the customer"));
      onClose();
    },
    onSettled: onChanged,
  });
  const names = items.length > 1 ? items.map((item) => item.product_title || item.product_slug || "—").filter((name) => name !== title) : [];
  return (
    <Modal open onOpenChange={(open) => !open && onClose()} title={t("حذف المنتج من العميل؟", "Remove this product from the customer?")} description={title}
      footer={
        <FormActions>
          <Button kind="danger" icon="trash" disabled={reason.trim().length < 3 || remove.isPending}
            label={remove.isPending ? t("جارٍ الحذف…", "Removing…") : t("حذف", "Remove")} onClick={() => remove.mutate()} />
          <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={onClose} />
        </FormActions>
      }>
      <div className="grid gap-3">
        <p className="ma-help" style={{ margin: 0 }}>
          {t("يفقد العميل الوصول فورًا، ولا يمكن التراجع. لا يُعاد المبلغ المدفوع من هنا؛ الاسترداد يتم من صفحة الطلب.", "The customer loses access at once and this can't be undone. No money is returned here: refunds are made from the order page.")}
        </p>
        {names.length ? (
          <div>
            <strong>{t("سيُحذف معه أيضًا:", "Also removed with it:")}</strong>
            <ul style={{ margin: "4px 0 0", paddingInlineStart: 18 }}>
              {names.map((name, index) => <li key={index}><bdi>{name}</bdi></li>)}
            </ul>
          </div>
        ) : null}
        <Field id="remove-reason" type="textarea" rows={2} required label={t("السبب", "Reason")} value={reason} onChange={setReason}
          hint={t("يُحفظ في سجل العميل.", "Kept in the customer's history.")} />
        <ErrorAlert error={remove.error} />
      </div>
    </Modal>
  );
}
