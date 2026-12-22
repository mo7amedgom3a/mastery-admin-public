import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { Badge, Button, type BadgeDef } from "@/components/ui/kit";
import { Icon } from "@/components/ui/icon";
import { toast } from "@/components/ui/toast";
import { approveAgentAction, agentKeys, rejectAgentAction, type AgentAction } from "@/lib/api/agents/agents";
import { ApiError } from "@/lib/api/client";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useAdminAuth } from "@/lib/auth/store";
import { useCopilot } from "../store";

const RISK: Record<AgentAction["risk"], BadgeDef> = {
  publish: { label: { ar: "نشر للعملاء", en: "Customer-visible" }, tone: "info" },
  destructive: { label: { ar: "إنهاء أو أرشفة", en: "Destructive" }, tone: "warning" },
  finance: { label: { ar: "مالي", en: "Money" }, tone: "danger" },
  write: { label: { ar: "تعديل سجل منشور", en: "Live record edit" }, tone: "info" },
};

/** Where the proposal came from (`source`). */
const SOURCE: Record<string, BadgeDef> = {
  chat: { label: { ar: "من محادثة", en: "From a chat" }, tone: "neutral" },
  mission: { label: { ar: "مهمة المنظمة", en: "Mission" }, tone: "neutral" },
  cycle: { label: { ar: "دورة مجدولة", en: "Scheduled cycle" }, tone: "neutral" },
  trigger: { label: { ar: "وكيل خلفية", en: "Background agent" }, tone: "neutral" },
  mcp: { label: { ar: "تطبيق ذكاء اصطناعي (MCP)", en: "AI app (MCP)" }, tone: "info" },
};

const OTHER_ADMIN_BADGE: BadgeDef = { label: { ar: "يحتاج مشرفًا آخر", en: "Needs another admin" }, tone: "warning" };

type FieldChange = { before?: unknown; after?: unknown; length?: number };

/** `preview.changes` of a live-record edit (`{field: {before, after}}`), or null. */
function changesOf(preview: Record<string, unknown>): [string, FieldChange][] | null {
  const changes = preview.changes;
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) return null;
  const rows = Object.entries(changes as Record<string, unknown>).filter(
    (entry): entry is [string, FieldChange] => typeof entry[1] === "object" && entry[1] !== null,
  );
  return rows.length ? rows : null;
}

function showValue(value: unknown): string {
  if (value === undefined || value === null || value === "") return "—";
  return typeof value === "string" ? value : JSON.stringify(value);
}

const STATUS: Record<AgentAction["status"], BadgeDef> = {
  proposed: { label: { ar: "بانتظار موافقتك", en: "Waiting for you" }, tone: "warning" },
  awaiting_second: { label: { ar: "بانتظار موافقة ثانية", en: "Needs a second approval" }, tone: "warning" },
  executed: { label: { ar: "تم التنفيذ", en: "Done" }, tone: "success" },
  failed: { label: { ar: "فشل التنفيذ", en: "Failed" }, tone: "danger" },
  rejected: { label: { ar: "مرفوض", en: "Rejected" }, tone: "neutral" },
  expired: { label: { ar: "منتهي الصلاحية", en: "Expired" }, tone: "neutral" },
  superseded: { label: { ar: "استُبدل", en: "Superseded" }, tone: "neutral" },
};

type Bi = { ar: string; en: string };

