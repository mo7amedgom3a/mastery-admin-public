import { queryOptions } from "@tanstack/react-query";

import type { Page } from "@/lib/api/contract";
import { apiGet } from "@/lib/api/client";
import type { SuccessResponse } from "@/lib/api/operation-types";

/** Use, cost and unanswered questions of the student study agent «ماستري الذكي» (`/admin/study/*`). */
export type StudyUsage = SuccessResponse<"admin_study_usage">;
export type StudyGapCourse = SuccessResponse<"admin_study_gap_courses">[number];
export type StudyGapQuestion = SuccessResponse<"admin_study_gap_questions">["items"][number];
export type StudyStudentUsage = SuccessResponse<"admin_study_students">["items"][number];
/** Students' own files: counts only, never a file name, its text or a student. */
export type StudyFilesReport = SuccessResponse<"admin_study_files">;
/** Riyadh days, both included. */
export type StudyPeriod = { start: string; end: string };
type PageQuery = StudyPeriod & { limit: number; offset: number };

export const studyInsightKeys = { all: ["study-insights"] as const };

export const studyInsightQueries = {
  usage: (period: StudyPeriod) =>
    queryOptions({
      queryKey: [...studyInsightKeys.all, "usage", period],
      queryFn: (): Promise<StudyUsage> => apiGet("admin/study/usage", { query: period }),
    }),
  files: (period: StudyPeriod) =>
    queryOptions({
      queryKey: [...studyInsightKeys.all, "files", period],
      queryFn: (): Promise<StudyFilesReport> => apiGet("admin/study/files", { query: period }),
    }),
  gapCourses: (period: StudyPeriod) =>
    queryOptions({
      queryKey: [...studyInsightKeys.all, "gap-courses", period],
      queryFn: (): Promise<StudyGapCourse[]> => apiGet("admin/study/gaps/courses", { query: period }),
    }),
};

export const listStudyGapQuestions = (query: PageQuery & { course_id?: string; no_course?: boolean }): Promise<Page<StudyGapQuestion>> =>
  apiGet("admin/study/gaps/questions", { query });

export const listStudyStudents = (query: PageQuery): Promise<Page<StudyStudentUsage>> => apiGet("admin/study/students", { query });
