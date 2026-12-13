import { queryOptions } from "@tanstack/react-query";

import { apiDelete, apiGet, apiPost } from "@/lib/api/client";
import type { components } from "@/types/openapi";

/*
 * Content sources (`/admin/content-sources`): the import library behind the Blog Studio, the Course Studio
 * and the copilot. A source is a web page read with Firecrawl, an uploaded PDF / markdown / text file (the
 * original is kept privately in R2) or a web search. A source can hold several articles (`segments`):
 * `article` previews one verbatim, `importArticle` returns it with its images copied into the post's or
 * page's own assets, and `createBlogDrafts` turns the chosen ones into separate draft posts.
 */

export type ContentSource = components["schemas"]["SourceOut"];
export type ContentSourceDetail = components["schemas"]["SourceDetailOut"];
export type SourceSegment = components["schemas"]["SegmentOut"];
export type SourceArticle = components["schemas"]["ArticleOut"];
export type SourceList = components["schemas"]["SourceListOut"];
export type CreatedDraft = components["schemas"]["CreatedDraftOut"];
export type ImportTarget =
  | { target: "blog"; post_id: string }
  | { target: "course"; product_ref: string }
  | { target: "none" };

export const SOURCE_ACCEPT = ".pdf,.md,.markdown,.txt,application/pdf,text/markdown,text/plain";
/** Spreadsheets the copilot reads (describe / read / query); not offered by the content import. */
export const SHEET_ACCEPT = ".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv";
export const AGENT_SOURCE_ACCEPT = `${SOURCE_ACCEPT},${SHEET_ACCEPT}`;
export const SHEET_CONTENT_TYPES = ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "text/csv"];
export const SOURCE_MAX_BYTES = 20 * 1024 * 1024;

/** The chip kind for a file picked in the composer (before the API answers). */
export function fileChipKind(name: string): "pdf" | "md" | "txt" | "sheet" {
  const lower = name.toLowerCase();
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".xlsx") || lower.endsWith(".csv")) return "sheet";
  if (lower.endsWith(".txt")) return "txt";
  return "md";
}

export const contentSourceKeys = {
  all: ["content-sources"] as const,
  list: (kind: string | null, q: string) => [...contentSourceKeys.all, "list", kind, q] as const,
  detail: (id: string) => [...contentSourceKeys.all, "detail", id] as const,
  article: (id: string, segment: string | null) => [...contentSourceKeys.all, "article", id, segment] as const,
};

export const contentSourceQueries = {
  list: (kind: "url" | "file" | "search" | null, q: string) =>
    queryOptions({
      queryKey: contentSourceKeys.list(kind, q),
      queryFn: () =>
        apiGet<SourceList>("admin/content-sources", {
          query: { limit: 40, ...(kind ? { kind } : {}), ...(q.trim() ? { q: q.trim() } : {}) },
        }),
    }),
  detail: (id: string) =>
    queryOptions({
      queryKey: contentSourceKeys.detail(id),
      queryFn: () => apiGet<ContentSourceDetail>("admin/content-sources/{source_id}", { path: { source_id: id } }),
    }),
  article: (id: string, segment: string | null) =>
    queryOptions({
      queryKey: contentSourceKeys.article(id, segment),
      queryFn: () =>
        apiGet<SourceArticle>("admin/content-sources/{source_id}/article", {
          path: { source_id: id },
          query: segment ? { segment_id: segment } : {},
        }),
    }),
};

/** Read a web page (Firecrawl). A page read in the last day comes back from the library unless `refresh`. */
export function addSourceUrl(url: string, refresh = false): Promise<ContentSourceDetail> {
  return apiPost("admin/content-sources/url", { body: { url, refresh } });
}

/** Upload a PDF / markdown / text file; its text is extracted and split into articles server-side. */
export function uploadSource(file: File): Promise<ContentSourceDetail> {
  const query: Record<string, string> = { filename: file.name };
  if (file.type) query.content_type = file.type;
  return apiPost("admin/content-sources/upload", {
    query,
    headers: { "Content-Type": file.type || "application/octet-stream" },
    body: file,
  });
}

export function searchWeb(query: string, lang?: string): Promise<ContentSourceDetail> {
  return apiPost("admin/content-sources/search", { body: { query, limit: 8, ...(lang ? { lang } : {}) } });
}

export function importArticle(id: string, segment: string | null, target: ImportTarget): Promise<SourceArticle> {
  return apiPost("admin/content-sources/{source_id}/import", {
    path: { source_id: id },
    body: { segment_id: segment, ...target },
  });
}

export function createBlogDrafts(id: string, segmentIds: string[]): Promise<CreatedDraft[]> {
  return apiPost("admin/content-sources/{source_id}/blog-drafts", {
    path: { source_id: id },
    body: { segment_ids: segmentIds },
  });
}

export function deleteSource(id: string): Promise<void> {
  return apiDelete("admin/content-sources/{source_id}", { path: { source_id: id } });
}

export function sourceDownloadUrl(id: string): Promise<{ url: string }> {
  return apiGet("admin/content-sources/{source_id}/download-url", { path: { source_id: id } });
}

/** The chip kind for a source (copilot attachments and the library list). */
export function sourceChipKind(source: Pick<ContentSource, "kind" | "content_type">): "pdf" | "md" | "txt" | "sheet" | "url" | "search" {
  if (source.kind === "url") return "url";
  if (source.kind === "search") return "search";
  if (source.content_type === "application/pdf") return "pdf";
  if (source.content_type && SHEET_CONTENT_TYPES.includes(source.content_type)) return "sheet";
  if (source.content_type === "text/markdown") return "md";
  return "txt";
}

/** `[📎 source:<id> «title»]` markers the API appends to a message with attachments. */
const MARKER = /\[📎 source:([0-9a-f-]{36}) «([^»]*)»\]/g;

export function splitAttachmentMarkers(text: string): { text: string; attachments: { id: string; title: string }[] } {
  const attachments: { id: string; title: string }[] = [];
  const clean = text.replace(MARKER, (_, id: string, title: string) => {
    attachments.push({ id, title });
    return "";
  });
  return { text: clean.trim(), attachments };
}
