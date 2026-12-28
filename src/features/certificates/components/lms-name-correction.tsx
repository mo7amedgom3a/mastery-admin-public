import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { certificateKeys, correctCustomerCertificateName, type LmsAdminCertificate } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { toast } from "@/components/ui/toast";
import { Modal } from "@/components/ui/modal";
import { Button, ErrorAlert, Field } from "@/components/ui/kit";

/** Staff correct the name printed on all the LMS certificates of a customer, and in the LMS. */
export function LmsNameCorrection({ certificate, onClose }: { certificate: LmsAdminCertificate; onClose: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [name, setName] = useState(certificate.customer_name ?? "");
  const [reason, setReason] = useState("");
  const save = useMutation({
    mutationFn: () =>
      correctCustomerCertificateName(certificate.customer_id!, { name: name.trim(), reason: reason.trim() || null }),
    onSuccess: (done) => {
      toast.success(
        t(`صُحح الاسم على شهادات العميل (${done.certificates})`, `Name corrected on the customer's certificates (${done.certificates})`),
        done.lms_updated
          ? t("وتم تحديثه في منصة LMS.", "The LMS is updated too.")
          : t("لم يصل الاسم إلى منصة LMS بعد.", "The name hasn't reached the LMS yet."),
      );
      queryClient.invalidateQueries({ queryKey: [...certificateKeys.all, "lms"] });
      onClose();
    },
  });

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("تصحيح الاسم على الشهادات", "Correct the name on certificates")}
      footer={
        <>
          <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={onClose} />
          <Button
            kind="primary"
            label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("تصحيح الاسم", "Correct name")}
            disabled={save.isPending || name.trim().length < 2}
            onClick={() => save.mutate()}
          />
        </>
      }
    >
      <div style={{ display: "grid", gap: 14 }}>
        <p className="ma-help" style={{ margin: 0 }}>
          {t(
            "يتغير الاسم على كل شهادات هذا العميل، الصادرة منها أيضًا، وفي منصة LMS. اكتبه بالأحرف الإنجليزية.",
            "The name changes on all of this customer's certificates, issued ones included, and in the LMS. Use English letters.",
          )}
        </p>
        {certificate.customer_email ? <bdi>{certificate.customer_email}</bdi> : null}
        <Field id="lms-cert-name" dir="ltr" label={t("الاسم", "Name")} value={name} maxLength={120} onChange={setName} />
        <Field
          id="lms-cert-name-reason"
          label={t("السبب (اختياري)", "Reason (optional)")}
          value={reason}
          maxLength={300}
          onChange={setReason}
        />
        <ErrorAlert error={save.error} />
      </div>
    </Modal>
  );
}
