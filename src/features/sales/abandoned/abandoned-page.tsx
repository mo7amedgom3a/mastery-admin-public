import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";

import { abandonedQueries, type AbandonedView } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { ErrorAlert, Kpi, PageHead } from "@/components/ui/kit";
import { SelectField } from "@/components/ui/select";
import { Automations } from "./automations";
import { CustomersList } from "./customers-list";
import { VIEW_LABEL, money } from "./labels";

const VIEWS = Object.keys(VIEW_LABEL) as AbandonedView[];
const PERIODS = [7, 14, 30, 90, 365];
type Tab = AbandonedView | "automations";

/** «السلات المتروكة»: who left before paying, who paid in the end, and the e-mails that follow them. */
export default function AbandonedPage() {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const tab = ([...VIEWS, "automations"] as Tab[]).find((value) => value === params.get("tab")) ?? "unpaid";
  const days = PERIODS.find((value) => value === Number(params.get("days"))) ?? 30;
  const summary = useQuery(abandonedQueries.summary(days));
  const automations = useQuery(abandonedQueries.automations());
  const set = (key: string, value: string) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.set(key, value);
      return next;
    }, { replace: true, preventScrollReset: true });
  const data = summary.data;
  const count = (value: number | undefined) => (value === undefined ? "…" : formatNumber(value));
  const active = automations.data?.items.filter((item) => item.status === "active").length;

  return (
    <>
      <PageHead
        title={t("السلات المتروكة", "Abandoned carts")}
        sub={t("من توقف قبل الدفع، وأين توقف، ورسائل تعيده. يظهر كل عميل عند آخر خطوة وصل إليها.", "Who stopped before paying, where they stopped, and the e-mails that bring them back. Each customer shows at the last step they reached.")}
        actions={
          <SelectField
            label={t("الفترة", "Period")}
            value={String(days)}
            onChange={(value) => set("days", value)}
            options={PERIODS.map((value) => ({ value: String(value), label: value === 365 ? t("آخر سنة", "Last year") : t(`آخر ${value} ${value <= 10 ? "أيام" : "يومًا"}`, `Last ${value} days`) }))}
          />
        }
      />
      <ErrorAlert error={summary.error} />
      <div className="ma-em-kpis" aria-busy={summary.isLoading}>
        <Kpi
          icon="cart"
          label={t(VIEW_LABEL.unpaid.ar, VIEW_LABEL.unpaid.en)}
          value={count(data?.unpaid.customers)}
          meta={data ? [money(data.unpaid.value), data.unpaid.refused ? t(`رفض البنك ${formatNumber(data.unpaid.refused)}`, `${formatNumber(data.unpaid.refused)} refused by the bank`) : null].filter(Boolean).join(" · ") : null}
        />
        <Kpi
          icon="check"
          label={t(VIEW_LABEL.recovered.ar, VIEW_LABEL.recovered.en)}
          value={count(data?.recovered.customers)}
          meta={data ? [money(data.recovered.value), data.recovered.rate === null ? null : t(`${Math.round(data.recovered.rate * 100)}% ممن تعثّر دفعهم`, `${Math.round(data.recovered.rate * 100)}% of those who failed`)].filter(Boolean).join(" · ") : null}
        />
        <Kpi icon="cart" label={t("منتجات في السلة", "Products in the cart")} value={count(data?.cart.customers)} meta={data ? money(data.cart.value) : null} />
        <Kpi icon="star" label={t("منتجات في المفضلة", "Products in the wishlist")} value={count(data?.wishlist.customers)} />
      </div>

      <div className="ma-pagetabs ma-pagetabs--wrap" role="tablist" aria-label={t("أقسام الصفحة", "Page sections")}>
        {VIEWS.map((view) => (
          <button key={view} type="button" role="tab" id={`abandoned-tab-${view}`} aria-selected={tab === view} aria-controls="abandoned-panel" onClick={() => set("tab", view)}>
            {t(VIEW_LABEL[view].ar, VIEW_LABEL[view].en)}
          </button>
        ))}
        <button type="button" role="tab" id="abandoned-tab-automations" aria-selected={tab === "automations"} aria-controls="abandoned-panel" onClick={() => set("tab", "automations")}>
          {t("الرسائل التلقائية", "Automatic e-mails")}{active ? ` (${formatNumber(active)})` : ""}
        </button>
      </div>
      <div id="abandoned-panel" role="tabpanel" aria-labelledby={`abandoned-tab-${tab}`}>
        {tab === "automations" ? <Automations /> : <CustomersList key={tab} view={tab} days={days} />}
      </div>
    </>
  );
}
