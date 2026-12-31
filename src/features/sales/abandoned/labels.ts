import type { AbandonedCustomer, AbandonedView, AutomationView, MoneyTotal } from "@/lib/api";
import { formatAmount } from "@/lib/format";
import { productTypeLabel } from "@/lib/product-types";

type Text = { ar: string; en: string };

export const VIEW_LABEL: Record<AbandonedView, Text> = {
  unpaid: { ar: "لم يكتمل الدفع", en: "Didn't pay" },
  recovered: { ar: "دفعوا بعد محاولات", en: "Paid after tries" },
  cart: { ar: "السلات", en: "Carts" },
  wishlist: { ar: "المفضلة", en: "Wishlists" },
};

/** What an automation's wait is counted from. */
export const WAIT_FROM: Record<AutomationView, Text> = {
  unpaid: { ar: "من الطلب", en: "after the order" },
  cart: { ar: "من آخر إضافة إلى السلة", en: "after the last addition to the cart" },
  wishlist: { ar: "من آخر إضافة إلى المفضلة", en: "after the last addition to the wishlist" },
};

/** Ready messages for each list (`presets` of the campaign options). */
export const PRESETS: Record<AbandonedView, string[]> = {
  unpaid: ["unpaid_order", "unpaid_coupon", "repeated_unpaid", "unpaid_subscription"],
  recovered: ["blank"],
  cart: ["cart_reminder", "cart_coupon"],
  wishlist: ["wishlist_warm", "wishlist_coupon"],
};

/** What the customer pressed under «ما الذي أوقفك؟» when they came back without paying. */
export const ANSWER_LABEL: Record<NonNullable<NonNullable<AbandonedCustomer["order"]>["answer"]>, { ar: string; en: string }> = {
  price: { ar: "المبلغ كبير دفعة واحدة", en: "Too much at once" },
  payment: { ar: "واجه مشكلة في الدفع", en: "Trouble paying" },
  unsure: { ar: "غير متأكد أنه يناسبه", en: "Not sure it fits" },
  later: { ar: "سيدفع لاحقًا", en: "Paying later" },
};

const REFUSALS: Record<string, Text> = {
  insufficient_funds: { ar: "الرصيد غير كافٍ", en: "Not enough balance" },
  card_declined: { ar: "رفض البنك البطاقة", en: "The bank refused the card" },
  generic_decline: { ar: "رفض البنك البطاقة", en: "The bank refused the card" },
  do_not_honor: { ar: "رفض البنك البطاقة", en: "The bank refused the card" },
  transaction_not_allowed: { ar: "البطاقة لا تسمح بالشراء عبر الإنترنت", en: "The card doesn't allow online payments" },
  expired_card: { ar: "البطاقة منتهية", en: "The card has expired" },
  incorrect_cvc: { ar: "رمز البطاقة خاطئ", en: "Wrong card code" },
  incorrect_number: { ar: "رقم البطاقة خاطئ", en: "Wrong card number" },
  authentication_required: { ar: "لم يكتمل تأكيد البنك", en: "The bank's check wasn't completed" },
  payment_intent_authentication_failure: { ar: "لم يكتمل تأكيد البنك", en: "The bank's check wasn't completed" },
  tamara_declined: { ar: "رفضت تمارا الطلب", en: "Tamara refused the order" },
  tamara_expired: { ar: "انتهت مهلة الدفع عبر تمارا", en: "The Tamara checkout expired" },
};

/** Why the bank refused, in plain words; the provider's own text when the code is new. */
export function refusalLabel(code: string, message: string | null): Text {
  return REFUSALS[code] ?? { ar: message || code, en: message || code };
}

export function typeLabel(type: string | null): Text {
  return type === "subscription" ? { ar: "اشتراك", en: "Subscription" } : productTypeLabel(type);
}

/** In dollars; each currency apart only when a rate is missing. */
export function money({ value, value_usd: usd }: { value: MoneyTotal[]; value_usd?: number | null }): string {
  return usd == null ? value.map((total) => formatAmount(total.amount, total.currency_code)).join(" + ") : formatAmount(usd);
}

/** «ساعتين»، «3 أيام»… */
export function waitLabel(hours: number): Text {
  if (hours % 24 !== 0) return { ar: hours === 2 ? "ساعتين" : hours <= 10 ? `${hours} ساعات` : `${hours} ساعة`, en: `${hours} hours` };
  const days = hours / 24;
  return { ar: days === 1 ? "يوم" : days === 2 ? "يومين" : days <= 10 ? `${days} أيام` : `${days} يومًا`, en: days === 1 ? "1 day" : `${days} days` };
}
