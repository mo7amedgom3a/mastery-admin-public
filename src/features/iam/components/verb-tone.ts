/** Verb chip colours and fallback labels shared by the scope picker and the Actions page. */

/** Chip colour per verb: reads are neutral, edits informative, destructive or money actions loud. */
export const VERB_TONE: Record<string, string> = {
  view: "",
  create: "ma-badge--success",
  update: "ma-badge--info",
  write: "ma-badge--info",
  delete: "ma-badge--danger",
  refund: "ma-badge--danger",
  publish: "ma-badge--warning",
  approve: "ma-badge--warning",
  issue: "ma-badge--warning",
  assign: "ma-badge--info",
  manage: "ma-badge--warning",
  use: "",
  export: "ma-badge--warning",
};

/** Fallback labels when an older API serves no `verbs` map. */
export const VERB_FALLBACK: Record<string, { ar: string; en: string }> = {
  view: { ar: "عرض", en: "View" },
  create: { ar: "إضافة", en: "Add" },
  update: { ar: "تعديل", en: "Edit" },
  delete: { ar: "حذف", en: "Delete" },
  write: { ar: "كل التعديلات", en: "All edits" },
  publish: { ar: "نشر", en: "Publish" },
  approve: { ar: "اعتماد", en: "Approve" },
  issue: { ar: "إصدار", en: "Issue" },
  refund: { ar: "استرداد", en: "Refund" },
  assign: { ar: "إسناد", en: "Assign" },
  manage: { ar: "إدارة", en: "Manage" },
  use: { ar: "استخدام", en: "Use" },
  export: { ar: "تصدير", en: "Export" },
};
