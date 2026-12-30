import { useEffect, useState } from "react";

import type { BadgeDef } from "@/components/ui/kit";
import type { CampaignAudience, CampaignStatus, RecipientStatus } from "@/lib/api";
import { useCopilot } from "@/features/agents/store";

export const CAMPAIGN_STATUS: Record<CampaignStatus, BadgeDef> = {
  draft: { label: { ar: "مسودة", en: "Draft" }, tone: "neutral" },
  scheduled: { label: { ar: "مجدولة", en: "Scheduled" }, tone: "info" },
  sending: { label: { ar: "جارٍ الإرسال", en: "Sending" }, tone: "info" },
  paused: { label: { ar: "متوقفة مؤقتًا", en: "Paused" }, tone: "warning" },
  done: { label: { ar: "اكتملت", en: "Done" }, tone: "success" },
  cancelled: { label: { ar: "ملغاة", en: "Cancelled" }, tone: "neutral" },
};

export const RECIPIENT_STATUS: Record<RecipientStatus, BadgeDef> = {
  pending: { label: { ar: "بالانتظار", en: "Waiting" }, tone: "info" },
  sent: { label: { ar: "أُرسلت", en: "Sent" }, tone: "success" },
  skipped: { label: { ar: "لم تُرسل", en: "Skipped" }, tone: "neutral" },
  failed: { label: { ar: "فشلت", en: "Failed" }, tone: "danger" },
};

/** Why a customer was left out; anything else is the mail provider's own error text. */
export const SKIP_REASON: Record<string, { ar: string; en: string }> = {
  no_longer_matches: { ar: "لم يعد يطابق الفلاتر (دفع أو تغيّرت حالته)", en: "No longer matches (paid, or changed)" },
  not_in_filter: { ar: "لا يطابق فلتر العملاء", en: "Doesn't match the customer filter" },
  no_order: { ar: "لا يوجد طلب تتحدث عنه الرسالة", en: "Has no order for the message to name" },
  no_coupon: { ar: "لا ينطبق عليه أي كوبون", en: "None of the coupons fits" },
  order_no_longer_unpaid: { ar: "دفع الطلب أو تغيّرت حالته", en: "The order was paid, or changed" },
  basket_no_longer_waiting: { ar: "لم يعد في سلته أو مفضلته شيء، أو بدأ طلبًا", en: "Nothing is waiting in the cart or wishlist, or they started an order" },
  cart_email_instead: { ar: "انتقل إلى السلة، ولها رسالتها", en: "They moved on to the cart, which has its own e-mail" },
  no_basket: { ar: "لا شيء في سلته أو مفضلته تتحدث عنه الرسالة", en: "Nothing in the cart or wishlist for the message to name" },
  opted_out: { ar: "أوقف هذه الرسائل", en: "Opted out" },
  suppressed: { ar: "أوقف هذه الرسائل", en: "Opted out" },
  already_sent: { ar: "وصلته من قبل", en: "Already sent" },
  render_failed: { ar: "تعذّر تجهيز الرسالة", en: "Couldn't build the e-mail" },
};

export const UNPAID = ["pending_payment", "payment_failed", "cancelled"];

/** Drops empty values, so two equal audiences are equal as JSON and the API gets only what was chosen. */
export function cleanAudience(audience: CampaignAudience): CampaignAudience {
  const entries = Object.entries(audience).filter(
    ([, value]) => value !== null && value !== undefined && value !== "" && value !== "any" && !(Array.isArray(value) && value.length === 0),
  );
  return Object.fromEntries(entries.sort(([a], [b]) => a.localeCompare(b))) as CampaignAudience;
}

/** Opens the copilot with a request about this campaign, ready to finish and send. */
export function askAgent(text: string) {
  useCopilot.getState().openCompose({ hint: "sales", text });
}

export function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}
