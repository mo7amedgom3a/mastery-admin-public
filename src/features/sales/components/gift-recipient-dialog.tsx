import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { changeGiftRecipient, giftsKeys, type Gift } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Button, ErrorAlert, Field, FormActions } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";

/** Corrects a gift's address before it is opened. */
export function GiftRecipientDialog({ gift, onClose }: { gift: Gift; onClose: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState(gift.recipient_email);
  const [name, setName] = useState(gift.recipient_name);
  const save = useMutation({
    mutationFn: () => changeGiftRecipient(gift.gift_id, { recipient_email: email.trim(), recipient_name: name.trim() }),
    onSuccess: () => {
      toast.success(t("صُحّح البريد وأُرسلت الهدية", "Address corrected and gift e-mailed"));
      void queryClient.invalidateQueries({ queryKey: giftsKeys.all });
      onClose();
    },
  });
  const changed = email.trim() !== gift.recipient_email || name.trim() !== gift.recipient_name;
  return (
    <Modal open onOpenChange={(open) => !open && onClose()} title={t("تصحيح بيانات المستلم", "Correct the recipient")}
      footer={
        <FormActions>
          <Button kind="primary" disabled={!changed || !name.trim() || !email.includes("@") || save.isPending}
            label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ وإرسال", "Save and send")} onClick={() => save.mutate()} />
          <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={onClose} />
        </FormActions>
      }>
      <div className="grid gap-3">
        <Field id="gift-name" label={t("الاسم", "Name")} required maxLength={80} value={name} onChange={setName} />
        <Field id="gift-email" type="email" dir="ltr" label={t("البريد الإلكتروني", "E-mail")} required maxLength={320} value={email} onChange={setEmail}
          hint={t("يتوقف الرابط المُرسل إلى البريد القديم.", "The link sent to the old address stops working.")} />
        <ErrorAlert error={save.error} />
      </div>
    </Modal>
  );
}
