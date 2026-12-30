import { useQuery } from "@tanstack/react-query";

import { whatsappQueries } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { Badge, Button, Card, Dl, ErrorAlert, Loading } from "@/components/ui/kit";

/** A customer's WhatsApp number and choices. They change them in their own profile. */
export function CustomerWhatsappCard({ customerId }: { customerId: string }) {
  const t = useT();
  const canRead = useCan("whatsapp.read");
  const prefs = useQuery({ ...whatsappQueries.customer(customerId), enabled: canRead });
  if (!canRead) return null;
  const onOff = (on: boolean) => <Badge def={on ? { label: { ar: "نعم", en: "Yes" }, tone: "success" } : { label: { ar: "لا", en: "No" }, tone: "neutral" }} />;
  return (
    <Card title={t("واتساب", "WhatsApp")} actions={<Button sm kind="ghost" icon="history" href={`/whatsapp/log?customer_id=${customerId}`} label={t("ما أُرسل له", "What was sent")} />}>
      {prefs.isLoading ? <Loading /> : null}
      <ErrorAlert error={prefs.error} />
      {prefs.data ? (
        <Dl
          rows={[
            [t("الرقم", "Number"), prefs.data.number ? <span key="n" dir="ltr">{prefs.data.number}</span> : t("لم يترك رقمًا مع رمز الدولة", "No number with a country code")],
            [t("رسائل الطلبات والمواعيد", "Order and date messages"), onOff(prefs.data.service)],
            [t("العروض", "Offers"), onOff(prefs.data.offers)],
          ]}
        />
      ) : null}
    </Card>
  );
}