/** What each gated tool does, in the admin's words (the stored summary is English). */
const TOOL_TITLE: Record<string, Bi> = {
  "iam.propose_policy": { ar: "تعديل سياسة وصول", en: "Change an access policy" },
  "iam.propose_attach": { ar: "منح سياسة لمشرف أو فريق", en: "Grant a policy to an admin or team" },
  "iam.propose_detach": { ar: "سحب سياسة", en: "Remove a policy" },
  "iam.propose_membership": { ar: "تغيير عضوية فريق", en: "Change team membership" },
  "iam.propose_resource_policy": { ar: "سياسة على سجل", en: "Policy on a record" },
  "iam.propose_boundary": { ar: "حد الصلاحيات", en: "Permission boundary" },
  "iam.propose_revoke_sessions": { ar: "تسجيل خروج مشرف من كل الأجهزة", en: "Sign an admin out everywhere" },
  "iam.propose_disable_admin": { ar: "إيقاف حساب مشرف", en: "Suspend an admin" },
  "studio.publish": { ar: "نشر صفحة المنتج", en: "Publish the product page" },
  "catalog.set_status": { ar: "تغيير حالة المنتج", en: "Change the product status" },
  "catalog.bulk_status": { ar: "تغيير حالة عدة منتجات", en: "Change several product statuses" },
  "catalog.soft_delete": { ar: "حذف المنتج (قابل للاسترجاع)", en: "Delete the product (restorable)" },
  "catalog.restore": { ar: "استرجاع منتج محذوف", en: "Restore a deleted product" },
  "live_diploma.waitlist_notify": { ar: "إشعار قائمة الانتظار", en: "Notify the waitlist" },
  "support.reply": { ar: "إرسال رد للعميل", en: "Send a reply to the customer" },
  "support.resolve": { ar: "حل التذكرة وإبلاغ العميل", en: "Resolve the ticket and email the customer" },
  "customers.grant_access": { ar: "منح وصول مجاني", en: "Give free access" },
  "customers.status_set": { ar: "تغيير حالة حساب العميل", en: "Change the customer's account status" },
  "entitlements.extend": { ar: "تمديد وصول العميل", en: "Extend the customer's access" },
  "entitlements.reinstate": { ar: "إعادة وصول موقوف", en: "Reinstate suspended access" },
  "entitlements.suspend": { ar: "إيقاف الوصول مؤقتًا", en: "Suspend the access" },
  "entitlements.revoke": { ar: "إلغاء الوصول نهائيًا", en: "Revoke the access for good" },
  "learning_paths.publish": { ar: "إرسال المسار التعليمي للطالب", en: "Send the learning path to the student" },
  "learning_paths.offer_set": { ar: "البتّ في خصم المسار", en: "Decide the path discount" },
  "certificates.issue": { ar: "إصدار الشهادة للمتعلم", en: "Issue the learner's certificate" },
  "certificates.revoke": { ar: "إلغاء الشهادة", en: "Revoke the certificate" },
  "support.legacy_reply": { ar: "الرد على تذكرة من النظام القديم", en: "Reply to a legacy ticket" },
  "refunds.case_create": { ar: "فتح حالة استرداد", en: "Open a refund case" },
  "refunds.approve": { ar: "الموافقة على الاسترداد ودفعه", en: "Approve and pay the refund" },
  "refunds.reject": { ar: "رفض طلب الاسترداد", en: "Reject the refund request" },
  "orders.cancel": { ar: "إلغاء طلب غير مدفوع", en: "Cancel an unpaid order" },
  "pricing.set_price": { ar: "تغيير سعر المنتج", en: "Change the product price" },
  "pricing.bulk_apply": { ar: "تغيير أسعار عدة منتجات", en: "Change the prices of several products" },
  "pricing.revert_batch": { ar: "التراجع عن تغيير أسعار جماعي", en: "Undo a bulk price change" },
  "promotions.coupon_update": { ar: "تعديل قواعد الكوبون", en: "Change the coupon rules" },
  "promotions.coupon_set_active": { ar: "تشغيل الكوبون أو إيقافه", en: "Switch the coupon on or off" },
  "promotions.coupon_archive": { ar: "أرشفة الكوبون نهائيًا", en: "Archive the coupon for good" },
  "vouchers.issue": { ar: "منح رصيد لعميل", en: "Give a customer store credit" },
  "vouchers.issue_bulk": { ar: "منح رصيد لشريحة عملاء", en: "Give store credit to an audience" },
  "vouchers.revoke": { ar: "إلغاء رصيد القسيمة", en: "Revoke the voucher" },
  "vouchers.set_expiry": { ar: "تغيير انتهاء القسيمة", en: "Change the voucher expiry" },
  "announcements.set_status": { ar: "نشر شريط الإعلانات أو إيقافه", en: "Publish or pause the announcement bar" },
  "announcements.set_window": { ar: "تغيير مواعيد شريط الإعلانات", en: "Change the announcement bar's dates" },
  "subscriptions.plan_set_status": { ar: "تغيير حالة خطة الاشتراك", en: "Change the plan status" },
  "subscriptions.plan_set_discount": { ar: "سعر العرض لخطة الاشتراك", en: "Set the plan's sale price" },
  "subscriptions.cancel": { ar: "إلغاء الاشتراك بنهاية الفترة", en: "Cancel at period end" },
  "subscriptions.resume": { ar: "التراجع عن إلغاء الاشتراك", en: "Undo the scheduled cancellation" },
  "subscriptions.extend": { ar: "منح أيام اشتراك مجانية", en: "Give free subscription days" },
  "subscriptions.revoke": { ar: "إنهاء الاشتراك فورًا وسحب الوصول", en: "End the subscription now and remove access" },
  "consultations.slots_add": { ar: "إضافة مواعيد متاحة للخبير", en: "Add bookable times for an expert" },
  "consultations.slot_move": { ar: "نقل موعد متاح", en: "Move a free slot" },
  "consultations.slot_delete": { ar: "حذف موعد متاح", en: "Remove a free slot" },
  "consultations.reschedule": { ar: "تغيير موعد جلسة استشارة", en: "Move a consultation to another time" },
  "consultations.service_set_live": { ar: "تفعيل خدمة استشارة أو إيقافها", en: "Put a consultation service on or off sale" },
  "consultations.service_set_price": { ar: "تغيير سعر استشارة", en: "Change a consultation's price" },
  "consultations.service_delete": { ar: "حذف خدمة استشارة", en: "Delete a consultation service" },
  "consultations.import_legacy": { ar: "استيراد خبراء واستشارات جديدة من النظام القديم", en: "Import new legacy experts and consultations" },
  "requests.decide": { ar: "قبول طلب مدرب أو رفضه", en: "Approve or decline a trainer application" },
  "affiliates.partner_set_status": { ar: "تغيير حالة المسوّق", en: "Change a marketer's status" },
  "affiliates.partner_commission_rate": { ar: "تغيير نسبة عمولة المسوّق", en: "Change a marketer's commission rate" },
  "affiliates.payout_hold": { ar: "إيقاف مستحقات المسوّق أو استئنافها", en: "Pause or resume a marketer's payouts" },
  "affiliates.attribute": { ar: "تحديد من أحال العميل", en: "Set who referred a customer" },
  "affiliates.commission_decide": { ar: "اعتماد عمولة مبكرًا أو رفضها", en: "Approve a commission early or decline it" },
  "affiliates.payout_run": { ar: "صرف دفعة مستحقات المسوّقين الآن", en: "Run the marketer payout batch now" },
  "affiliates.payout_action": { ar: "تأكيد تحويل بنكي أو إلغاؤه", en: "Confirm or cancel a bank payout" },
  "affiliates.program_update": { ar: "تعديل برنامج المسوّقين", en: "Change the marketer program" },
  "affiliates.referral_program_update": { ar: "تعديل برنامج الإحالة", en: "Change the referral program" },
  "affiliates.reward_grant": { ar: "منح مكافأة إحالة الآن", en: "Grant a referral reward now" },
  "affiliates.legacy_import": { ar: "استيراد المسوّقين من النظام القديم", en: "Import legacy affiliates" },
  "blog.publish": { ar: "نشر مقال في المدونة", en: "Publish a blog post" },
  "blog.unpublish": { ar: "إيقاف نشر مقال", en: "Take a blog post offline" },
  "crm.webinar_campaign": { ar: "إرسال دعوة ندوة لعملاء الشركات", en: "Email a webinar invitation to B2B leads" },
  "scenarios.delete": { ar: "حذف سيناريو من المختبر", en: "Delete a lab scenario" },
};

