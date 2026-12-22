import { queryOptions } from "@tanstack/react-query";

import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from "@/lib/api/client";
import type { RequestBody, SuccessResponse } from "@/lib/api/operation-types";

/**
 * What the copilot and the CEO remember about the signed-in admin (`/admin/agents/memory`): how they like to work,
 * standing rules and current focus, never business data. Only the admin's own memory; pausing stops every admin
 * agent from reading or learning it. Needs the agents scopes, like the copilot (404 when the memory is off).
 */

type MemoryOp = "admin_agents_memory";
type AddOp = "admin_agents_memory_add";
type EditOp = "admin_agents_memory_edit";
type ForgetAllOp = "admin_agents_memory_forget_all";
type SettingsOp = "admin_agents_memory_settings";

export type AdminMemory = SuccessResponse<MemoryOp>;
export type AdminMemoryItem = AdminMemory["items"][number];
export type AdminMemoryKind = AdminMemoryItem["kind"];
export type AdminMemoryAdd = RequestBody<AddOp>;
export type AdminMemoryEdit = RequestBody<EditOp>;
export type AdminMemorySettings = RequestBody<SettingsOp>;
export type AdminMemoryForgotten = SuccessResponse<ForgetAllOp>;

const base = "admin/agents/memory";

export const adminMemoryKeys = {
  all: ["admin-agents", "memory"] as const,
};

export const adminMemoryQueries = {
  view: () =>
    queryOptions({
      queryKey: adminMemoryKeys.all,
      queryFn: () => apiGet<AdminMemory>(base),
      retry: false,
    }),
};

export function addAdminMemory(body: AdminMemoryAdd): Promise<AdminMemoryItem> {
  return apiPost<AdminMemoryItem>(base, { body });
}

export function editAdminMemory(memoryId: string, body: AdminMemoryEdit): Promise<AdminMemoryItem> {
  return apiPatch<AdminMemoryItem>(`${base}/{memory_id}`, { path: { memory_id: memoryId }, body });
}

export function confirmAdminMemory(memoryId: string): Promise<AdminMemoryItem> {
  return apiPost<AdminMemoryItem>(`${base}/{memory_id}/confirm`, { path: { memory_id: memoryId } });
}

export function forgetAdminMemory(memoryId: string): Promise<void> {
  return apiDelete<void>(`${base}/{memory_id}`, { path: { memory_id: memoryId } });
}

export function forgetAllAdminMemory(): Promise<AdminMemoryForgotten> {
  return apiDelete<AdminMemoryForgotten>(base);
}

export function setAdminMemoryEnabled(body: AdminMemorySettings): Promise<void> {
  return apiPut<void>(`${base}/settings`, { body });
}
