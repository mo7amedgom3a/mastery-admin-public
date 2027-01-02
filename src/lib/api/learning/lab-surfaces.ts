import { queryOptions } from "@tanstack/react-query";

import { apiGet, apiPost } from "@/lib/api/client";

/**
 * Custom lab UI (`surface` blocks) and the live contract: what the code gets (the lab SDK and the
 * approved libraries) and a stateless play of a draft through the real engine.
 */

export const labSurfacePaths = {
  kit: "admin/labs/surface-kit",
  play: "admin/labs/{lab_id}/document/play",
  aiTurn: "admin/labs/{lab_id}/document/ai/turn",
  aiSimulate: "admin/labs/{lab_id}/document/ai/simulate",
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

// ----- live AI: try a character of the draft, and let a model play learners through it

export type LabAiSignal = { event: string; payload?: Record<string, unknown> };

export type LabAiTryBody = {
  persona: string;
  message: string;
  /** The run so far (earlier `ai.turn` actions with `text` and `reply` are the conversation). */
  actions?: Record<string, unknown>[];
  scenario_key?: string | null;
  /** An unsaved scenario document; without it the saved draft is used. */
  content?: Record<string, unknown> | null;
  seed?: number;
};

export type LabAiTried = {
  scenario_key: string;
  persona: string;
  /** `scripted`: no model answered, this is the character's fallback; `unavailable`: no fallback either. */
  mode: "live" | "scripted" | "unavailable";
  reply: string | null;
  note?: string | null;
  signals_asked?: LabAiSignal[];
  signals_fired?: string[];
  /** Asked for by the character and dropped by the engine (not declared, bad payload, `when` false, limit). */
  signals_dropped?: string[];
  page?: string | null;
  vars?: Record<string, unknown>;
  metrics?: Record<string, unknown>;
  turns?: number;
  max_turns?: number;
  ended?: boolean;
};

export type LabAiJudgement = {
  id: string;
  label?: string | null;
  source?: string;
  failed?: boolean;
  reason?: string | null;
  points?: number;
  max?: number;
  criteria?: { id: string; text: string; points: number; met: boolean; evidence?: string | null }[];
};

export type LabAiLine = { who: "learner" | "character"; text: string };

export type LabAiSimRun = {
  level: "strong" | "average" | "weak";
  error?: string;
  overall?: number;
  dimensions?: Record<string, number>;
  page?: string | null;
  vars?: Record<string, unknown>;
  fired?: Record<string, number>;
  transcripts?: Record<string, LabAiLine[]>;
  hand_ins?: Record<string, string>;
  judgements?: LabAiJudgement[];
  problems?: string[];
};

export type LabAiSimulated = {
  scenario_key: string;
  runs: LabAiSimRun[];
  findings: { level: "error" | "warning" | "info"; message: string }[];
};

export type LabAiSimulateBody = {
  levels?: ("strong" | "average" | "weak")[];
  turns?: number;
  scenario_key?: string | null;
  content?: Record<string, unknown> | null;
  seed?: number;
};

/** One message to a live character of the draft, with the real model. Nothing is saved; nobody is charged. */
export function tryLabAiTurn(lab_id: string, body: LabAiTryBody): Promise<LabAiTried> {
  return apiPost<LabAiTried>(labSurfacePaths.aiTurn, { path: { lab_id }, body });
}

/** A model plays a strong, an average and a weak learner through the draft and the lab scores each. */
export function simulateLabAi(lab_id: string, body: LabAiSimulateBody): Promise<LabAiSimulated> {
  return apiPost<LabAiSimulated>(labSurfacePaths.aiSimulate, { path: { lab_id }, body });
}
