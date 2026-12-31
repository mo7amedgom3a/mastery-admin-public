import { queryOptions } from "@tanstack/react-query";

import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from "@/lib/api/client";
import type { ChangeRequest, QualityCheck } from "@/lib/api/learning/lab-ai";
import type { BlockDocument } from "@/lib/api/learning/labs";

/**
 * The UI template library (`/admin/labs/ui-templates`): custom lab UI written once and used in many
 * labs. A template is files (HTML, CSS, JS), a form of settings the code reads as `lab.props`, and
 * the events and variables it needs. A draft is edited freely; publishing goes only through a change
 * request (checks, AI code review, then a person approves). Using an approved version in a lab copies
 * it into a `surface` block stamped with the template key, version and a fingerprint of the code.
 */

export const labUiTemplatePaths = {
  list: "admin/labs/ui-templates",
  catalog: "admin/labs/ui-templates/catalog",
  preview: "admin/labs/ui-templates/preview",
  play: "admin/labs/ui-templates/play",
  detail: "admin/labs/ui-templates/{template_id}",
  draft: "admin/labs/ui-templates/{template_id}/draft",
  check: "admin/labs/ui-templates/{template_id}/check",
  requestPublish: "admin/labs/ui-templates/{template_id}/request-publish",
  status: "admin/labs/ui-templates/{template_id}/status",
  versions: "admin/labs/ui-templates/{template_id}/versions",
  version: "admin/labs/ui-templates/{template_id}/versions/{version_no}",
  restore: "admin/labs/ui-templates/{template_id}/versions/{version_no}/restore",
  use: "admin/labs/{lab_id}/document/templates",
  refresh: "admin/labs/{lab_id}/document/templates/{block_id}/refresh",
} as const;

export type UiTemplateText = { ar: string; en?: string | null };
export type UiTemplateStatus = "draft" | "published" | "archived";
export type UiTemplateCategory = "chat" | "data" | "document" | "game" | "dashboard" | "form" | "result" | "custom";
export type UiTemplateScope = "block" | "page" | "result";
export type UiTemplateIssue = { path: string; message: string; level: "error" | "warning" | string };

export type UiTemplateSummary = {
  template_id: string;
  key: string;
  status: UiTemplateStatus;
  name: UiTemplateText;
  description: UiTemplateText;
  category: UiTemplateCategory | string;
  icon: string;
  scope: UiTemplateScope | string;
  draft_revision: number;
  published_version: number | null;
  created_at: string;
  updated_at: string;
  published_at: string | null;
};

/** The draft of a template (`TemplateDefinition` on the server). */
export type UiTemplateDefinition = {
  schema_version?: number;
  scope: UiTemplateScope;
  files: Record<string, string>;
  libs: string[];
  settings_schema: Record<string, unknown>;
  defaults: Record<string, unknown>;
  events: Record<string, unknown>[];
  variables: Record<string, unknown>[];
  expose: string[];
  height: number;
  fallback?: string | null;
  usage?: string | null;
};

export type UiTemplateDetail = {
  template: UiTemplateSummary;
  definition: UiTemplateDefinition;
  has_unpublished_changes: boolean;
  issues: UiTemplateIssue[];
  /** JSON Schema of the definition: the editor draws the events and variables forms from it. */
  definition_schema: Record<string, unknown>;
};

export type UiTemplateList = { items: UiTemplateSummary[]; categories: string[] };

export type UiTemplateVersion = {
  version: number;
  template_version_id: string;
  checksum: string;
  code_sha: string;
  changelog: string | null;
  published_at: string;
  published_by: string | null;
  content?: { card?: Record<string, unknown>; definition?: UiTemplateDefinition } | null;
};

/** One approved template as the lab builder offers it. */
export type UiTemplateCatalogEntry = {
  template: string;
  version: number;
  label: UiTemplateText;
  description: UiTemplateText;
  category: string;
  icon: string;
  scope: string;
  usage?: string | null;
  settings_schema: Record<string, unknown>;
  /** The `surface` block props a use starts from (with the template stamp). */
  props: Record<string, unknown>;
  contract: { events: Record<string, unknown>[]; variables: Record<string, unknown>[] };
};

export type UiTemplateCard = { key: string; name: UiTemplateText; description?: UiTemplateText; category?: string; icon?: string };
export type UiTemplateCreateInput = UiTemplateCard & { definition?: UiTemplateDefinition | null };
export type UiTemplateCardInput = Partial<UiTemplateCard>;

export type UiTemplatePreviewInput = {
  card: Record<string, unknown>;
  definition: UiTemplateDefinition | Record<string, unknown>;
  settings?: Record<string, unknown> | null;
};
export type UiTemplatePreview = { content: Record<string, unknown>; errors: UiTemplateIssue[]; warnings: UiTemplateIssue[] };
export type UiTemplatePlayed = {
  seed: number;
  page: string | null;
  vars: Record<string, unknown>;
  metrics: Record<string, unknown>;
  fired: Record<string, number>;
  steps: { type?: string; page?: string | null; refused?: string; ignored?: boolean; ended?: boolean }[];
  state: Record<string, unknown> | null;
};

export type UiTemplateUseInput = {
  key: string;
  page_id?: string | null;
  parent_id?: string | null;
  index?: number | null;
  version?: number | null;
  settings?: Record<string, unknown> | null;
  base_revision: number;
  scenario_key?: string | null;
};

export type UiTemplatesParams = { status?: UiTemplateStatus; category?: string; q?: string };

