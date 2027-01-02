import { queryOptions } from "@tanstack/react-query";

import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from "@/lib/api/client";
import type { PathParams, RequestBody, SuccessResponse } from "@/lib/api/operation-types";

/*
 * Live diplomas (`/admin/catalog/live-diplomas`): cohort-based, live-taught diplomas. A live diploma is a B2C
 * product (`product_type = live_diploma`) with cohorts, per-cohort sessions and a waitlist. Addressed by `slug`.
 */

type CreateOp = "create_live_diploma_api_v1_admin_catalog_live_diplomas_post";
type GetOp = "get_live_diploma_api_v1_admin_catalog_live_diplomas__slug__get";
type UpdateOp = "update_live_diploma_api_v1_admin_catalog_live_diplomas__slug__put";
type ArchiveOp = "archive_live_diploma_api_v1_admin_catalog_live_diplomas__slug__delete";
type AttachLmsOp = "attach_lms_cohort_api_v1_admin_catalog_live_diplomas__slug__cohorts_attach_lms_post";
type LmsCoursesOp = "list_lms_courses_api_v1_admin_catalog_live_diplomas__slug__lms_courses_get";
type LmsSyncOp = "refresh_lms_courses_api_v1_admin_catalog_live_diplomas__slug__lms_courses_sync_post";
type CreateCohortOp = "create_cohort_api_v1_admin_catalog_live_diplomas__slug__cohorts_post";
type CohortOp = "get_cohort_api_v1_admin_catalog_live_diplomas__slug__cohorts__cohort_id__get";
type EnrollmentOp =
  "set_cohort_enrollment_api_v1_admin_catalog_live_diplomas__slug__cohorts__cohort_id__enrollment_put";
type VersionOp = "save_cohort_version_api_v1_admin_catalog_live_diplomas__slug__cohorts__cohort_id__version_put";
type RecordingOp = "save_cohort_recording_api_v1_admin_catalog_live_diplomas__slug__cohorts__cohort_id__recording_put";
type NotifyOp =
  "notify_waitlist_api_v1_admin_catalog_live_diplomas__slug__cohorts__cohort_id__notify_waitlist_post";
type StudentsOp = "list_cohort_students_api_v1_admin_catalog_live_diplomas__slug__cohorts__cohort_id__students_get";
type CreateSessionOp = "create_session_api_v1_admin_catalog_live_diplomas__slug__cohorts__cohort_id__sessions_post";
type UpdateSessionOp =
  "update_session_api_v1_admin_catalog_live_diplomas__slug__cohorts__cohort_id__sessions__session_id__put";
type RecordingPageOp =
  "get_cohort_recording_page_api_v1_admin_catalog_live_diplomas__slug__cohorts__cohort_id__recording_page_get";
type WaitlistOp = "list_waitlist_api_v1_admin_catalog_live_diplomas__slug__waitlist_get";
type UpdateWaitlistOp = "update_waitlist_api_v1_admin_catalog_live_diplomas__slug__waitlist__waitlist_id__patch";

export type LiveDiploma = SuccessResponse<GetOp>;
export type LiveDiplomaWrite = RequestBody<CreateOp>;
export type LiveDiplomaStatus = LiveDiploma["status"];
export type Cohort = SuccessResponse<CohortOp>;
export type CohortWrite = RequestBody<CreateCohortOp>;
export type CohortEnrollmentWrite = RequestBody<EnrollmentOp>;
/** A cohort's own page: title, price, cover, brochure, trainers, copy and README. */
export type CohortVersion = RequestBody<VersionOp>;
export type CohortVersionView = SuccessResponse<VersionOp>;
/** The recording of a cohort that is over, sold as a program of its own. */
export type CohortRecording = SuccessResponse<RecordingOp>;
export type RecordingWrite = RequestBody<RecordingOp>;
/** A recording's page as `GET /catalog/products/{slug}` returns it, also before the recording exists. */
export type RecordingPage = SuccessResponse<RecordingPageOp>;
export type NotifyWaitlistResult = SuccessResponse<NotifyOp>;
export type CohortStatus = Cohort["status"];
export type AttachLmsCohortWrite = RequestBody<AttachLmsOp>;
export type AttachLmsCohortResult = SuccessResponse<AttachLmsOp>;
/** An LMS course a cohort can be linked to. */
export type LmsCourse = SuccessResponse<LmsCoursesOp>[number];
export type LmsCourseSync = SuccessResponse<LmsSyncOp>;
export type LmsCourseFilter = { q?: string; cohort_id?: string; course_id?: string };
export type Session = SuccessResponse<UpdateSessionOp>;
export type SessionWrite = RequestBody<CreateSessionOp>;
export type CohortStudent = SuccessResponse<StudentsOp>[number];
export type WaitlistEntry = SuccessResponse<WaitlistOp>[number];
export type WaitlistStatus = RequestBody<UpdateWaitlistOp>["status"];