/** What approving does, in the admin's language (the API's `effect` is the English fallback). */
const TOOL_EFFECT: Record<string, Bi> = {
  "refunds.case_create": {
    ar: "تُفتح حالة استرداد للمراجعة ويُبلَّغ العميل باستلام طلبه. لا يُحوَّل أي مبلغ في هذه الخطوة.",
    en: "Opens a case for review and tells the customer it was received. No money moves.",
  },
  "refunds.approve": {
    ar: "يُعاد المبلغ عبر بوابة الدفع نفسها، ويُسحب الوصول للمنتج بعد تأكيد البوابة، ويُبلَّغ العميل.",
    en: "Refunds through the same gateway; access is revoked once the gateway confirms; the customer is told.",
  },
  "refunds.reject": {
    ar: "يُرفض الطلب ويُبلَّغ العميل بالسبب. لا يُحوَّل أي مبلغ.",
    en: "Rejects the request and tells the customer why. No money moves.",
  },
  "orders.cancel": {
    ar: "يُلغى الطلب غير المدفوع ولا يمكن دفعه بعد ذلك. لا يُبلَّغ العميل.",
    en: "The unpaid order is cancelled and can no longer be paid. The customer is not emailed.",
  },
  "pricing.set_price": {
    ar: "يتغير السعر فورًا في المتجر ويُحفظ السعر السابق في السجل، وتُبلَّغ المنصة القديمة.",
    en: "The storefront price changes at once; the old price stays in the history; the legacy platform is told.",
  },
  "pricing.bulk_apply": {
    ar: "تتغير أسعار المنتجات المعروضة فورًا كدفعة واحدة يمكن التراجع عنها. لا يُطبَّق شيء إن تغيّر أي سعر منذ المعاينة.",
    en: "The listed prices change at once as one batch you can undo. Nothing applies if any price moved since the preview.",
  },
  "pricing.revert_batch": {
    ar: "تعود المنتجات لسعرها قبل الدفعة، إلا ما سُعّر مجددًا بعدها.",
    en: "Products go back to their price before the batch, unless priced again since.",
  },
  "promotions.coupon_set_active": {
    ar: "يصبح الكوبون قابلًا للاستخدام (أو يتوقف) فورًا ضمن تواريخه وحدوده.",
    en: "Customers can use the code (or stop using it) at once, within its dates and limits.",
  },
  "promotions.coupon_archive": {
    ar: "يتوقف الكود فورًا ولا يمكن تشغيله مجددًا، ويبقى سجله محفوظًا.",
    en: "The code stops working at once and can never be switched on again; its history stays.",
  },
  "vouchers.issue": {
    ar: "يُضاف الرصيد لحساب العميل ويُخصم تلقائيًا عند الدفع. لا يُرسل بريد للعميل.",
    en: "The credit is added and spent automatically at checkout. No email is sent.",
  },
  "vouchers.issue_bulk": {
    ar: "يحصل كل عميل في الشريحة على القسيمة. يُعاد عدّ الشريحة عند الموافقة، ولا يُصدر شيء إن تغيّرت. لا يُرسل بريد.",
    en: "Every customer in the audience gets the voucher. The audience is re-counted at approval; nothing is issued if it changed. No email.",
  },
  "vouchers.revoke": {
    ar: "يُلغى الرصيد المتبقي في القسيمة. ما صُرف منها يبقى مصروفًا.",
    en: "The remaining balance is cancelled. Credit already spent stays spent.",
  },
  "subscriptions.plan_set_discount": {
    ar: "يدفع المشتركون الجدد السعر الجديد فقط؛ يحتفظ المشتركون الحاليون بسعرهم.",
    en: "Only new subscribers pay the new price; existing ones keep theirs.",
  },
  "subscriptions.cancel": {
    ar: "يتوقف التجديد ولا يُخصم مجددًا؛ يبقى الوصول حتى نهاية الفترة ويمكن التراجع قبلها. يُحدَّث Stripe.",
    en: "No more renewals or charges; access stays until the period end and can be resumed until then. Stripe is updated.",
  },
  "subscriptions.resume": {
    ar: "يعود التجديد ويُخصم من العميل عند نهاية الفترة. يُحدَّث Stripe.",
    en: "Renewal resumes: the customer is charged at the period end. Stripe is updated.",
  },
  "subscriptions.extend": {
    ar: "تتأخر نهاية الفترة والوصول والخصم القادم بعدد الأيام. لا يُخصم شيء الآن. يُحدَّث Stripe.",
    en: "The period end, access and next charge move later by the days given. Nothing is charged now. Stripe is updated.",
  },
  "subscriptions.revoke": {
    ar: "ينتهي الاشتراك الآن ويُسحب الوصول لدوراته فورًا. لا يُعاد أي مبلغ (الاسترداد عبر المبيعات).",
    en: "Ends now and removes access to the plan's courses at once. No refund (refunds go through Sales).",
  },
  "consultations.slots_add": {
    ar: "يستطيع العملاء حجز هذه المواعيد فورًا، ويصل للخبير بريد واحد بها. المواعيد المتداخلة تُتخطّى.",
    en: "Customers can book these times at once; the expert gets one email listing them. Overlapping times are skipped.",
  },
  "consultations.slot_move": {
    ar: "يرى العملاء الموعد الجديد، ويصل للخبير بريد بالتغيير.",
    en: "Customers see the new time; the expert is emailed.",
  },
  "consultations.slot_delete": {
    ar: "لن يستطيع أحد حجز هذا الموعد، ويصل للخبير بريد بالحذف.",
    en: "Nobody can book this time any more; the expert is emailed.",
  },
  "consultations.reschedule": {
    ar: "يصل بريد بالموعد الجديد إلى الطالب والخبير معًا. لا تغيير في الدفع.",
    en: "The student and the expert are both emailed the new time. No payment change.",
  },
  "consultations.service_set_live": {
    ar: "تظهر الخدمة في المتجر ويمكن حجزها فورًا (أو تختفي؛ الجلسات المحجوزة تبقى).",
    en: "The service goes on sale at once (or off; booked sessions still happen).",
  },
  "consultations.service_set_price": {
    ar: "الحجوزات الجديدة تدفع السعر الجديد؛ الجلسات المدفوعة تبقى بسعرها.",
    en: "New bookings pay the new price; paid sessions keep theirs.",
  },
  "consultations.service_delete": {
    ar: "تُحذف الخدمة، أو تُؤرشف إن كان عليها حجوزات (يبقى سجلها).",
    en: "Deleted, or archived when it has bookings (its history stays).",
  },
  "consultations.import_legacy": {
    ar: "يُضاف الجديد فقط؛ الموجود لا يُعدَّل. الاستشارات المفعّلة في النظام القديم تُتاح للبيع.",
    en: "Only new rows are added; existing ones are untouched. Consultations active in legacy go on sale.",
  },
  "requests.decide": {
    ar: "يُسجَّل القرار في صندوق الطلبات فقط؛ لا يُرسل بريد للمتقدم ولا يُنشأ حساب خبير.",
    en: "Recorded in the inbox only; the applicant is not emailed and no expert account is created.",
  },
  "affiliates.partner_commission_rate": {
    ar: "تسري النسبة الجديدة على المبيعات القادمة فقط؛ العمولات السابقة تبقى كما هي.",
    en: "The new rate applies to future sales only; earlier commissions keep theirs.",
  },
  "affiliates.payout_run": {
    ar: "تُحوَّل أموال حقيقية من Stripe لكل مسوّق مؤهل؛ لا يُدفع لأحد مرتين.",
    en: "Real money leaves Stripe for every eligible marketer; nobody is paid twice.",
  },
  "affiliates.attribute": {
    ar: "تُحسب عمولات طلبات هذا العميل القادمة للمسوّق الجديد.",
    en: "This customer's future orders earn commission for the new partner.",
  },
  "scenarios.delete": {
    ar: "يُحذف السيناريو إن لم يُنشر قط؛ وإن كان منشورًا يُعطَّل فقط ويبقى سجله.",
    en: "Deleted if it was never published; a published scenario is disabled and its history kept.",
  },
  "crm.webinar_campaign": {
    ar: "تُرسل الدعوة بالبريد لكل عميل يحمل الوسم؛ لا يمكن تشغيل نفس الحملة مرة أخرى.",
    en: "Every lead with the tag is emailed; the same campaign id can never run again.",
  },
  "announcements.set_window": {
    ar: "تتغيّر بداية الشريط أو نهايته في مكانه، ويتبع العدّاد التنازلي الموعد الجديد.",
    en: "The bar's start or end moves in place, and its countdown follows the new end.",
  },
  "announcements.set_status": {
    ar: "يظهر الشريط للزوار (أو يختفي) فورًا على الصفحات المحددة.",
    en: "Visitors see (or stop seeing) the bar at once on the chosen pages.",
  },
};

