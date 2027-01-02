import { useQuery } from "@tanstack/react-query";

import { liveDiplomaQueries, type Coupon } from "@/lib/api";
import { useT } from "@/lib/i18n";

/** «دبلوم التسويق: الدفعة 23»: the cohorts a coupon is limited to. Nothing when it covers them all. */
export function CohortsCovered({ coupon }: { coupon: Pick<Coupon, "live_cohorts"> }) {
  const t = useT();
  const narrowed = Object.entries(coupon.live_cohorts ?? {});
  const diplomas = useQuery({ ...liveDiplomaQueries.list(), enabled: narrowed.length > 0, staleTime: 60_000 });
  if (narrowed.length === 0) return null;
  return (
    <>
      {narrowed
        .map(([productId, ids]) => {
          const diploma = diplomas.data?.find((item) => String(item.product_id) === productId);
          if (!diploma) return t(`${ids.length} دفعة`, `${ids.length} cohorts`);
          const numbers = (diploma.cohorts ?? []).filter((cohort) => ids.includes(cohort.cohort_id)).map((cohort) => cohort.cohort_number).toSorted((a, b) => a - b);
          return `${diploma.title}: ${t("الدفعة", "cohort")} ${numbers.join(t("، ", ", "))}`;
        })
        .join(" · ")}
    </>
  );
}