export const labUiTemplateKeys = {
  all: ["labs", "ui-templates"] as const,
  list: (params: UiTemplatesParams = {}) => [...labUiTemplateKeys.all, "list", params] as const,
  catalog: () => [...labUiTemplateKeys.all, "catalog"] as const,
  detail: (template_id: string) => [...labUiTemplateKeys.all, "detail", template_id] as const,
  versions: (template_id: string) => [...labUiTemplateKeys.all, "versions", template_id] as const,
  version: (template_id: string, version_no: number) => [...labUiTemplateKeys.all, "version", template_id, version_no] as const,
};

export function listUiTemplates(params: UiTemplatesParams = {}): Promise<UiTemplateList> {
  return apiGet<UiTemplateList>(labUiTemplatePaths.list, { query: params });
}

export function getUiTemplate(template_id: string): Promise<UiTemplateDetail> {
  return apiGet<UiTemplateDetail>(labUiTemplatePaths.detail, { path: { template_id } });
}

export function getUiTemplateVersion(template_id: string, version_no: number): Promise<UiTemplateVersion> {
  return apiGet<UiTemplateVersion>(labUiTemplatePaths.version, { path: { template_id, version_no } });
}

export const labUiTemplateQueries = {
  list: (params: UiTemplatesParams = {}) =>
    queryOptions({ queryKey: labUiTemplateKeys.list(params), queryFn: () => listUiTemplates(params) }),
  /** Approved templates only, with their code: what the lab builder's palette offers. */
  catalog: () =>
    queryOptions({
      queryKey: labUiTemplateKeys.catalog(),
      queryFn: () => apiGet<{ items: UiTemplateCatalogEntry[] }>(labUiTemplatePaths.catalog),
      staleTime: 60_000,
    }),
  detail: (template_id: string) =>
    queryOptions({ queryKey: labUiTemplateKeys.detail(template_id), queryFn: () => getUiTemplate(template_id), enabled: !!template_id }),
  versions: (template_id: string) =>
    queryOptions({
      queryKey: labUiTemplateKeys.versions(template_id),
      queryFn: () => apiGet<{ items: UiTemplateVersion[] }>(labUiTemplatePaths.versions, { path: { template_id } }),
      enabled: !!template_id,
    }),
  version: (template_id: string, version_no: number) =>
    queryOptions({
      queryKey: labUiTemplateKeys.version(template_id, version_no),
      queryFn: () => getUiTemplateVersion(template_id, version_no),
      enabled: !!template_id && version_no > 0,
      staleTime: Infinity,
    }),
};

export function createUiTemplate(body: UiTemplateCreateInput): Promise<UiTemplateDetail> {
  return apiPost<UiTemplateDetail>(labUiTemplatePaths.list, { body });
}

export function updateUiTemplate(template_id: string, body: UiTemplateCardInput): Promise<UiTemplateDetail> {
  return apiPatch<UiTemplateDetail>(labUiTemplatePaths.detail, { path: { template_id }, body });
}

/** Save the draft; 409 when someone saved after `base_revision`. */
export function saveUiTemplateDraft(template_id: string, definition: UiTemplateDefinition, base_revision: number): Promise<UiTemplateDetail> {
  return apiPut<UiTemplateDetail>(labUiTemplatePaths.draft, { path: { template_id }, body: { definition, base_revision } });
}

export function checkUiTemplate(template_id: string): Promise<QualityCheck> {
  return apiPost<QualityCheck>(labUiTemplatePaths.check, { path: { template_id } });
}

/** Ask a person to approve the draft: the checks and the AI code review run now. */
export function requestUiTemplatePublish(template_id: string, summary: string, changelog?: string | null): Promise<ChangeRequest> {
  return apiPost<ChangeRequest>(labUiTemplatePaths.requestPublish, { path: { template_id }, body: { summary, changelog: changelog || null } });
}

export function setUiTemplateStatus(template_id: string, status: "draft" | "archived"): Promise<UiTemplateDetail> {
  return apiPost<UiTemplateDetail>(labUiTemplatePaths.status, { path: { template_id }, body: { status } });
}

/** Deletes a template that was never published; a published one is archived instead. */
export function deleteUiTemplate(template_id: string): Promise<void> {
  return apiDelete<void>(labUiTemplatePaths.detail, { path: { template_id } });
}

export function restoreUiTemplateVersion(template_id: string, version_no: number): Promise<UiTemplateDetail> {
  return apiPost<UiTemplateDetail>(labUiTemplatePaths.restore, { path: { template_id, version_no } });
}

/** A draft (saved or not) as a one-page scenario for the preview frame, with what its check says. */
export function previewUiTemplate(body: UiTemplatePreviewInput, signal?: AbortSignal): Promise<UiTemplatePreview> {
  return apiPost<UiTemplatePreview>(labUiTemplatePaths.preview, { body, signal });
}

/** Play learner actions on a template draft through the real engine. Nothing is saved. */
export function playUiTemplate(body: UiTemplatePreviewInput & { actions: Record<string, unknown>[] }): Promise<UiTemplatePlayed> {
  return apiPost<UiTemplatePlayed>(labUiTemplatePaths.play, { body });
}

/** Put an approved template on a lab page (a `surface` block plus the events and variables the scenario lacks). */
export function addUiTemplateToLab(lab_id: string, body: UiTemplateUseInput): Promise<BlockDocument> {
  return apiPost<BlockDocument>(labUiTemplatePaths.use, { path: { lab_id }, body });
}

/** Move a template block to the newest approved version; its settings are kept. */
export function refreshUiTemplateBlock(
  lab_id: string,
  block_id: string,
  body: { base_revision: number; scenario_key?: string | null; version?: number | null },
): Promise<BlockDocument> {
  return apiPost<BlockDocument>(labUiTemplatePaths.refresh, { path: { lab_id, block_id }, body });
}
