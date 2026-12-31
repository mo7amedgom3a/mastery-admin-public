import type { AdminOrder } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { cohortSalesHref } from "@/lib/refs";
import { AppLink } from "@/components/ui/app-link";

/** «الدفعة 23»: the live cohort a sale belongs to, opening its sales page. */
export function CohortLink({ id, number }: { id: string; number: number }) {
  const t = useT();
  return <AppLink className="ma-link" to={cohortSalesHref(id)}>{t(`الدفعة ${number}`, `Cohort ${number}`)}</AppLink>;
}

/** The cohorts an order holds seats in; nothing for other orders. */
export function OrderCohorts({ order }: { order: Pick<AdminOrder, "live_cohorts"> }) {
  return (order.live_cohorts ?? []).map((cohort) => (
    <span key={cohort.cohort_id} className="ma-cell-sub block"><CohortLink id={cohort.cohort_id} number={cohort.cohort_number} /></span>
  ));
}
