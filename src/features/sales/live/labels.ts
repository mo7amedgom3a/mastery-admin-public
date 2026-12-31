import type { LiveSale, LiveWaiting } from "@/lib/api";
import type { BadgeDef } from "@/components/ui/kit";

type Text = { ar: string; en: string };

const KINDS: Record<string, Text> = {
  seat: { ar: "مقعد", en: "Seat" },
  purchase: { ar: "شراء", en: "Purchase" },
  installment_payment: { ar: "دفعة تقسيط", en: "Instalment" },
  certificate_addon: { ar: "شهادة CPD", en: "CPD certificate" },
  access_extension: { ar: "تمديد الوصول", en: "Access extension" },
};

/** What was paid for: the seat, or something its buyer paid later. */
export const kindLabel = (kind: LiveSale["kind"]): Text => KINDS[kind] ?? { ar: "شراء آخر", en: "Other purchase" };

const WAITING: Record<string, BadgeDef> = {
  waiting: { label: { ar: "ينتظر", en: "Waiting" }, tone: "warning" },
  notified: { label: { ar: "أُبلغ بالبريد", en: "E-mailed" }, tone: "info" },
  cancelled: { label: { ar: "ملغى", en: "Cancelled" }, tone: "neutral" },
};

export const waitingBadge = (row: Pick<LiveWaiting, "status" | "bought">): BadgeDef =>
  row.bought ? { label: { ar: "اشترى", en: "Bought" }, tone: "success" } : (WAITING[row.status] ?? { label: { ar: row.status, en: row.status } });
