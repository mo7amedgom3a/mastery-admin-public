import type { ProductInterest } from "@/lib/api";
import { productTypeLabel } from "@/lib/product-types";
import type { BadgeDef } from "@/components/ui/kit";

const SUBSCRIPTION = { ar: "اشتراك", en: "Subscription" };

export const typeLabel = (type: string) => (type === "subscription" ? SUBSCRIPTION : productTypeLabel(type));

const OUTCOME: Record<ProductInterest["outcome"], BadgeDef> = {
  bought: { label: { ar: "اشترى", en: "Bought" }, tone: "success" },
  tried: { label: { ar: "بدأ الدفع ولم يكمل", en: "Started paying, didn't finish" }, tone: "warning" },
  none: { label: { ar: "لم يبدأ الدفع", en: "Hasn't started paying" }, tone: "neutral" },
};

export const outcomeBadge = (row: Pick<ProductInterest, "outcome">): BadgeDef => OUTCOME[row.outcome];
