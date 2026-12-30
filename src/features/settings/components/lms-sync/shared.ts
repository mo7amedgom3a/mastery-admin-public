import type { BadgeDef } from "@/components/ui/kit";
import { apiDate } from "@/lib/dates";
import type { LmsSyncKey, LmsSyncStatus, LmsSyncWorkflow } from "@/lib/api";
import type { Label } from "@/config/navigation";

const label = (ar: string, en: string): Label => ({ ar, en });

export const WORKFLOW_TEXT: Record<LmsSyncKey, { title: Label; what: Label }> = {
  catalog: {
    title: label("الكتالوج وطلبات المدربين", "Catalog and trainer requests"),
    what: label("الدورات والدبلومات والحزم والدروس والمدربون وأرقام الجوال وطلبات المدربين.",
      "Courses, diplomas, packages, lessons, trainers, phone numbers and trainer requests."),
  },
  learners: {
    title: label("المتعلمون والشهادات", "Learners and certificates"),
    what: label("الحسابات الجديدة والالتحاقات والتقدم والاختبارات والشهادات.",
      "New accounts, enrollments, progress, quizzes and certificates."),
  },
  delivery: {
    title: label("إرسال التغييرات إلى LMS", "Changes sent to the LMS"),
    what: label("تمديد الوصول وإلغاؤه، وإعادة محاولة الالتحاقات وأسماء الشهادات التي فشلت.",
      "Access extensions and removals, and retries of failed enrollments and certificate names."),
  },
  certificate_notices: {
    title: label("إشعارات الشهادات الجاهزة", "Certificate ready notices"),
    what: label("بريد وإشعار لكل متعلم أصبحت شهادته جاهزة.", "An email and a notification when a learner's certificate is ready."),
  },
};

export const DIRECTION_BADGE: Record<LmsSyncWorkflow["direction"], BadgeDef> = {
  lms_to_b2c: { label: label("من LMS إلى الموقع", "LMS to site"), tone: "info" },
  b2c_to_lms: { label: label("من الموقع إلى LMS", "Site to LMS"), tone: "info" },
  internal: { label: label("داخل الموقع", "On the site"), tone: "neutral" },
};

export const RUN_BADGE: Record<LmsSyncStatus, BadgeDef> = {
  running: { label: label("قيد التنفيذ", "Running"), tone: "info" },
  completed: { label: label("اكتمل", "Completed"), tone: "success" },
  failed: { label: label("فشل", "Failed"), tone: "danger" },
  canceled: { label: label("أُلغي", "Canceled"), tone: "neutral" },
  terminated: { label: label("أُوقف", "Terminated"), tone: "danger" },
  continued_as_new: { label: label("استُكمل", "Continued"), tone: "neutral" },
  timed_out: { label: label("انتهت المهلة", "Timed out"), tone: "danger" },
  unknown: { label: label("غير معروف", "Unknown"), tone: "neutral" },
};

/** One state per workflow. Off, unscheduled and late come before the last run's own result. */
export function workflowHealth(item: LmsSyncWorkflow, answered: boolean): BadgeDef {
  if (!item.enabled) return { label: label("متوقف من الإعدادات", "Switched off"), tone: "warning" };
  if (!answered) return { label: label("الحالة غير متاحة", "Status unavailable"), tone: "neutral" };
  if (!item.schedule) return { label: label("بلا جدولة", "No schedule"), tone: "danger" };
  if (item.schedule.paused) return { label: label("الجدولة متوقفة", "Schedule paused"), tone: "warning" };
  const [last] = item.runs;
  if (!last) return { label: label("لم يعمل بعد", "Not run yet"), tone: "neutral" };
  const every = item.schedule.every_minutes;
  if (every && last.started_at && last.status !== "running"
    && Date.now() - apiDate(last.started_at).getTime() > 3 * every * 60_000) {
    return { label: label("متأخر", "Late"), tone: "danger" };
  }
  return last.status === "completed" ? { label: label("يعمل", "Working"), tone: "success" } : RUN_BADGE[last.status];
}

export const RESOURCE_LABEL: Record<string, Label> = {
  course: label("الدورات", "Courses"),
  diploma: label("الدبلومات", "Diplomas"),
  live_diploma: label("الدبلومات المباشرة", "Live diplomas"),
  package: label("الحزم", "Packages"),
  curriculum: label("الحزم", "Packages"),
  consultation: label("الاستشارات", "Consultations"),
  trainers: label("المدربون", "Trainers"),
  lesson_files: label("ملفات الدروس", "Lesson files"),
  trainer_requests: label("طلبات المدربين", "Trainer requests"),
  customers: label("حسابات المتعلمين", "Learner accounts"),
  enrollments: label("الالتحاقات", "Enrollments"),
  progress: label("تقدم المتعلمين", "Learner progress"),
  quiz_attempts: label("محاولات الاختبارات", "Quiz attempts"),
  certificates: label("شهادات LMS", "LMS certificates"),
  lms_changes: label("التغييرات المرسلة إلى LMS", "Changes sent to the LMS"),
};