/** Where the `reason` text goes, per tool (the customer reads it on refund decisions). */
const REASON_LABEL: Record<string, Bi> = {
  "customers.grant_access": { ar: "السبب (يُحفظ مع المنحة)", en: "Reason (kept on the grant)" },
  "refunds.case_create": { ar: "سبب الطلب (يُحفظ مع الحالة)", en: "Request reason (kept on the case)" },
  "refunds.approve": { ar: "سبب القرار (يُبلَّغ للعميل)", en: "Decision reason (the customer is told)" },
  "refunds.reject": { ar: "سبب الرفض (يُبلَّغ للعميل)", en: "Rejection reason (the customer is told)" },
  "orders.cancel": { ar: "السبب (في سجل التدقيق)", en: "Reason (kept in the audit log)" },
};
const AUDIT_REASON: Bi = { ar: "السبب (في سجل التدقيق)", en: "Reason (kept in the audit log)" };
for (const tool of ["pricing.set_price", "pricing.bulk_apply", "pricing.revert_batch", "promotions.coupon_update",
  "promotions.coupon_set_active", "promotions.coupon_archive", "vouchers.revoke", "vouchers.set_expiry",
  "announcements.set_status", "announcements.set_window", "subscriptions.plan_set_status", "subscriptions.plan_set_discount",
  "subscriptions.cancel", "subscriptions.resume", "subscriptions.extend", "subscriptions.revoke",
  "consultations.slots_add", "consultations.slot_move", "consultations.slot_delete", "consultations.reschedule",
  "consultations.service_set_live", "consultations.service_set_price", "consultations.service_delete",
  "consultations.import_legacy", "requests.decide", "affiliates.partner_set_status",
  "affiliates.partner_commission_rate", "affiliates.payout_hold", "affiliates.attribute", "affiliates.commission_decide",
  "affiliates.payout_run", "affiliates.payout_action", "affiliates.program_update", "affiliates.referral_program_update",
  "affiliates.reward_grant", "affiliates.legacy_import", "blog.publish", "blog.unpublish",
  "crm.webinar_campaign"]) REASON_LABEL[tool] = AUDIT_REASON;

/** Text the customer will read: shown in full and editable before approving (when the API allows). */
const TEXT_FIELD: Record<string, Bi> = {
  body: { ar: "نص الرد كما سيصل للعميل", en: "The reply as the customer will read it" },
  resolution_summary: { ar: "ملخص الحل (يُرسل للعميل)", en: "Resolution summary (emailed to the customer)" },
  reason: { ar: "السبب", en: "Reason" },
  note: { ar: "ملاحظة القسيمة (للإدارة فقط)", en: "Voucher note (admins only)" },
};