export const liveDiplomaPaths = {
  list: "admin/catalog/live-diplomas",
  diploma: "admin/catalog/live-diplomas/{slug}",
  cohorts: "admin/catalog/live-diplomas/{slug}/cohorts",
  attachLms: "admin/catalog/live-diplomas/{slug}/cohorts/attach-lms",
  lmsCourses: "admin/catalog/live-diplomas/{slug}/lms-courses",
  lmsCoursesSync: "admin/catalog/live-diplomas/{slug}/lms-courses/sync",
  cohort: "admin/catalog/live-diplomas/{slug}/cohorts/{cohort_id}",
  enrollment: "admin/catalog/live-diplomas/{slug}/cohorts/{cohort_id}/enrollment",
  version: "admin/catalog/live-diplomas/{slug}/cohorts/{cohort_id}/version",
  recording: "admin/catalog/live-diplomas/{slug}/cohorts/{cohort_id}/recording",
  recordingPage: "admin/catalog/live-diplomas/{slug}/cohorts/{cohort_id}/recording/page",
  students: "admin/catalog/live-diplomas/{slug}/cohorts/{cohort_id}/students",
  sessions: "admin/catalog/live-diplomas/{slug}/cohorts/{cohort_id}/sessions",
  session: "admin/catalog/live-diplomas/{slug}/cohorts/{cohort_id}/sessions/{session_id}",
  waitlist: "admin/catalog/live-diplomas/{slug}/waitlist",
  waitlistEntry: "admin/catalog/live-diplomas/{slug}/waitlist/{waitlist_id}",
  notifyWaitlist: "admin/catalog/live-diplomas/{slug}/cohorts/{cohort_id}/notify-waitlist",
} as const;

export const liveDiplomaKeys = {
  all: ["learning", "live-diplomas"] as const,
  list: () => [...liveDiplomaKeys.all, "list"] as const,
  detail: (slug: string) => [...liveDiplomaKeys.all, "detail", slug] as const,
  cohorts: (slug: string) => [...liveDiplomaKeys.all, "cohorts", slug] as const,
  cohort: (slug: string, cohortId: string) => [...liveDiplomaKeys.all, "cohort", slug, cohortId] as const,
  version: (slug: string, cohortId: string) => [...liveDiplomaKeys.all, "version", slug, cohortId] as const,
  recordingPage: (slug: string, cohortId: string) => [...liveDiplomaKeys.all, "recording-page", slug, cohortId] as const,
  students: (slug: string, cohortId: string) => [...liveDiplomaKeys.all, "students", slug, cohortId] as const,
  lmsCourses: (slug: string) => [...liveDiplomaKeys.all, "lms-courses", slug] as const,
  waitlist: (slug: string) => [...liveDiplomaKeys.all, "waitlist", slug] as const,
};

export function listLiveDiplomas(): Promise<LiveDiploma[]> {
  return apiGet(liveDiplomaPaths.list);
}

export function getLiveDiploma(slug: PathParams<GetOp>["slug"]): Promise<LiveDiploma> {
  return apiGet(liveDiplomaPaths.diploma, { path: { slug } });
}

export function createLiveDiploma(body: LiveDiplomaWrite): Promise<LiveDiploma> {
  return apiPost(liveDiplomaPaths.list, { body });
}

export function updateLiveDiploma(slug: PathParams<UpdateOp>["slug"], body: LiveDiplomaWrite): Promise<LiveDiploma> {
  return apiPut(liveDiplomaPaths.diploma, { path: { slug }, body });
}

/** Archives (soft-deletes) a live diploma. */
export function archiveLiveDiploma(slug: PathParams<ArchiveOp>["slug"]): Promise<void> {
  return apiDelete(liveDiplomaPaths.diploma, { path: { slug } });
}

export function listCohorts(slug: string): Promise<Cohort[]> {
  return apiGet(liveDiplomaPaths.cohorts, { path: { slug } });
}

export function getCohort(slug: string, cohort_id: string): Promise<Cohort> {
  return apiGet(liveDiplomaPaths.cohort, { path: { slug, cohort_id } });
}

export function createCohort(slug: string, body: CohortWrite): Promise<Cohort> {
  return apiPost(liveDiplomaPaths.cohorts, { path: { slug }, body });
}

export function updateCohort(slug: string, cohort_id: string, body: CohortWrite): Promise<Cohort> {
  return apiPut(liveDiplomaPaths.cohort, { path: { slug, cohort_id }, body });
}

/** Opens or closes a cohort's registration now, or schedules either. */
export function setCohortEnrollment(slug: string, cohort_id: string, body: CohortEnrollmentWrite): Promise<Cohort> {
  return apiPut(liveDiplomaPaths.enrollment, { path: { slug, cohort_id }, body });
}

export function getCohortVersion(slug: string, cohort_id: string): Promise<CohortVersionView> {
  return apiGet(liveDiplomaPaths.version, { path: { slug, cohort_id } });
}

/** Replaces a cohort's version; public at once when the diploma's page shows that cohort. */
export function saveCohortVersion(slug: string, cohort_id: string, body: CohortVersion): Promise<CohortVersionView> {
  return apiPut(liveDiplomaPaths.version, { path: { slug, cohort_id }, body });
}

