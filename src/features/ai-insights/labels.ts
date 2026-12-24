import type { AiChatAgent } from "@/lib/api";
import type { BadgeDef } from "@/components/ui/kit";

type Label = { ar: string; en: string };

/** One colour per assistant, the same in every chart whatever is filtered. */
export const AGENTS: { id: AiChatAgent; label: Label; color: string }[] = [
  { id: "advisor", label: { ar: "مستشار الموقع", en: "Site advisor" }, color: "var(--purple)" },
  { id: "study", label: { ar: "ماستري الذكي", en: "Study agent" }, color: "var(--coral)" },
  { id: "learning_path", label: { ar: "مخطط التعلم", en: "Learning planner" }, color: "var(--sky)" },
];

/** What our books call each AI feature, chats or not. */
const FEATURES: Record<string, Label> = {
  ...Object.fromEntries(AGENTS.map((agent) => [agent.id, agent.label])),
  review: { ar: "تقييم المحادثات", en: "Chat reviews" },
};

export const MOODS: Record<string, BadgeDef> = {
  happy: { label: { ar: "راضٍ", en: "Happy" }, tone: "success" },
  neutral: { label: { ar: "عادي", en: "Neutral" }, tone: "neutral" },
  confused: { label: { ar: "محتار", en: "Confused" }, tone: "warning" },
  frustrated: { label: { ar: "منزعج", en: "Frustrated" }, tone: "danger" },
};
export const INTEREST: Record<string, Label> = {
  high: { ar: "عالٍ", en: "High" },
  some: { ar: "متوسط", en: "Some" },
  none: { ar: "لا يوجد", en: "None" },
};
export const ANSWERED: Record<string, Label> = {
  yes: { ar: "نعم", en: "Yes" },
  partly: { ar: "جزئيًا", en: "Partly" },
  no: { ar: "لا", en: "No" },
};
export const OBJECTIONS: Record<string, Label> = {
  none: { ar: "لا اعتراض", en: "None" },
  price: { ar: "السعر", en: "Price" },
  payment: { ar: "الدفع", en: "Payment" },
  time: { ar: "الوقت", en: "Time" },
  fit: { ar: "ملاءمة البرنامج", en: "Fit" },
  trust: { ar: "الثقة والاعتماد", en: "Trust" },
  technical: { ar: "مشكلة تقنية", en: "Technical problem" },
  other: { ar: "سبب آخر", en: "Other" },
};

const of = (labels: Record<string, Label>, key: string | null | undefined): Label => labels[key ?? ""] ?? { ar: key || "—", en: key || "—" };
export const agentLabel = (key: string): Label => of(FEATURES, key);
export const interestLabel = (key: string | null): Label => of(INTEREST, key);
export const answeredLabel = (key: string | null): Label => of(ANSWERED, key);
export const objectionLabel = (key: string | null): Label => of(OBJECTIONS, key);

export const AI_CHATS_PATH = "/analytics/ai";
export const aiChatHref = (chat: { agent: string; conversation_id: string }): string => `${AI_CHATS_PATH}/${chat.agent}/${chat.conversation_id}`;