export const STEP_LABEL: Record<string, Label> = {
  sync_legacy_inbound: label("قراءة الكتالوج من LMS", "Read the catalog from the LMS"),
  plan_legacy_sweep: label("تحديد ما يُرسل إلى LMS", "Plan what goes to the LMS"),
  push_legacy_product: label("إرسال منتج إلى LMS", "Send a product to the LMS"),
  fill_legacy_customer_phones: label("استكمال أرقام الجوال", "Fill in phone numbers"),
  sync_legacy_trainer_applications: label("طلبات المدربين", "Trainer requests"),
  copy_legacy_learner_tables: label("نسخ بيانات المتعلمين من LMS", "Copy learner data from the LMS"),
  import_new_legacy_customers: label("إضافة الحسابات الجديدة", "Add new accounts"),
  sweep_legacy_learners: label("تطبيق الالتحاقات والتقدم والشهادات", "Apply enrollments, progress and certificates"),
  sweep_pending_lms_operations: label("إرسال التغييرات المنتظرة", "Send waiting changes"),
  resend_lms_certificate_names: label("إعادة إرسال أسماء الشهادات", "Send certificate names again"),
  sweep_certificate_ready: label("البحث عن الشهادات الجاهزة", "Find ready certificates"),
};

export const COUNT_LABEL: Record<string, Label> = {
  read: label("صفوف قُرئت", "Rows read"),
  written: label("صفوف تغيّرت", "Rows changed"),
  deleted: label("صفوف حُذفت", "Rows removed"),
  tables: label("جداول", "Tables"),
  skipped: label("تُخطّي", "Skipped"),
  failed: label("فشل", "Failed"),
  created: label("أُضيف", "Added"),
  updated: label("تحدّث", "Updated"),
  processed: label("عولج", "Processed"),
  issues: label("مشكلات", "Issues"),
  examined: label("فُحص", "Checked"),
  checked: label("فُحص", "Checked"),
  found: label("وُجد", "Found"),
  filled: label("اكتمل", "Filled in"),
  added: label("أُضيف", "Added"),
  completed: label("استُكمل", "Completed"),
  removed: label("وصول أُلغي", "Access removed"),
  missing: label("غير موجود في LMS", "Missing from the LMS"),
  deferred: label("مؤجل", "Postponed"),
  removals_blocked: label("إلغاءات أوقفها الحد الآمن", "Removals stopped by the safety limit"),
  pending_product: label("ينتظر منتجاً", "Waiting for a product"),
  b2c_owned: label("مصدره الموقع", "Came from the site"),
  progress_inserted: label("تقدم جديد", "New progress"),
  progress_updated: label("تقدم تحدّث", "Progress updated"),
  attempts_inserted: label("محاولات اختبار جديدة", "New quiz attempts"),
  certificates_inserted: label("شهادات جديدة", "New certificates"),
  certificates_updated: label("شهادات تحدّثت", "Certificates updated"),
  fulfilled: label("وصل إلى LMS", "Delivered"),
  manual_review: label("يحتاج مراجعة", "Needs review"),
  orders: label("طلبات", "Orders"),
  count: label("العدد", "Count"),
};

export const OPERATION_LABEL: Record<string, Label> = {
  enroll: label("التحاق", "Enroll"),
  set_expiry: label("تغيير تاريخ الانتهاء", "Change end date"),
  revoke: label("إلغاء الوصول", "Remove access"),
};

export const DELIVERY_BADGE: Record<string, BadgeDef> = {
  pending: { label: label("ينتظر", "Waiting"), tone: "warning" },
  in_progress: { label: label("يُرسل الآن", "Sending"), tone: "info" },
  failed: { label: label("فشل وسيُعاد", "Failed, will retry"), tone: "danger" },
  manual_review: { label: label("يحتاج مراجعة", "Needs review"), tone: "danger" },
};

export const ISSUE_LABEL: Record<string, Label> = {
  enrollment_no_customer: label("التحاق في LMS بلا حساب على الموقع", "LMS enrollment with no account on the site"),
  enrollment_bad_date: label("تاريخ انتهاء غير صالح في LMS", "Invalid end date in the LMS"),
  enrollment_admin_state_differs: label("الوصول فعّال في LMS وموقوف على الموقع", "Active in the LMS, stopped on the site"),
  enrollment_delete_guard: label("اختفت التحاقات كثيرة من LMS، ولم يُلغَ أي وصول", "Many enrollments left the LMS; no access was removed"),
};
