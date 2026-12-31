import { queryOptions } from "@tanstack/react-query";

import { apiGet } from "@/lib/api/client";
import { ordersKeys } from "@/lib/api/sales/orders";
import type { QueryParams, SuccessResponse } from "@/lib/api/operation-types";

type OverviewOp = "live_sales_overview_api_v1_admin_sales_live_diplomas_get";
type CohortOp = "live_cohort_sales_api_v1_admin_sales_live_diplomas_cohorts__cohort_id__get";

/** Live diplomas as the sales team sees them; every total is in US dollars. */
export type LiveSalesOverview = SuccessResponse<OverviewOp>;
export type LiveDiplomaSales = LiveSalesOverview["diplomas"][number];
export type LiveCohortSummary = LiveDiplomaSales["cohorts"][number];
export type LiveSalesStats = LiveSalesOverview["stats"];
export type LiveSalesDay = LiveSalesOverview["days"][number];
export type LiveCohortSales = SuccessResponse<CohortOp>;
export type LiveSale = LiveCohortSales["sales"][number];
export type LiveAttempt = LiveCohortSales["attempts"][number];
export type LiveWaiting = LiveCohortSales["waitlist"][number];
export type LiveSaved = LiveCohortSales["saved"][number];

export const liveSalesKeys = {
  // Under the orders: whatever changes an order (its follow-up, a cancellation) refreshes these numbers too.
  all: [...ordersKeys.all, "live-diplomas"] as const,
};

export function getLiveSales(period: QueryParams<OverviewOp> = {}): Promise<LiveSalesOverview> {
  return apiGet("admin/sales/live-diplomas", { query: period });
}

export function getLiveCohortSales(cohort_id: string): Promise<LiveCohortSales> {
  return apiGet("admin/sales/live-diplomas/cohorts/{cohort_id}", { path: { cohort_id } });
}

export const liveSalesQueries = {
  overview: (period?: QueryParams<OverviewOp>) =>
    queryOptions({ queryKey: [...liveSalesKeys.all, "overview", period ?? {}], queryFn: () => getLiveSales(period) }),
  cohort: (cohortId: string) =>
    queryOptions({ queryKey: [...liveSalesKeys.all, "cohort", cohortId], queryFn: () => getLiveCohortSales(cohortId) }),
};
