import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { changeEntitlementStatus, revokeCustomerGrant, scheduledAccessKey, scheduleRemoval, type AdminEntitlement } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { Button, ErrorAlert, Field, FormActions } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";
import { WhenField } from "@/features/customers/components/when-field";
import { NOW, chosenDate, isReady, runAt, type When } from "@/features/customers/schedule-date";

/** What is taken away: access records, or a subscription an admin gave (it has none, only its order). */
export type ProductRemoval = { title: string; productId: string; items: AdminEntitlement[]; givenPlanOrderId?: string };

/** Takes a product away from a customer, with what is inside it, now or on a later date. Money is not returned here. */
export function RemoveProductDialog({ customerRef, title, productId, items, givenPlanOrderId, onClose, onChanged }: ProductRemoval & { customerRef: string; onClose: () => void; onChanged: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const canSchedule = useCan("subscribersManage.manage");
  const [when, setWhen] = useState<When>(NOW);
  const [reason, setReason] = useState("");
  const later = when.choice !== "now";
  const remove = useMutation({
    mutationFn: async () => {
      const run_at = runAt(when);
      if (run_at) {
        const changes = await scheduleRemoval(customerRef, { product_id: productId, run_at, reason: reason.trim(), entitlement_ids: items.map((item) => item.entitlement_id), order_id: givenPlanOrderId });
        queryClient.setQueryData(scheduledAccessKey(customerRef), changes);
        return `${chosenDate(when)}T00:00:00`;
      }
      if (givenPlanOrderId) await revokeCustomerGrant(customerRef, givenPlanOrderId, reason.trim());
      // One after the other: repeating a removal is harmless, so a retry after a failure finishes the rest.
      for (const item of items) await changeEntitlementStatus(item.entitlement_id, "revoke", reason.trim());
      return null;
    },
    onSuccess: (date) => {
      toast.success(date
        ? t(`سيُحذف المنتج من العميل في ${formatDate(date)}`, `The product will be removed on ${formatDate(date)}`)
        : t("تم حذف المنتج من العميل", "Product removed from the customer"));
      onClose();
    },
    onSettled: onChanged,
  });
  const names = items.length > 1 ? items.map((item) => item.product_title || item.product_slug || "—").filter((name) => name !== title) : [];
  return (
    <Modal open onOpenChange={(open) => !open && onClose()} title={t("حذف المنتج من العميل؟", "Remove this product from the customer?")}
      footer={
        <FormActions>
          <Button kind="danger" icon="trash" disabled={reason.trim().length < 3 || !isReady(when) || remove.isPending}
            label={remove.isPending ? t("جارٍ الحفظ…", "Saving…") : later ? t("جدولة الحذف", "Schedule removal") : t("حذف", "Remove")} onClick={() => remove.mutate()} />
          <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={onClose} />
        </FormActions>
      }>
      <div className="grid gap-3">
        <strong><bdi>{title}</bdi></strong>
        {canSchedule ? <WhenField label={t("موعد الحذف", "When to remove")} value={when} onChange={setWhen} /> : null}
        <p className="ma-help" style={{ margin: 0 }}>
          {later
            ? t("يبقى الوصول لدى العميل حتى ذلك اليوم، ثم يفقده.", "The customer keeps the access until that day, then loses it.")
            : t("يفقد العميل الوصول فورًا، ولا يمكن التراجع.", "The customer loses access at once and this can't be undone.")}{" "}
          {t("لا يُعاد المبلغ المدفوع من هنا؛ الاسترداد يتم من صفحة الطلب.", "No money is returned here: refunds are made from the order page.")}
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
