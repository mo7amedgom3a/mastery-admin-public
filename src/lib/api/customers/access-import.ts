import { apiPost } from "@/lib/api/client";

/** One row of the uploaded sheet. */
export type AccessImportRow = { email: string; full_name?: string | null; phone?: string | null };

export type AccessImportOutcome = "already_owned" | "granted" | "created_granted" | "invalid" | "failed";

export type AccessImportRowResult = {
  row: number;
  email: string;
  outcome: AccessImportOutcome;
  customer_id?: string | null;
  order_id?: string | null;
  message?: string | null;
};

export type AccessImportSummary = Record<AccessImportOutcome | "total", number>;

export type AccessImportResult = {
  product_id: string;
  dry_run: boolean;
  summary: AccessImportSummary;
  results: AccessImportRowResult[];
};

/** The server takes at most 500 rows per call. */
export const ACCESS_IMPORT_CHUNK = 500;

/**
 * Give one product to a list of customers by email (`POST /admin/access-imports/grants`): owners are left alone,
 * accounts without access are granted, missing accounts are created then granted. `dry_run` only previews.
 * Larger lists are sent in chunks and merged into one report (row numbers stay those of the whole list).
 */
export async function importAccessGrants(body: {
  product_id: string;
  reason: string;
  rows: AccessImportRow[];
  dry_run: boolean;
}): Promise<AccessImportResult> {
  const summary: AccessImportSummary = { total: 0, already_owned: 0, granted: 0, created_granted: 0, invalid: 0, failed: 0 };
  const results: AccessImportRowResult[] = [];
  for (let start = 0; start < body.rows.length; start += ACCESS_IMPORT_CHUNK) {
    const chunk = body.rows.slice(start, start + ACCESS_IMPORT_CHUNK);
    const part = await apiPost<AccessImportResult>("/admin/access-imports/grants", { body: { ...body, rows: chunk } });
    for (const key of Object.keys(summary) as (keyof AccessImportSummary)[]) summary[key] += part.summary[key] ?? 0;
    results.push(...part.results.map((item) => ({ ...item, row: item.row + start })));
  }
  return { product_id: body.product_id, dry_run: body.dry_run, summary, results };
}
