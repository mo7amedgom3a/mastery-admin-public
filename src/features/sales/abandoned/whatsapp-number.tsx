import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { abandonedKeys, saveCustomerWhatsapp, whatsappKeys, type AbandonedCustomer } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { Badge, Button, Field } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";
import { waError } from "@/features/whatsapp/lib";

type Props = { customer: AbandonedCustomer; onSaved?: (whatsapp: NonNullable<AbandonedCustomer["whatsapp"]>) => void };

const named = (customer: AbandonedCustomer) => customer.full_name || customer.email;

/** The number of a customer who gave none of their own. The account's phone is shown as a start: it only lacks its country code. */
export function WhatsappNumberForm({ customer, onSaved }: Props) {
  const t = useT();
  const queryClient = useQueryClient();
  const saved = customer.whatsapp?.number ?? "";
  const [value, setValue] = useState(saved || customer.phone || "");
  const save = useMutation({
    mutationFn: () => saveCustomerWhatsapp(customer.customer_id, value.trim() || null),
    onSuccess: ({ number, service, offers }) => {
      toast.success(number ? t("حُفظ الرقم", "Number saved") : t("حُذف الرقم", "Number removed"), named(customer));
      void queryClient.invalidateQueries({ queryKey: abandonedKeys.customers() });
      void queryClient.invalidateQueries({ queryKey: whatsappKeys.customer(customer.customer_id) });
      onSaved?.({ number, service, offers, by_staff: Boolean(number) });
    },
  });
  const id = `wa-number-${customer.customer_id}`;
  return (
    <form
      className="ma-wa-number"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <Field id={id} type="tel" dir="ltr" label={named(customer)} placeholder="+966500000000" maxLength={30} value={value} onChange={setValue} error={save.error ? waError(save.error) : undefined} />
      <Button type="submit" label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ الرقم", "Save number")} disabled={save.isPending || value.trim() === saved} />
    </form>
  );
}

/** The list's WhatsApp cell: the number, what the customer chose, and a way to add a missing one. */
export function WhatsappCell({ customer, onSaved }: Props) {
  const t = useT();
  const canAdd = useCan("whatsapp.send");
  const [open, setOpen] = useState(false);
  const { number = null, by_staff = false, service = true } = customer.whatsapp ?? {};
  return (
    <div className="ma-em-type">
      {number ? <a href={`https://wa.me/${number.replace(/\D/g, "")}`} target="_blank" rel="noreferrer" dir="ltr">{number}</a> : <span className="ma-em-stat">{t("لا رقم واتساب", "No WhatsApp number")}</span>}
      {service ? null : <span><Badge def={{ label: { ar: "أوقف واتساب", en: "Turned WhatsApp off" }, tone: "neutral" }} /></span>}
      {canAdd && service && (!number || by_staff) ? (
        <span><Button sm kind="ghost" icon={number ? "edit" : "plus"} label={number ? t("تعديل الرقم", "Edit number") : t("أضف رقمًا", "Add number")} aria-label={number ? t(`تعديل رقم ${named(customer)}`, `Edit ${named(customer)}'s number`) : t(`أضف رقم ${named(customer)}`, `Add ${named(customer)}'s number`)} onClick={() => setOpen(true)} /></span>
      ) : null}
      {open ? (
        <Modal open onOpenChange={setOpen} title={t("رقم واتساب العميل", "The customer's WhatsApp number")}>
          <div className="ma-em-stack">
            <p>{t("اكتب الرقم مع رمز الدولة كما أعطاك إياه العميل. إذا أضاف العميل رقمه لاحقًا نستخدم رقمه.", "Type the number with its country code, as the customer gave it to you. If they add their own later, we use theirs.")}</p>
            <WhatsappNumberForm customer={customer} onSaved={(next) => { onSaved?.(next); setOpen(false); }} />
            {number ? <p className="ma-help">{t("اتركه فارغًا واحفظ لحذفه.", "Leave it empty and save to remove it.")}</p> : null}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
