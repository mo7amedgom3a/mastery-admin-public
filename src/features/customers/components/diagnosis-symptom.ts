import type { DiagnosisSymptom } from "@/lib/api";

/** Guess the symptom from a ticket's category (English name), so the ticket page opens on the right checks. */
export function symptomFromCategory(category?: string | null): DiagnosisSymptom {
  const value = (category ?? "").toLowerCase();
  if (/certif/.test(value)) return "certificate";
  if (/exam|quiz|test/.test(value)) return "exam";
  if (/coupon|discount|promo/.test(value)) return "coupon";
  if (/refund|payment|billing|invoice|charge/.test(value)) return "payment";
  if (/subscri|plan/.test(value)) return "subscription";
  if (/account|login|sign|password|otp/.test(value)) return "account";
  if (/access|course|technical|lms/.test(value)) return "access";
  return "other";
}
