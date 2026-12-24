import { apiDelete, apiGet, apiPost } from "@/lib/api/client";
import { customerAdminKeys } from "@/lib/api/customers/customer-admin";
import type { RequestBody, SuccessResponse } from "@/lib/api/operation-types";

/*
 * Products added to, or removed from, a customer on a later date (`/admin/customers/{customer_ref}/scheduled-access`).
 * The backend worker carries each one out within a minute or so of `run_at`; a pending one can be cancelled.
 */

type ListOp = "list_scheduled_access_api_v1_admin_customers__customer_ref__scheduled_access_get";
type GrantsOp = "schedule_grants_api_v1_admin_customers__customer_ref__scheduled_access_grants_post";
type RemovalOp = "schedule_removal_api_v1_admin_customers__customer_ref__scheduled_access_removals_post";

export type ScheduledAccessChange = SuccessResponse<ListOp>[number];
export type ScheduleGrantsBody = RequestBody<GrantsOp>;
export type ScheduleGrantsResult = SuccessResponse<GrantsOp>;
export type ScheduleRemovalBody = RequestBody<RemovalOp>;

const base = "admin/customers/{customer_ref}/scheduled-access";

export const scheduledAccessKey = (ref: string) => [...customerAdminKeys.all, "scheduled-access", ref] as const;

export function listScheduledAccess(ref: string): Promise<ScheduledAccessChange[]> {
  return apiGet(base, { path: { customer_ref: ref } });
}

/** Products to give on `run_at`; the ones that can't be given come back in `skipped`. */
export function scheduleGrants(ref: string, body: ScheduleGrantsBody): Promise<ScheduleGrantsResult> {
  return apiPost(`${base}/grants`, { path: { customer_ref: ref }, body });
}

/** Ends this access (or the subscription given with `order_id`) on `run_at`. */
export function scheduleRemoval(ref: string, body: ScheduleRemovalBody): Promise<ScheduledAccessChange[]> {
  return apiPost(`${base}/removals`, { path: { customer_ref: ref }, body });
}

export function cancelScheduledAccess(ref: string, change_id: string): Promise<ScheduledAccessChange[]> {
  return apiDelete(`${base}/{change_id}`, { path: { customer_ref: ref, change_id } });
}
