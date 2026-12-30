import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { saveMyWhatsappNumber, whatsappKeys, whatsappQueries } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Button, Card, ErrorAlert, Field, Loading } from "@/components/ui/kit";
import { toast } from "@/components/ui/toast";
import { waError } from "@/features/whatsapp/lib";

/** The signed-in admin's own number: tests, ticket alerts and sales alerts go there. */
export function MyNumberCard() {
  const t = useT();
  const mine = useQuery(whatsappQueries.myNumber());
  return (
    <Card title={t("رقم واتساب الخاص بي", "My WhatsApp number")}>
      {mine.isLoading ? <Loading /> : null}
      <ErrorAlert error={mine.error} />
      {mine.data ? <NumberForm key={mine.data.whatsapp ?? ""} saved={mine.data.whatsapp} /> : null}
    </Card>
  );
}

function NumberForm({ saved }: { saved: string | null }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [value, setValue] = useState(saved ?? "");
  const save = useMutation({
    mutationFn: () => saveMyWhatsappNumber(value.trim() || null),
    onSuccess: (next) => {
      queryClient.setQueryData(whatsappKeys.myNumber(), next);
      toast.success(next.whatsapp ? t("حُفظ رقمك", "Number saved") : t("حُذف رقمك", "Number removed"));
    },
  });
  return (
    <form
      className="ma-em-stack"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <Field id="my-whatsapp" type="tel" dir="ltr" label={t("الرقم مع رمز الدولة", "Number with its country code")} placeholder="+971500000000" value={value} onChange={setValue}
        hint={t("تصلك عليه الرسائل التجريبية وتنبيهات فريقك. اتركه فارغًا لحذفه.", "Tests and your team's alerts go there. Leave it empty to remove it.")}
        error={save.error ? waError(save.error) : undefined} />
      <div><Button type="submit" kind="secondary" label={t("حفظ الرقم", "Save number")} disabled={save.isPending || value.trim() === (saved ?? "")} /></div>
    </form>
  );
}
