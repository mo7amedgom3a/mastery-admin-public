import { queryOptions } from "@tanstack/react-query";

import { apiGet, apiPost, apiPut } from "@/lib/api/client";
import type { RequestBody, SuccessResponse } from "@/lib/api/operation-types";
import type { StudyPeriod } from "@/lib/api/subscriptions/study-insights";

/** Points of «ماستري الذكي» (`/admin/ai-points`): the monthly points of each plan, and one student's points. */
export type AiAllowances = SuccessResponse<"admin_ai_allowances">;
export type AiAllowance = AiAllowances["rows"][number];
/** `monthly_points` null: remove the plan's own number and use the default again. */
export type AiAllowanceUpdate = RequestBody<"admin_ai_allowances_update">;
export type AiStudentPoints = SuccessResponse<"admin_ai_student_points">;
export type AiPointsAdjustment = RequestBody<"admin_ai_student_points_adjust">;
export type AiPacks = SuccessResponse<"admin_ai_packs">;
export type AiPack = AiPacks["packs"][number];
export type AiPackInput = RequestBody<"admin_ai_pack_create">;
export type AiBoughtPack = AiStudentPoints["packs"][number];
export type AiPackFreeze = RequestBody<"admin_ai_student_pack_freeze">;
export type AiReport = SuccessResponse<"admin_ai_report">;
export type AiSimulation = SuccessResponse<"admin_ai_simulation">;
/** What to change; what is left out stays as it is today. */
export type AiSimulationInput = { point_cost_usd?: number; free_points?: number; plan_points?: number; price_percent?: number };
export type AiBillingChecks = SuccessResponse<"admin_ai_billing_checks">;
export type AiUnusualStudent = SuccessResponse<"admin_ai_unusual_students">[number];

const PATH = "admin/ai-points";

export const aiPointsKeys = {
  all: ["ai-points"] as const,
  allowances: () => [...aiPointsKeys.all, "allowances"] as const,
  packs: () => [...aiPointsKeys.all, "packs"] as const,
  student: (customerId: string) => [...aiPointsKeys.all, "student", customerId] as const,
  report: (period: StudyPeriod) => [...aiPointsKeys.all, "report", period] as const,
  simulation: (input: AiSimulationInput) => [...aiPointsKeys.all, "simulation", input] as const,
  checks: () => [...aiPointsKeys.all, "checks"] as const,
  unusual: () => [...aiPointsKeys.all, "unusual"] as const,
};

export const aiPointsQueries = {
  allowances: () => queryOptions({ queryKey: aiPointsKeys.allowances(), queryFn: (): Promise<AiAllowances> => apiGet(`${PATH}/allowances`) }),
  packs: () => queryOptions({ queryKey: aiPointsKeys.packs(), queryFn: (): Promise<AiPacks> => apiGet(`${PATH}/packs`) }),
  student: (customerId: string) =>
    queryOptions({ queryKey: aiPointsKeys.student(customerId), queryFn: (): Promise<AiStudentPoints> => apiGet(`${PATH}/students/${customerId}`) }),
  report: (period: StudyPeriod) =>
    queryOptions({ queryKey: aiPointsKeys.report(period), queryFn: (): Promise<AiReport> => apiGet(`${PATH}/report`, { query: period }) }),
  simulation: (input: AiSimulationInput) =>
    queryOptions({ queryKey: aiPointsKeys.simulation(input), queryFn: (): Promise<AiSimulation> => apiGet(`${PATH}/simulation`, { query: input }) }),
  checks: () => queryOptions({ queryKey: aiPointsKeys.checks(), queryFn: (): Promise<AiBillingChecks> => apiGet(`${PATH}/checks`) }),
  /** Names of students: needs the permission to read customers. */
  unusual: () => queryOptions({ queryKey: aiPointsKeys.unusual(), queryFn: (): Promise<AiUnusualStudent[]> => apiGet(`${PATH}/checks/students`) }),
};

export const updateAiAllowance = (body: AiAllowanceUpdate): Promise<AiAllowances> => apiPut(`${PATH}/allowances`, { body });
/** Sending the same `request_id` again changes nothing. */
export const adjustAiPoints = (customerId: string, body: AiPointsAdjustment): Promise<AiStudentPoints> =>
  apiPost(`${PATH}/students/${customerId}/adjustments`, { body });

/** No id: a new pack. Orders already placed keep the price and points they were made with. */
export const saveAiPack = (packId: string | null, body: AiPackInput): Promise<AiPacks> =>
  packId ? apiPut(`${PATH}/packs/${packId}`, { body }) : apiPost(`${PATH}/packs`, { body });
/** Stop or release what is left of a bought pack, such as during a bank dispute. */
export const freezeAiPack = (customerId: string, packId: string, body: AiPackFreeze): Promise<AiStudentPoints> =>
  apiPost(`${PATH}/students/${customerId}/packs/${packId}/freeze`, { body });
