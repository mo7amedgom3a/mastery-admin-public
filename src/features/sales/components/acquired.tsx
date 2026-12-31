import type { AdminOrder } from "@/lib/api";
import type { Lang } from "@/lib/i18n";
import { translate, useLang, useT } from "@/lib/i18n";
import { paymentProviderLabel } from "@/lib/status";
import { PaymentProvider } from "@/components/payments/payment-provider";
import { Badge, type BadgeDef } from "@/components/ui/kit";

type Got = Pick<AdminOrder, "acquired_via" | "given_by" | "given_reason" | "payment_provider" | "amount_minor">;
type Grant = { granted_by?: string | null; reason?: string | null } | null;

const BADGES: Record<NonNullable<AdminOrder["acquired_via"]>, BadgeDef> = {
  paid: { label: { ar: "دفعه العميل", en: "Paid by the customer" }, tone: "success" },
  team: { label: { ar: "أضافه الفريق", en: "Added by staff" }, tone: "warning" },
  coupon: { label: { ar: "غطّاه كوبون أو قسيمة", en: "Covered by a coupon or voucher" }, tone: "info" },
  free: { label: { ar: "مجاني، أخذه العميل بنفسه", en: "Free, taken by the customer" }, tone: "neutral" },
};

function acquiredOf(order: Got, grant?: Grant) {
  const via = grant ? "team" : order.acquired_via ?? (order.amount_minor > 0 ? "paid" : null);
  return { via, by: order.given_by ?? grant?.granted_by ?? null, reason: order.given_reason ?? grant?.reason ?? null };
}

/** The same in one line, for the exported files. */
export function acquiredLabel(order: Got, lang: Lang, grant?: Grant): string {
  const { via } = acquiredOf(order, grant);
  if (via === null) return paymentProviderLabel(order.payment_provider, lang);
  const label = translate(lang, BADGES[via].label.ar, BADGES[via].label.en);
  return via === "paid" ? `${label} · ${paymentProviderLabel(order.payment_provider, lang)}` : label;
}

export const givenBy = (order: Got, grant?: Grant): string | null => acquiredOf(order, grant).by;
export const givenReason = (order: Got, grant?: Grant): string | null => acquiredOf(order, grant).reason;

/** How a customer got what an order holds: they paid (and through which gateway), or a team member added it, and who. */
export function Acquired({ order, grant }: { order: Got; grant?: Grant }) {
  const t = useT();
  const lang = useLang();
  const { via, by, reason } = acquiredOf(order, grant);
  if (via === null) return <>{paymentProviderLabel(order.payment_provider, lang)}</>;
  return (
    <span className="block">
      <Badge def={BADGES[via]} />
      {via === "paid" && order.payment_provider ? <span className="ma-cell-sub block"><PaymentProvider provider={order.payment_provider} /></span> : null}
      {via === "team" ? (
        <>
          <span className="ma-cell-main block">{by ? <bdi>{by}</bdi> : t("اسم الموظف غير مسجّل", "Staff name not recorded")}</span>
          {reason ? <span className="ma-cell-sub block"><bdi>{reason}</bdi></span> : null}
        </>
      ) : null}
    </span>
  );
}
