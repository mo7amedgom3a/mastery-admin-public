import type { BadgeDef } from "@/components/ui/kit";
import type { InstallmentContractStatus, InstallmentMode, InstallmentPayment, InstallmentPlans, InstallmentWorkflow } from "@/lib/api";

/** Statuses staff can filter by; a payment page that was never paid is not listed. */
export const CONTRACT_STATUS: Record<InstallmentContractStatus, BadgeDef> = {
  pending_payment: { label: { ar: "بانتظار الدفعة الأولى", en: "Awaiting first payment" }, tone: "neutral" },
  abandoned: { label: { ar: "لم تُدفع", en: "Never paid" }, tone: "neutral" },
  schedule_pending: { label: { ar: "بانتظار الجدولة", en: "Waiting for schedule" }, tone: "warning" },
  active: { label: { ar: "منتظم", en: "On track" }, tone: "success" },
  past_due: { label: { ar: "متأخر", en: "Past due" }, tone: "warning" },
  collections: { label: { ar: "تحصيل", en: "Collections" }, tone: "danger" },
  disputed: { label: { ar: "نزاع بنكي", en: "Disputed" }, tone: "danger" },
  completed: { label: { ar: "مكتمل السداد", en: "Paid in full" }, tone: "info" },
  canceled: { label: { ar: "ملغى", en: "Cancelled" }, tone: "neutral" },
};

export const FILTER_STATUSES: InstallmentContractStatus[] = ["schedule_pending", "active", "past_due", "collections", "disputed", "completed", "canceled"];

export const PAYMENT_STATUS: Record<InstallmentPayment["status"], BadgeDef> = {
  scheduled: { label: { ar: "مجدول", en: "Scheduled" }, tone: "neutral" },
  invoiced: { label: { ar: "قيد التحصيل", en: "Being collected" }, tone: "info" },
  failed: { label: { ar: "فشل التحصيل", en: "Failed" }, tone: "danger" },
  paid: { label: { ar: "مدفوع", en: "Paid" }, tone: "success" },
  void: { label: { ar: "أُلغي", en: "Voided" }, tone: "neutral" },
};

/** Where a contract is, and what happens next by itself. */
export const STAGE: Record<InstallmentWorkflow["stage"], BadgeDef> = {
  not_started: { label: { ar: "لم يبدأ", en: "Not started" }, tone: "neutral" },
  scheduling: { label: { ar: "تُجدول الدفعات", en: "Scheduling payments" }, tone: "info" },
  next_payment: { label: { ar: "بانتظار الدفعة القادمة", en: "Waiting for the next payment" }, tone: "success" },
  first_retry: { label: { ar: "بانتظار المحاولة الثانية", en: "Waiting for the second try" }, tone: "warning" },
  second_retry: { label: { ar: "بانتظار المحاولة الأخيرة", en: "Waiting for the last try" }, tone: "danger" },
  collections: { label: { ar: "انتهت المحاولات، يتابعه الفريق", en: "No tries left; your team follows up" }, tone: "danger" },
  disputed: { label: { ar: "متوقف بسبب نزاع بنكي", en: "On hold: bank dispute" }, tone: "danger" },
  completed: { label: { ar: "اكتمل", en: "Completed" }, tone: "info" },
  canceled: { label: { ar: "ملغى", en: "Cancelled" }, tone: "neutral" },
};

/** Who decides whether a product has installments. */
export const MODE: Record<InstallmentMode, { ar: string; en: string }> = {
  default: { ar: "حسب نطاق السعر", en: "By price range" },
  on: { ar: "متاح دائمًا", en: "Always on" },
  off: { ar: "موقوف", en: "Off" },
};

export const NOT_ALLOWED: Record<Exclude<NonNullable<InstallmentPlans["reason"]>, "below_minimum" | "above_maximum">, { ar: string; en: string }> = {
  live: { ar: "الدبلومات المباشرة، والحزم التي تضم واحدًا منها، لا تُباع بالتقسيط.", en: "Live diplomas, and packages that include one, aren't sold in installments." },
  not_supported: { ar: "هذا النوع لا يُباع بالتقسيط. باقات الاشتراك: السنوية للأفراد فقط.", en: "This kind of product isn't sold in installments. For subscriptions, only annual plans for individuals." },
  switched_off: { ar: "أوقف الفريق التقسيط لهذا المنتج.", en: "Your team switched installments off for this product." },
  not_on_sale: { ar: "يجب أن يكون المنتج منشورًا وله سعر.", en: "The product must be published and have a price." },
};

const EVENTS: Record<string, { ar: string; en: string }> = {
  first_payment_received: { ar: "وصلت الدفعة الأولى", en: "First payment received" },
  schedule_created: { ar: "جُدولت الدفعات الباقية في Stripe", en: "Remaining payments scheduled in Stripe" },
  schedule_failed: { ar: "تعذّرت الجدولة في Stripe", en: "Could not schedule in Stripe" },
  dates_moved: { ar: "تغيّرت مواعيد الدفعات", en: "Payment dates moved" },
  unexpected_invoice: { ar: "فاتورة غير متوقعة في Stripe", en: "Unexpected invoice in Stripe" },
  invoice_void: { ar: "أُبطلت فاتورة", en: "Invoice voided" },
  invoice_uncollectible: { ar: "فاتورة غير قابلة للتحصيل", en: "Invoice marked uncollectible" },
  payment_received: { ar: "وصلت دفعة", en: "Payment received" },
  payment_failed: { ar: "فشل تحصيل دفعة", en: "Payment failed" },
  payment_not_billed: { ar: "دفعة لم تُحصَّل في موعدها", en: "Payment not billed on its date" },
  completed: { ar: "اكتمل السداد", en: "Paid in full" },
  stripe_ended: { ar: "انتهت الجدولة في Stripe", en: "Stripe schedule ended" },
  canceled: { ar: "أُلغي العقد", en: "Contract cancelled" },
  stripe_stopped: { ar: "أُوقفت الدفعات في Stripe", en: "Payments stopped in Stripe" },
  settled: { ar: "سُوّي الباقي خارج Stripe", en: "Rest settled outside Stripe" },
  refunded: { ar: "استرداد", en: "Refund" },
  refund_failed: { ar: "فشل استرداد", en: "Refund failed" },
  dispute_opened: { ar: "فُتح نزاع بنكي", en: "Dispute opened" },
  dispute_won: { ar: "كُسب النزاع", en: "Dispute won" },
  dispute_lost: { ar: "خُسر النزاع", en: "Dispute lost" },
  collections: { ar: "انتقل إلى التحصيل", en: "Moved to collections" },
  access_suspended: { ar: "أُوقف الوصول", en: "Access suspended" },
  access_restored: { ar: "عاد الوصول", en: "Access restored" },
  card_changed: { ar: "تغيّرت البطاقة", en: "Card changed" },
};

const NOTICES: Record<string, { ar: string; en: string }> = {
  installment_upcoming: { ar: "تذكير بقسط قادم", en: "Upcoming payment reminder" },
  installment_paid: { ar: "تأكيد السداد", en: "Payment confirmation" },
  installment_failed: { ar: "تعذّر التحصيل", en: "Payment failed" },
};

export const noticeLabel = (kind: string) => NOTICES[kind] ?? { ar: kind, en: kind };

export const eventLabel = (type: string) => EVENTS[type] ?? { ar: type, en: type };