/** The page customers see, or will see, for a cohort's recording. */
export function getRecordingPage(slug: string, cohort_id: string): Promise<RecordingPage> {
  return apiGet(liveDiplomaPaths.recordingPage, { path: { slug, cohort_id } });
}

/** Puts a cohort's recording on sale, or changes its price, title and access; the page is made the first time. */
export function saveCohortRecording(slug: string, cohort_id: string, body: RecordingWrite): Promise<CohortRecording> {
  return apiPut(liveDiplomaPaths.recording, { path: { slug, cohort_id }, body });
}

/** Takes the recording off sale. Whoever bought it keeps it. */
export function unpublishCohortRecording(slug: string, cohort_id: string): Promise<CohortRecording> {
  return apiDelete(liveDiplomaPaths.recording, { path: { slug, cohort_id } });
}

export function deleteCohort(slug: string, cohort_id: string): Promise<void> {
  return apiDelete(liveDiplomaPaths.cohort, { path: { slug, cohort_id } });
}

export function listCohortStudents(slug: string, cohort_id: string): Promise<CohortStudent[]> {
  return apiGet(liveDiplomaPaths.students, { path: { slug, cohort_id } });
}

export function createCohortSession(slug: string, cohort_id: string, body: SessionWrite): Promise<Session> {
  return apiPost(liveDiplomaPaths.sessions, { path: { slug, cohort_id }, body });
}

export function updateCohortSession(
  slug: string,
  cohort_id: string,
  session_id: string,
  body: SessionWrite,
): Promise<Session> {
  return apiPut(liveDiplomaPaths.session, { path: { slug, cohort_id, session_id }, body });
}

export function deleteCohortSession(slug: string, cohort_id: string, session_id: string): Promise<void> {
  return apiDelete(liveDiplomaPaths.session, { path: { slug, cohort_id, session_id } });
}

export function listWaitlist(slug: string): Promise<WaitlistEntry[]> {
  return apiGet(liveDiplomaPaths.waitlist, { path: { slug } });
}

export function updateWaitlistEntry(slug: string, waitlist_id: string, status: WaitlistStatus): Promise<WaitlistEntry> {
  return apiPatch(liveDiplomaPaths.waitlistEntry, { path: { slug, waitlist_id }, body: { status } });
}

export function notifyWaitlist(slug: string, cohort_id: string): Promise<NotifyWaitlistResult> {
  return apiPost(liveDiplomaPaths.notifyWaitlist, { path: { slug, cohort_id } });
}

/** LMS courses a cohort can be linked to: suggested ones first, then the newest. */
export function listLmsCourses(slug: string, filter: LmsCourseFilter = {}): Promise<LmsCourse[]> {
  return apiGet(liveDiplomaPaths.lmsCourses, { path: { slug }, query: filter });
}

/** Copies new and changed courses from the LMS into that list now. */
export function syncLmsCourses(slug: string): Promise<LmsCourseSync> {
  return apiPost(liveDiplomaPaths.lmsCoursesSync, { path: { slug } });
}

export const liveDiplomaQueries = {
  list: () => queryOptions({ queryKey: liveDiplomaKeys.list(), queryFn: () => listLiveDiplomas() }),
  detail: (slug: string) =>
    queryOptions({ queryKey: liveDiplomaKeys.detail(slug), queryFn: () => getLiveDiploma(slug) }),
  cohorts: (slug: string) =>
    queryOptions({ queryKey: liveDiplomaKeys.cohorts(slug), queryFn: () => listCohorts(slug) }),
  cohortVersion: (slug: string, cohortId: string) =>
    queryOptions({
      queryKey: liveDiplomaKeys.version(slug, cohortId),
      queryFn: () => getCohortVersion(slug, cohortId),
      // Read on every opening, then left alone: a refetch must not replace what is being typed.
      staleTime: 0,
      refetchOnWindowFocus: false,
    }),
  recordingPage: (slug: string, cohortId: string) =>
    queryOptions({
      queryKey: liveDiplomaKeys.recordingPage(slug, cohortId),
      queryFn: () => getRecordingPage(slug, cohortId),
    }),
  cohortStudents: (slug: string, cohortId: string) =>
    queryOptions({
      queryKey: liveDiplomaKeys.students(slug, cohortId),
      queryFn: () => listCohortStudents(slug, cohortId),
    }),
  lmsCourses: (slug: string, filter: LmsCourseFilter) =>
    queryOptions({
      queryKey: [...liveDiplomaKeys.lmsCourses(slug), filter],
      queryFn: () => listLmsCourses(slug, filter),
    }),
  waitlist: (slug: string) =>
    queryOptions({ queryKey: liveDiplomaKeys.waitlist(slug), queryFn: () => listWaitlist(slug) }),
};

/**
 * `POST /admin/catalog/live-diplomas/{slug}/cohorts/attach-lms` — fold an LMS live cohort (imported as its own
 * recorded diploma) into this live diploma: links or creates the cohort, archives the old product and redirects it.
 */
export function attachLmsCohort(slug: string, body: AttachLmsCohortWrite): Promise<AttachLmsCohortResult> {
  return apiPost(liveDiplomaPaths.attachLms, { path: { slug }, body });
}
