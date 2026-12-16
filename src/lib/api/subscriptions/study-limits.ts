import { queryOptions } from "@tanstack/react-query";

import { apiGet, apiPut } from "@/lib/api/client";
import type { RequestBody, SuccessResponse } from "@/lib/api/operation-types";

/** Daily limits of the student study agent «ماستري الذكي» (`/admin/study/limits`). */
export type StudyLimit = SuccessResponse<"admin_study_limits">[number];
/** Both limits null: remove the plan's own limits and use the subscriber default again. */
export type StudyLimitUpdate = RequestBody<"admin_study_limits_update">;

const PATH = "admin/study/limits";

export const studyLimitKeys = { all: ["study-limits"] as const };

export const studyLimitQueries = {
  list: () => queryOptions({ queryKey: studyLimitKeys.all, queryFn: (): Promise<StudyLimit[]> => apiGet(PATH) }),
};

export const updateStudyLimit = (body: StudyLimitUpdate): Promise<StudyLimit[]> => apiPut(PATH, { body });
