import { useQuery } from "@tanstack/react-query";

import { giftsQueries } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { AppLink } from "@/components/ui/app-link";
import { Badge, Card, Dl } from "@/components/ui/kit";

import { GIFT_STATUS } from "../gift-status";

/** On an order that paid for a gift, or that opened one: who gave what to whom. Nothing on any other order. */
export function OrderGift({ orderId }: { orderId: string }) {
  const t = useT();
  const gifts = useQuery(giftsQueries.ofOrder(orderId)).data?.items ?? [];
  return gifts.map((gift) => {
    const opened = gift.grant_order_id === orderId;
    const other = opened ? gift.order_id : gift.grant_order_id;
    return (
      <Card key={gift.gift_id} className="ma-section-gap" title={opened ? t("وصل هذا الطلب هدية", "This order came from a gift") : t("هذا الطلب هدية", "This order is a gift")}>
        <Dl
          rows={[
            [t("الحالة", "Status"), <Badge key="s" def={GIFT_STATUS[gift.status]} />],
            [t("من", "From"), <AppLink key="f" className="ma-link" to={`/customers/${gift.sender_customer_id}`}><bdi>{gift.sender_email ?? gift.sender_name}</bdi></AppLink>],
            [t("إلى", "To"), <span key="t"><bdi>{gift.recipient_name}</bdi> · <bdi>{gift.recipient_email}</bdi></span>],
            [t("الحساب الذي فتحها", "Opened by"), gift.accepted_by ? <AppLink key="a" className="ma-link" to={`/customers/${gift.accepted_by}`}>{t("ملف العميل", "Customer profile")}</AppLink> : "—"],
            [opened ? t("الطلب المدفوع", "Paid order") : t("طلب المستلم", "Recipient's order"),
              other ? <AppLink key="o" className="ma-link" to={`/sales/orders/${encodeURIComponent(`b2c:${other}`)}`}>{t("فتح الطلب", "Open order")}</AppLink> : "—"],
          ]}
        />
      </Card>
    );
  });
}
