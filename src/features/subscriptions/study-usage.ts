/** Shared by the tabs of «استخدام ماستري الذكي»: use, cost against points, and students' files. */

export const USAGE_PATH = "/subscriptions/study-usage";
export const studyUsageTabs = (t: (ar: string, en: string) => string): [string, string][] => [
  ["", t("الاستخدام", "Use")],
  ["billing", t("التكلفة والنقاط", "Cost and points")],
  ["files", t("ملفات الطلاب", "Student files")],
];

export const STUDY_ITEM_LABELS: Record<string, { ar: string; en: string }> = {
  mind_map: { ar: "خريطة ذهنية", en: "Mind map" },
  flowchart: { ar: "مخطط خطوات", en: "Flowchart" },
  quiz: { ar: "اختبار قصير", en: "Quiz" },
  exam: { ar: "اختبار تجريبي", en: "Practice exam" },
  flashcards: { ar: "بطاقات مراجعة", en: "Flashcards" },
  study_guide: { ar: "دليل مذاكرة", en: "Study guide" },
  briefing: { ar: "ملخص من صفحة", en: "Briefing" },
  timeline: { ar: "خط زمني", en: "Timeline" },
};

/** Model costs are often below a cent, which the shared money helper would show as $0.00. */
export const usd = (value: number) =>
  new Intl.NumberFormat("en", { style: "currency", currency: "USD", maximumFractionDigits: value > 0 && value < 1 ? 4 : 2 }).format(value);

/** A cost inside a sentence: the $ stays before the number in Arabic. */
export const usdInText = (value: number) => `⁦${usd(value)}⁩`;
