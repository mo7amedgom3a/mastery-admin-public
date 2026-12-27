import type { Gift } from "@/lib/api";
import type { BadgeDef } from "@/components/ui/kit";

export const GIFT_STATUS: Record<Gift["status"], BadgeDef> = {
  awaiting_payment: { label: { ar: "بانتظار الدفع", en: "Awaiting payment" }, tone: "neutral" },
  sent: { label: { ar: "لم تُفتح بعد", en: "Not opened yet" }, tone: "info" },
  on_hold: { label: { ar: "موقوفة لاعتراض على الدفع", en: "On hold (payment dispute)" }, tone: "warning" },
  accepted: { label: { ar: "فُتحت", en: "Opened" }, tone: "success" },
  refunded: { label: { ar: "مستردّة", en: "Refunded" }, tone: "danger" },
  cancelled: { label: { ar: "ملغاة", en: "Cancelled" }, tone: "danger" },
};
