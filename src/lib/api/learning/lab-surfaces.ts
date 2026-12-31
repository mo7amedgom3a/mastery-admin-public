import { queryOptions } from "@tanstack/react-query";

import { apiGet, apiPost } from "@/lib/api/client";

/**
 * Custom lab UI (`surface` blocks) and the live contract: what the code gets (the lab SDK and the
 * approved libraries) and a stateless play of a draft through the real engine.
 */

export const labSurfacePaths = {
  kit: "admin/labs/surface-kit",
  play: "admin/labs/{lab_id}/document/play",
} as const;

export type SurfaceLibrary = { id: string; title: string; version: string; globals: string[]; description: string };

export type SurfaceKit = {
  sdk_version: number;
  /** The lab SDK reference, as the AI tools get it (Markdown). */
  reference: string;
  libs: SurfaceLibrary[];
  max_libs: number;
};

export type LabPlayBody = {
  /** The run so far, first action first (at most 200). */
  actions: Record<string, unknown>[];
  scenario_key?: string | null;
  /** An unsaved scenario document; without it the saved draft is played. */
  content?: Record<string, unknown> | null;
  seed?: number;
};

export type LabPlayed = {
  scenario_key: string;
  revision: number;
  page: string | null;
  vars: Record<string, unknown>;
  metrics: Record<string, unknown>;
  steps: { type?: string; page?: string | null; refused?: string; ignored?: boolean; ended?: boolean }[];
  overall: number | null;
  dimensions: Record<string, number>;
  verdict: string;
  /** The run as a learner's page gets it after the last action. */
  state: Record<string, unknown> | null;
  /** The whole scorecard and the result record of the run so far. */
  scorecard?: Record<string, unknown> | null;
  result?: Record<string, unknown> | null;
};

export const labSurfaceKeys = { kit: ["labs", "surface-kit"] as const };

export function getSurfaceKit(): Promise<SurfaceKit> {
  return apiGet<SurfaceKit>(labSurfacePaths.kit);
}

export const labSurfaceQueries = {
  kit: () => queryOptions({ queryKey: labSurfaceKeys.kit, queryFn: getSurfaceKit, staleTime: 60 * 60 * 1000 }),
};

/** Play actions through the draft with the engine and scorer a learner's run uses. Nothing is saved. */
export function playLabDocument(lab_id: string, body: LabPlayBody): Promise<LabPlayed> {
  return apiPost<LabPlayed>(labSurfacePaths.play, { path: { lab_id }, body });
}
