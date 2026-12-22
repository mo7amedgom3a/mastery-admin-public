import { toast } from "@/components/ui/toast";
import { ApiError, saveReportFile, type ReportFileSource } from "@/lib/api";
import { translate, useLangStore } from "@/lib/i18n";

export type SaveCopyInput = {
  blob: Blob;
  /** File name with its extension. */
  filename: string;
  title: string;
  source: ReportFileSource;
  /** Extra context kept with the file (rows, columns, range, filters); the page path is added. */
  meta?: Record<string, unknown>;
  /** Permissions an admin needs to open the copy (SEC-03); empty = all of yours. */
  scopes?: string[];
};

const EXTENSIONS = ["xlsx", "pdf", "csv"];

/**
 * Keeps a private copy of a downloaded export in the reports library (R2, 90 days). Best effort: the
 * download already happened, so a failed upload only warns. Resolves to true when the copy was saved.
 */
export async function saveReportCopy({ blob, filename, title, source, meta, scopes }: SaveCopyInput): Promise<boolean> {
  const t = (ar: string, en: string) => translate(useLangStore.getState().lang, ar, en);
  const extension = filename.split(".").pop()?.toLowerCase() ?? "";
  if (!EXTENSIONS.includes(extension) || blob.size === 0) return false;
  try {
    await saveReportFile({ blob, filename, title, source, scopes, meta: { page: window.location.pathname, ...meta } });
    return true;
  } catch (error) {
    // 422: a picked permission is not the admin's own (SEC-03).
    const reason = error instanceof ApiError && error.status === 422 ? `${error.message} · ` : "";
    toast.warning(t("تعذّر حفظ نسخة في مكتبة التقارير", "Couldn't save a copy to the reports library"), reason + t("تم تنزيل الملف على جهازك.", "The file was downloaded to your device."));
    return false;
  }
}

/** File name with a date stamp, e.g. `orders-2026-12-14.xlsx`. */
export function stampedName(base: string, extension: "xlsx" | "pdf" | "csv"): string {
  const clean = base.replace(/\.(xlsx|pdf|csv)$/i, "");
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return `${clean}-${day}.${extension}`;
}
