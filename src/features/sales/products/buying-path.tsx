import type { ProductSales } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Card } from "@/components/ui/kit";

/** From seeing the page to paying: how many people reached each step, and how many of the step before that is. */
export function BuyingPath({ data, visitors, cohort }: { data: ProductSales; /** Undefined while unknown. */ visitors?: number; cohort: boolean }) {
  const t = useT();
  const n = formatNumber;
  const { path } = data;
  const steps = [
    ...(visitors == null || cohort ? [] : [{ label: t("زاروا الصفحة", "Visited the page"), value: visitors, color: "var(--sky)" }]),
    // A subscription is bought straight from its page.
    ...(data.product_type === "subscription" ? [] : [{ label: t("وضعوه في السلة", "Put it in the cart"), value: path.cart, color: "var(--yellow)" }]),
    { label: t("بدؤوا الدفع", "Started paying"), value: path.started, color: "var(--teal)" },
    { label: t("اشتروا", "Bought"), value: path.bought, color: "var(--green)" },
  ];
  const most = Math.max(1, ...steps.map((step) => step.value));
  return (
    <Card title={t("الطريق إلى الشراء", "The path to buying")}>
      <div className="ma-funnel">
        {steps.map((step, index) => {
          const before = steps[index - 1]?.value;
          return (
            <div className="ma-funnel__step" key={step.label}>
              <div className="ma-funnel__row"><span>{step.label}</span><strong className="ma-num">{n(step.value)}</strong></div>
              <div className="ma-funnel__track"><div className="ma-funnel__fill" style={{ width: step.value ? `${Math.max(2, (step.value / most) * 100)}%` : 0, background: step.color }} /></div>
              {before && step.value <= before ? <span className="ma-funnel__rate">{t(`${n(Math.round((step.value / before) * 100))}% من الخطوة السابقة`, `${n(Math.round((step.value / before) * 100))}% of the step before`)}</span> : null}
            </div>
          );
        })}
        <span className="ma-help">
          {t(`أضافه إلى المفضلة: ${n(path.wishlist)}`, `Added to a wishlist: ${n(path.wishlist)}`)}
          {path.guest_carts ? t(` · سلات زوار لم يسجلوا الدخول: ${n(path.guest_carts)}`, ` · carts of visitors not signed in: ${n(path.guest_carts)}`) : null}
          {cohort ? t(" · الزيارات تُسجَّل للدبلوم كله لا لكل دفعة، فلا تظهر هنا.", " · Visits are recorded for the whole diploma, not by cohort, so they are not shown here.") : null}
        </span>
      </div>
    </Card>
  );
}