/** Labels of the preview fields worth showing; anything else stays in "Preview details". */
const FACT_LABEL: Record<string, Bi> = {
  admin: { ar: "المشرف", en: "Admin" },
  policy: { ar: "السياسة", en: "Policy" },
  team: { ar: "الفريق", en: "Team" },
  resource: { ar: "السجل", en: "Record" },
  resource_scope: { ar: "نطاق السجلات", en: "Record scope" },
  subject_type: { ar: "يُطبق على", en: "Applies to" },
  active_sessions: { ar: "الجلسات النشطة", en: "Active sessions" },
  boundary_before: { ar: "الحد قبل", en: "Boundary before" },
  boundary_after: { ar: "الحد بعد", en: "Boundary after" },
  ticket: { ar: "التذكرة", en: "Ticket" },
  subject: { ar: "الموضوع", en: "Subject" },
  customer: { ar: "العميل", en: "Customer" },
  product: { ar: "المنتج", en: "Product" },
  type: { ar: "النوع", en: "Type" },
  title: { ar: "العنوان", en: "Title" },
  name: { ar: "الاسم", en: "Name" },
  from: { ar: "من", en: "From" },
  to: { ar: "إلى", en: "To" },
  status: { ar: "الحالة", en: "Status" },
  status_after: { ar: "الحالة بعد الرد", en: "Status after" },
  resolution_type: { ar: "نوع الحل", en: "Resolution" },
  product_status: { ar: "حالة المنتج", en: "Product status" },
  count: { ar: "العدد", en: "Count" },
  next_version_no: { ar: "رقم النسخة الجديدة", en: "New version" },
  words: { ar: "عدد الكلمات", en: "Words" },
  note: { ar: "ملاحظة", en: "Note" },
  amount: { ar: "المبلغ", en: "Amount" },
  code: { ar: "الكود", en: "Code" },
  discount: { ar: "الخصم", en: "Discount" },
  applies_to: { ar: "ينطبق على", en: "Applies to" },
  window: { ar: "الفترة", en: "Window" },
  active: { ar: "مفعّل", en: "Active" },
  used: { ar: "مرات الاستخدام", en: "Times used" },
  change: { ar: "نسبة التغيير", en: "Change" },
  compare_at: { ar: "السعر قبل الخصم", en: "Was price" },
  operation: { ar: "العملية", en: "Operation" },
  selected: { ar: "المنتجات المختارة", en: "Products selected" },
  will_change: { ar: "سيتغير سعرها", en: "Will change" },
  total_credit: { ar: "إجمالي الرصيد", en: "Total credit" },
  balance: { ar: "الرصيد المتبقي", en: "Balance" },
  loses: { ar: "الرصيد الذي سيُلغى", en: "Credit cancelled" },
  expires_at: { ar: "ينتهي في", en: "Expires" },
  starts_at: { ar: "يبدأ في", en: "Starts" },
  ends_at: { ar: "ينتهي في", en: "Ends" },
  countdowns_moved: { ar: "عدّادات تتبع الموعد الجديد", en: "Countdowns moved" },
  audience: { ar: "الجمهور", en: "Audience" },
  plan: { ar: "الخطة", en: "Plan" },
  interval: { ar: "دورة الفوترة", en: "Billing" },
  price: { ar: "السعر", en: "Price" },
  sale_price: { ar: "سعر العرض الحالي", en: "Current sale price" },
  period_end: { ar: "نهاية الفترة", en: "Period ends" },
  auto_renew: { ar: "تجديد تلقائي", en: "Auto-renew" },
  cancel_at_period_end: { ar: "مُلغى بنهاية الفترة", en: "Cancels at period end" },
  billing: { ar: "الفوترة", en: "Billing" },
  days: { ar: "الأيام المجانية", en: "Free days" },
  new_period_end: { ar: "نهاية الفترة الجديدة", en: "New period end" },
  has_active_subscribers: { ar: "لديها مشتركون نشطون", en: "Has active subscribers" },
  label: { ar: "نص العرض", en: "Offer label" },
  consultation: { ar: "الاستشارة", en: "Consultation" },
  expert: { ar: "الخبير", en: "Expert" },
  service: { ar: "الخدمة", en: "Service" },
  applicant: { ar: "المتقدم", en: "Applicant" },
  specialization: { ar: "التخصص", en: "Specialization" },
  when: { ar: "الموعد الحالي", en: "Current time" },
  ends: { ar: "ينتهي", en: "Ends" },
  slot: { ar: "الموعد", en: "Slot" },
  duration_minutes: { ar: "المدة (دقيقة)", en: "Length (min)" },
  session_minutes: { ar: "مدة الجلسة (دقيقة)", en: "Session length (min)" },
  live: { ar: "متاحة للبيع", en: "On sale" },
  bookings: { ar: "الحجوزات", en: "Bookings" },
  free_slots: { ar: "مواعيد متاحة قادمة", en: "Free future slots" },
  will_add: { ar: "مواعيد ستُضاف", en: "Slots to add" },
  first: { ar: "أول موعد", en: "First" },
  last: { ar: "آخر موعد", en: "Last" },
  timezone: { ar: "المنطقة الزمنية", en: "Timezone" },
  experts_to_add: { ar: "خبراء جدد", en: "New experts" },
  services_to_add: { ar: "استشارات جديدة", en: "New consultations" },
  legacy_experts: { ar: "خبراء النظام القديم", en: "Legacy experts" },
  legacy_services: { ar: "استشارات النظام القديم", en: "Legacy consultations" },
  requested: { ar: "المبلغ المطلوب", en: "Requested" },
  remaining: { ar: "المتبقي القابل للاسترداد", en: "Refundable left" },
  partial: { ar: "استرداد جزئي", en: "Partial refund" },
  currency: { ar: "العملة", en: "Currency" },
  provider: { ar: "بوابة الدفع", en: "Provider" },
  order_ref: { ar: "الطلب", en: "Order" },
  payment_status: { ar: "حالة الدفع", en: "Payment status" },
  eligible_now: { ar: "مؤهل الآن", en: "Eligible now" },
  customer_reason: { ar: "سبب العميل", en: "Customer's reason" },
  partner: { ar: "المسوّق", en: "Marketer" },
  kind: { ar: "النوع", en: "Kind" },
  commission_rate: { ar: "نسبة العمولة", en: "Commission rate" },
  rate: { ar: "النسبة", en: "Rate" },
  payout_hold: { ar: "المستحقات موقوفة", en: "Payouts paused" },
  payout_method: { ar: "طريقة الدفع", en: "Payout method" },
  customers: { ar: "العملاء", en: "Customers" },
  paying_customers: { ar: "عملاء دفعوا", en: "Paying customers" },
  paid_orders: { ar: "طلبات مدفوعة", en: "Paid orders" },
  revenue: { ar: "الإيراد", en: "Revenue" },
  commission_pending: { ar: "عمولة معلّقة", en: "Commission pending" },
  commission_approved: { ar: "عمولة معتمدة", en: "Commission approved" },
  commission_paid: { ar: "عمولة مدفوعة", en: "Commission paid" },
  approved_balance: { ar: "إجمالي المعتمد", en: "Approved balance" },
  minimum_payout: { ar: "الحد الأدنى للصرف", en: "Minimum payout" },
  action: { ar: "الإجراء", en: "Action" },
  slug: { ar: "الرابط", en: "Slug" },
  reading_minutes: { ar: "دقائق القراءة", en: "Reading minutes" },
  emails: { ar: "رسائل للمشتركين", en: "Subscriber emails" },
  audience_tag: { ar: "وسم الجمهور", en: "Audience tag" },
  excluded: { ar: "مستبعد", en: "Excluded" },
  link: { ar: "رابط الندوة", en: "Webinar link" },
  would: { ar: "ما سيحدث للسيناريو", en: "Scenario will be" },
  effect: { ar: "ما سيحدث", en: "What happens" },
  reason: { ar: "السبب", en: "Reason" },
  warning: { ar: "تنبيه", en: "Warning" },
};

const STATUS_WORD: Record<string, Bi> = {
  draft: { ar: "مسودة", en: "Draft" },
  published: { ar: "منشور", en: "Published" },
  unpublished: { ar: "غير منشور", en: "Unpublished" },
  archived: { ar: "مؤرشف", en: "Archived" },
  deleted: { ar: "محذوف", en: "Deleted" },
  NEW: { ar: "جديدة", en: "New" },
  OPEN: { ar: "مفتوحة", en: "Open" },
  IN_PROGRESS: { ar: "قيد المعالجة", en: "In progress" },
  WAITING_FOR_CUSTOMER: { ar: "بانتظار العميل", en: "Waiting for customer" },
  ON_HOLD: { ar: "معلّقة", en: "On hold" },
  REOPENED: { ar: "أعيد فتحها", en: "Reopened" },
  RESOLVED: { ar: "محلولة", en: "Resolved" },
  CLOSED: { ar: "مغلقة", en: "Closed" },
  SOLVED: { ar: "تم الحل", en: "Solved" },
  WORKAROUND: { ar: "حل بديل", en: "Workaround" },
  COURSE_ACCESS_RESTORED: { ar: "استعادة الوصول", en: "Access restored" },
  REFUND_PROCESSED: { ar: "تم الاسترداد", en: "Refund processed" },
  DUPLICATE: { ar: "مكررة", en: "Duplicate" },
  NOT_REPRODUCIBLE: { ar: "لم تتكرر المشكلة", en: "Not reproducible" },
  OTHER: { ar: "أخرى", en: "Other" },
  created: { ar: "أُنشئ", en: "Created" },
  pending_payment: { ar: "بانتظار الدفع", en: "Awaiting payment" },
  stripe: { ar: "Stripe", en: "Stripe" },
  course: { ar: "دورة", en: "Course" },
  diploma: { ar: "دبلومة", en: "Diploma" },
  package: { ar: "باقة", en: "Package" },
  bundle: { ar: "حزمة", en: "Bundle" },
  subscription: { ar: "اشتراك", en: "Subscription" },
  consultation: { ar: "استشارة", en: "Consultation" },
  tamara: { ar: "تمارا", en: "Tamara" },
  active: { ar: "نشط", en: "Active" },
  paused: { ar: "متوقف", en: "Paused" },
  on: { ar: "مفعّل", en: "On" },
  off: { ar: "متوقف", en: "Off" },
  never: { ar: "لا ينتهي", en: "Never" },
  all: { ar: "الجميع", en: "Everyone" },
  guest: { ar: "الزوار", en: "Guests" },
  signed_in: { ar: "المسجّلون", en: "Signed-in" },
  exhausted: { ar: "مستنفدة", en: "Used up" },
  expired: { ar: "منتهية", en: "Expired" },
  revoked: { ar: "ملغاة", en: "Revoked" },
  past_due: { ar: "متأخر الدفع", en: "Past due" },
  canceled: { ar: "مُلغى", en: "Canceled" },
  pending: { ar: "معلّق", en: "Pending" },
  month: { ar: "شهري", en: "Monthly" },
  year: { ar: "سنوي", en: "Yearly" },
  awaiting_approval: { ar: "بانتظار موافقة الخبير", en: "Awaiting expert approval" },
  confirmed: { ar: "مؤكد", en: "Confirmed" },
  in_progress: { ar: "جارية", en: "In progress" },
  completed: { ar: "مكتملة", en: "Completed" },
  rejected: { ar: "مرفوضة", en: "Rejected" },
  no_show_customer: { ar: "لم يحضر العميل", en: "Customer no-show" },
  no_show_expert: { ar: "لم يحضر الخبير", en: "Expert no-show" },
  refund_pending: { ar: "بانتظار الاسترداد", en: "Refund pending" },
  new: { ar: "جديد", en: "New" },
  in_review: { ar: "قيد المراجعة", en: "In review" },
  approved: { ar: "مقبول", en: "Approved" },
  declined: { ar: "مرفوض", en: "Declined" },
  suspended: { ar: "موقوف", en: "Suspended" },
  marketer: { ar: "مسوّق", en: "Marketer" },
  student: { ar: "عميل يُحيل", en: "Referring customer" },
  connect: { ar: "Stripe Connect", en: "Stripe Connect" },
  global: { ar: "تحويل بنكي", en: "Bank payout" },
  approve: { ar: "اعتماد", en: "Approve" },
  decline: { ar: "رفض", en: "Decline" },
  confirm: { ar: "تأكيد", en: "Confirm" },
  cancel: { ar: "إلغاء", en: "Cancel" },
  delete: { ar: "يُحذف", en: "Deleted" },
  disable: { ar: "يُعطَّل", en: "Disabled" },
};

