import { apiDelete, apiGet, apiPost } from "@/lib/api/client";

/** Where a saved report came from. */
export type ReportFileSource = "agent" | "table_export" | "report_editor" | "resource_report";
export type ReportFileKind = "xlsx" | "pdf" | "csv";

export type ReportFile = {
  file_id: string;
  title: string;
  filename: string;
  kind: ReportFileKind;
  source: ReportFileSource;
  size_bytes: number;
  created_at?: string | null;
  expires_at?: string | null;
  created_by?: string | null;
  mine: boolean;
  meta: Record<string, unknown>;
  /** The permissions needed to open it (SEC-03); null on files saved before they were recorded. */
  required_scopes?: string[] | null;
  /** The admin owns it or holds `admin:reports:manage`. */
  can_delete?: boolean;
};

export type ReportFilePage = { items: ReportFile[]; total: number };

export type ReportFileListParams = {
  query?: string;
  source?: ReportFileSource;
  kind?: ReportFileKind;
  mine?: boolean;
  offset?: number;
  limit?: number;
};

export const reportLibraryKeys = {
  all: ["report-library"] as const,
  list: (params: ReportFileListParams) => [...reportLibraryKeys.all, "list", params] as const,
};

/**
 * Saves an exported report to the reports library (private R2, kept 90 days): every table export, the PDF
 * editor and product reports call this after the download, so the team can find the file again.
 */
export function saveReportFile(input: {
  blob: Blob;
  filename: string;
  title: string;
  source: ReportFileSource;
  meta?: Record<string, unknown>;
  /** Permissions needed to open it (each must be the uploader's, else 422); empty = all the uploader's. */
  scopes?: string[];
}): Promise<ReportFile> {
  const form = new FormData();
  form.append("file", input.blob, input.filename);
  form.append("title", input.title.slice(0, 200) || input.filename);
  form.append("source", input.source);
  if (input.meta) form.append("meta", JSON.stringify(input.meta));
  if (input.scopes?.length) form.append("scopes", JSON.stringify(input.scopes));
  return apiPost("/admin/reports/files", { body: form });
}

export function listReportFiles(params: ReportFileListParams): Promise<ReportFilePage> {
  return apiGet("/admin/reports/files", { query: params });
}

export function getReportFileLink(fileId: string): Promise<{ file_id: string; filename: string; url: string; expires_in: number }> {
  return apiGet(`/admin/reports/files/${fileId}/link`);
}

export function deleteReportFile(fileId: string): Promise<void> {
  return apiDelete(`/admin/reports/files/${fileId}`);
}