/** The labelled scalar facts of a dry-run preview, in a fixed order, values in the admin's language. */
function facts(preview: Record<string, unknown>, t: (ar: string, en: string) => string, skip: string[] = []): [string, string][] {
  return Object.keys(FACT_LABEL)
    .filter((key) => !skip.includes(key) && key in preview && (typeof preview[key] !== "object" || preview[key] === null))
    .map((key) => {
      const value = preview[key];
      const word = typeof value === "string" ? STATUS_WORD[value] : undefined;
      const text = value === null || value === undefined ? "—"
        : typeof value === "boolean" ? t(value ? "نعم" : "لا", value ? "Yes" : "No")
        : word ? t(word.ar, word.en) : String(value);
      return [t(FACT_LABEL[key].ar, FACT_LABEL[key].en), text];
    });
}

function nested(preview: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(preview).filter(([key, value]) =>
    key !== "warnings" && key !== "changes" && typeof value === "object" && value !== null));
}

/**
 * One proposed action: what the agent prepared (the dry-run preview) and the admin's decision.
 * Approving re-runs the dry run on the server; if the record changed meanwhile, the card shows the
 * new preview and asks for approval again — nothing runs on a stale preview.
 */
export function ProposalCard({ action, compact = false }: { action: AgentAction; compact?: boolean }) {
  const t = useT();
  const queryClient = useQueryClient();
  const updateAction = useCopilot((state) => state.updateAction);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const preview = (action.preview ?? {}) as Record<string, unknown>;
  const input = (action.input ?? {}) as Record<string, unknown>;
  // Rows created before four-eyes folded the first approver's edits into input/preview carry them
  // only in first_edits. Show those values, not the stale original input, until they are merged.
  const firstEdits = (action.first_edits ?? {}) as Record<string, unknown>;
  const firstEditsAreFolded = Object.keys(firstEdits).length > 0
    && Object.entries(firstEdits).every(([key, value]) => Object.is(input[key], value));
  const effectiveInput = { ...input, ...(firstEditsAreFolded ? {} : firstEdits) };
  // Long customer-facing text gets its own block (editable while the proposal is open).
  const textFields = Object.keys(TEXT_FIELD).filter((key) => typeof (preview[key] ?? effectiveInput[key]) === "string");
  const fieldLabel = (key: string) => (key === "reason" && REASON_LABEL[action.tool]) || TEXT_FIELD[key];
  // A refund amount the admin may lower (minor units in the API, shown in major units here).
  const amountMinor = typeof effectiveInput.amount_minor === "number" ? effectiveInput.amount_minor : null;
  // Four-eyes: a large finance proposal approved once waits for a DIFFERENT admin.
  const me = useAdminAuth((state) => state.admin?.admin_user_id);
  const awaitingSecond = action.status === "awaiting_second";
  const iApprovedFirst = awaitingSecond && !!me && action.first_approved_by === me;
  const canEditAmount = action.status === "proposed" && (action.editable ?? []).includes("amount_minor");
  const [amount, setAmount] = useState<string>("");
  const isVoucher = action.tool.startsWith("vouchers.");
  const editable = new Set(action.editable ?? []);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const details = nested(preview);
  const effect = TOOL_EFFECT[action.tool];
  const shown = facts(effect ? { ...preview, effect: t(effect.ar, effect.en) } : preview, t, textFields);
  const warnings = Array.isArray(preview.warnings) ? (preview.warnings as unknown[]).map(String) : [];
  const toolTitle = TOOL_TITLE[action.tool];
  const open = action.status === "proposed" || awaitingSecond;
  // Access changes: two approvers when destructive or widening, and never the admin it affects.
  const isIam = action.tool.startsWith("iam.");
  const affects = Array.isArray(preview.affects_admins) ? (preview.affects_admins as unknown[]).map(String) : [];
  const affectsMe = isIam && !!me && affects.some((id) => id.toLowerCase() === me.toLowerCase());
  const needsTwo = isIam && (action.risk === "destructive" || preview.widens_access !== false);
  // SEC-14: asked for through an AI app over /admin/mcp; the admin who asked cannot approve it. The list does not
  // say who asked yet (`admin_id` when the API sends it), so a 403 on approve also marks it.
  const requiresOther = Boolean(action.requires_other_admin);
  const requester = (action as AgentAction & { admin_id?: string | null }).admin_id ?? null;
  const [refusedForMe, setRefusedForMe] = useState(false);
  const iRequested = requiresOther && (refusedForMe || (!!me && !!requester && requester.toLowerCase() === me.toLowerCase()));
  const changes = changesOf(preview);
  const viaClient = typeof preview.client === "string" && preview.client ? preview.client : null;

  const settle = (next: AgentAction) => {
    updateAction(next);
    // An executed proposal changed a record the page behind the chat may show (a bar's status, a
    // coupon's dates): refresh every query on screen, not only the agent's own.
    void queryClient.invalidateQueries(next.status === "executed" ? undefined : { queryKey: agentKeys.all });
  };
  const errorText = (error: unknown) =>
    error instanceof ApiError && typeof error.details.detail === "string" ? error.details.detail : t("تعذر تنفيذ الطلب", "The request failed");

  const approve = useMutation({
    mutationFn: () => {
      const edits: Record<string, unknown> = Object.fromEntries(
        Object.entries(texts).filter(([key, value]) => value.trim() && value !== input[key]),
      );
      const minor = amountEdit();
      if (minor !== null) edits.amount_minor = minor;
      return approveAgentAction(action.action_id, edits);
    },
    onSuccess: (decision) => {
      settle(decision.action);
      if (decision.status === "executed") toast.success(t("تم التنفيذ", "Done"), action.summary);
      else if (decision.status === "awaiting_second")
        toast.success(t("سُجّلت موافقتك", "Your approval is recorded"), t("مبلغ كبير: يلزم أن يوافق مسؤول آخر لتنفيذه.", "A large amount: another admin must approve it before it runs."));
      else if (decision.status === "changed")
        toast.error(t("تغيّر السجل منذ المعاينة", "The record changed since the preview"), t("راجع المعاينة الجديدة ثم وافق مجددًا.", "Review the new preview and approve again."));
      else toast.error(t("فشل التنفيذ", "The action failed"), String((decision.action.result as Record<string, unknown> | null)?.error ? JSON.stringify((decision.action.result as Record<string, unknown>).error) : ""));
    },
    onError: (error) => {
      if (requiresOther && error instanceof ApiError && error.status === 403) setRefusedForMe(true);
      toast.error(t("لم تتم الموافقة", "Not approved"), errorText(error));
    },
  });
  const reject = useMutation({
    mutationFn: () => rejectAgentAction(action.action_id, { reason: reason.trim() || null }),
    onSuccess: (decision) => {
      setRejecting(false);
      settle(decision.action);
    },
    onError: (error) => toast.error(t("تعذر الرفض", "Could not reject"), errorText(error)),
  });
  const pending = approve.isPending || reject.isPending;

  function amountEdit(): number | null {
    if (!amount.trim()) return null;
    const minor = Math.round(Number(amount) * 100);
    return Number.isFinite(minor) && minor > 0 && minor !== amountMinor ? minor : null;
  }
  const amountInvalid = amount.trim() !== "" && !(Number(amount) > 0);
  const edited = amountEdit() !== null || Object.entries(texts).some(([key, value]) => value !== String(input[key] ?? ""));

  return (
    <article className={`ma-agent-proposal ma-agent-proposal--${action.risk}`} aria-label={t("إجراء مقترح", "Proposed action")}>
      <header className="ma-agent-proposal__head">
        <Icon name={action.risk === "finance" ? "card" : action.risk === "destructive" ? "alert" : "send"} />
        <div className="ma-agent-proposal__title">
          <strong>{toolTitle ? t(toolTitle.ar, toolTitle.en) : action.summary}</strong>
          <span className="ma-agent-proposal__tool" dir="ltr">{action.tool}</span>
        </div>
        <span className="ma-agent-proposal__badges">
          <Badge def={RISK[action.risk] ?? { label: { ar: action.risk, en: action.risk }, tone: "neutral" }} />
          <Badge def={STATUS[action.status]} />
          {action.source ? <Badge def={SOURCE[action.source] ?? { label: { ar: action.source, en: action.source }, tone: "neutral" }} /> : null}
          {requiresOther && open ? <Badge def={OTHER_ADMIN_BADGE} /> : null}
          {needsTwo && action.status === "proposed" ? (
            <Badge def={{ label: { ar: "يحتاج موافقتين", en: "Needs 2 approvers" }, tone: "warning" }} />
          ) : null}
        </span>
      </header>
      {isIam ? <IamChange preview={preview} affectsMe={affectsMe && open} /> : null}
      {requiresOther && open ? (
        <p className="ma-agent-proposal__note">
          {iRequested
            ? t("طلبتَ هذا عبر تطبيق ذكاء اصطناعي، فيجب أن يعتمده مشرف آخر.", "You asked for this through an AI app, so another admin must approve it.")
            : t("طُلب عبر تطبيق ذكاء اصطناعي (MCP)؛ لا يعتمده إلا مشرف غير من طلبه.", "Requested through an AI app (MCP); only an admin other than the requester can approve it.")}
          {viaClient ? <> · <bdi>{viaClient}</bdi></> : null}
        </p>
      ) : null}
      {changes ? (
        <div className="ma-agent-proposal__text">
          <span className="ma-agent-proposal__text-label">{t("ما سيتغير", "What changes")}</span>
          <table className="ma-table" style={{ width: "100%" }}>
            <thead>
              <tr>
                <th scope="col">{t("الحقل", "Field")}</th>
                <th scope="col">{t("قبل", "Before")}</th>
                <th scope="col">{t("بعد", "After")}</th>
              </tr>
            </thead>
            <tbody>
              {changes.map(([field, change]) => (
                <tr key={field}>
                  <td dir="ltr">{field}</td>
                  <td dir="auto" style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                    <del>{showValue(change.before)}</del>
                  </td>
                  <td dir="auto" style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                    <ins>{showValue(change.after)}</ins>
                    {typeof change.length === "number" ? <span className="ma-cell-sub"> ({change.length})</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {shown.length ? (
        <dl className="ma-agent-proposal__facts">
          {shown.map(([key, value]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>
                <bdi>{value}</bdi>
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {open && Object.keys(firstEdits).length ? (
        <div className="ma-agent-proposal__text">
          <span className="ma-agent-proposal__text-label">
            {t("تعديلات الموافق الأول", "First approver's edits")}
          </span>
          <dl className="ma-agent-proposal__facts">
            {Object.entries(firstEdits).map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd><bdi>{typeof value === "string" ? value : JSON.stringify(value)}</bdi></dd>
              </div>
            ))}
          </dl>
          <p className="ma-agent-proposal__note">
            {t("راجع هذه القيم المعدّلة قبل الموافقة.", "Review these edited values before approving.")}
          </p>
        </div>
      ) : null}
      {textFields.map((key) => {
        const original = String(effectiveInput[key] ?? preview[key] ?? "");
        const value = texts[key] ?? original;
        const canEdit = open && editable.has(key);
        return (
          <div className="ma-agent-proposal__text" key={key}>
            <span className="ma-agent-proposal__text-label">
              {t(fieldLabel(key).ar, fieldLabel(key).en)}
              {canEdit && value !== original ? <em> · {t("معدّل", "edited")}</em> : null}
            </span>
            {canEdit ? (
              <textarea
                className="ma-input ma-agent-proposal__textarea"
                dir="auto"
                rows={Math.min(12, Math.max(3, value.split("\n").length + 1))}
                value={value}
                maxLength={5000}
                onChange={(event) => setTexts((current) => ({ ...current, [key]: event.target.value }))}
                aria-label={t(fieldLabel(key).ar, fieldLabel(key).en)}
              />
            ) : (
              <p className="ma-agent-proposal__quote" dir="auto">{value}</p>
            )}
          </div>
        );
      })}

      {canEditAmount && amountMinor !== null ? (
        <label className="ma-agent-proposal__amount">
          <span className="ma-agent-proposal__text-label">
            {isVoucher
              ? t("قيمة الرصيد (يمكنك تعديلها)", "Credit amount (you may change it)")
              : t("المبلغ المسترد (يمكنك تخفيضه)", "Refund amount (you may lower it)")}
            {amountEdit() !== null ? <em> · {t("معدّل", "edited")}</em> : null}
          </span>
          <span className="ma-agent-proposal__amount-row">
            <input
              className="ma-input"
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              dir="ltr"
              value={amount || (amountMinor / 100).toFixed(2)}
              onChange={(event) => setAmount(event.target.value)}
              aria-invalid={amountInvalid}
              aria-label={isVoucher ? t("قيمة الرصيد", "Credit amount") : t("المبلغ المسترد", "Refund amount")}
            />
            <bdi>{typeof preview.currency === "string" ? preview.currency : String(preview.amount ?? "").split(" ").pop()}</bdi>
          </span>
        </label>
      ) : null}

      {warnings.length ? (
        <ul className="ma-agent-proposal__warnings">
          {warnings.map((warning) => (
            <li key={warning}>
              <Icon name="alert" /> <span dir="auto">{warning}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {Object.keys(details).length && !compact ? (
        <details className="ma-agent-proposal__more">
          <summary>{t("تفاصيل المعاينة", "Preview details")}</summary>
          <pre dir="ltr">{JSON.stringify(details, null, 2)}</pre>
        </details>
      ) : null}

      {action.reason ? (
        <p className="ma-agent-proposal__note">
          {t("السبب:", "Reason:")} {action.reason}
        </p>
      ) : null}

      {open ? (
        rejecting ? (
          <div className="ma-agent-proposal__reject">
            <input
              className="ma-input"
              value={reason}
              maxLength={1000}
              placeholder={t("لماذا ترفض؟ (يراه الوكيل)", "Why? (the agent sees this)")}
              onChange={(event) => setReason(event.target.value)}
              aria-label={t("سبب الرفض", "Reason for rejecting")}
            />
            <Button kind="ghost" sm label={t("إلغاء", "Cancel")} onClick={() => setRejecting(false)} disabled={pending} />
            <Button kind="danger" sm label={t("رفض", "Reject")} onClick={() => reject.mutate()} disabled={pending} aria-busy={reject.isPending} />
          </div>
        ) : (
          <footer className="ma-agent-proposal__actions">
            {awaitingSecond ? (
              <span className="ma-agent-proposal__expiry" role="status">
                <Icon name="users" />{" "}
                {iApprovedFirst
                  ? t("وافقتَ عليه؛ بانتظار مسؤول آخر (١ من ٢)", "You approved; waiting for another admin (1 of 2)")
                  : t("موافقة أولى مسجّلة؛ موافقتك تنفّذه (٢ من ٢)", "First approval recorded; yours runs it (2 of 2)")}
                {action.first_approved_at ? ` · ${formatDateTime(action.first_approved_at)}` : ""}
              </span>
            ) : (
              <span className="ma-agent-proposal__expiry">
                {t("صالح حتى", "Valid until")} {formatDateTime(action.expires_at)}
              </span>
            )}
            <Button kind="ghost" sm label={t("رفض", "Reject")} onClick={() => setRejecting(true)} disabled={pending} />
            <Button
              kind="primary"
              sm
              icon="check"
              label={edited
                ? t("موافقة على النسخة المعدّلة", "Approve the edited version")
                : action.tool === "support.reply" ? t("موافقة وإرسال", "Approve & send")
                : action.tool === "refunds.approve" ? t("موافقة ودفع الاسترداد", "Approve & pay the refund")
                : t("موافقة وتنفيذ", "Approve & run")}
              onClick={() => approve.mutate()}
              disabled={pending || amountInvalid || iApprovedFirst || iRequested}
              title={iApprovedFirst || iRequested ? t("يلزم مسؤول آخر", "Another admin must approve") : undefined}
              aria-busy={approve.isPending}
            />
          </footer>
        )
      ) : action.decided_at ? (
        <p className="ma-agent-proposal__note">
          {formatDateTime(action.decided_at)}
        </p>
      ) : null}
    </article>
  );
}

/** What an access (IAM) proposal changes: scopes, rules, who it reaches and the simulator diff. */
function IamChange({ preview, affectsMe }: { preview: Record<string, unknown>; affectsMe: boolean }) {
  const t = useT();
  const list = (key: string) => (Array.isArray(preview[key]) ? (preview[key] as unknown[]) : []);
  const added = list("scopes_added").map(String);
  const removed = list("scopes_removed").map(String);
  const after = list("statements_after") as { effect?: string; actions?: string[]; conditions?: Record<string, unknown>; principals?: string[] }[];
  const changes = list("access_changes") as { admin_user_id?: string; action?: string; before?: string; after?: string }[];
  const affects = list("affects_admins");
  return (
    <div className="ma-agent-proposal__text">
      {affectsMe ? (
        <p className="ma-agent-proposal__quote">
          {t("هذا التغيير يمس صلاحياتك؛ يجب أن يعتمده مشرف آخر.", "This change affects your own access; another admin must approve it.")}
        </p>
      ) : null}
      <span className="ma-agent-proposal__text-label">
        {preview.widens_access === false
          ? t("يقلّص الوصول", "Narrows access")
          : t("يوسّع الوصول", "Widens access")}
        {affects.length ? ` · ${t(`يمس ${affects.length} مشرف`, `Affects ${affects.length} admin(s)`)}` : ""}
      </span>
      {added.length ? <p dir="ltr">+ {added.join(", ")}</p> : null}
      {removed.length ? <p dir="ltr">− {removed.join(", ")}</p> : null}
      {after.length ? (
        <ul dir="ltr">
          {after.map((statement, index) => (
            <li key={index}>
              {(statement.effect ?? "").toUpperCase()} {(statement.actions ?? []).join(", ")}
              {statement.principals?.length ? ` → ${statement.principals.join(", ")}` : ""}
              {statement.conditions && Object.keys(statement.conditions).length ? ` if ${JSON.stringify(statement.conditions)}` : ""}
            </li>
          ))}
        </ul>
      ) : null}
      {changes.length ? (
        <>
          <span className="ma-agent-proposal__text-label">{t("ما سيتغير (المحاكي)", "What changes (simulator)")}</span>
          <ul dir="ltr">
            {changes.map((change, index) => (
              <li key={index}>
                {change.action}: {change.before} → {change.after}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
