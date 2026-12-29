/**
 * A file the agent made (an Excel sheet or a PDF report in the Mastery style): kind, title, size and a
 * download button. The file is private: the button asks the API for a short-lived link (owner only)
 * and opens it, so a link copied from history never leaks the file.
 */
import { FileSpreadsheet, FileText } from "lucide-react";
import { useState } from "react";

import { Icon } from "@/components/ui/icon";
import { toast } from "@/components/ui/toast";
import { apiDate } from "@/lib/dates";
import { ApiError } from "@/lib/api/client";
import { agentFileLink, type AgentFile } from "@/lib/api/agents/agents";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n";

function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(size < 10 * 1024 ? 1 : 0)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function FileCard({ file }: { file: AgentFile }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const expired = file.expires_at ? apiDate(file.expires_at).getTime() < openedAt : false;
  const sheet = file.kind === "xlsx";
  const KindIcon = sheet ? FileSpreadsheet : FileText;

  const download = async () => {
    setBusy(true);
    try {
      const link = await agentFileLink(file.id);
      const anchor = document.createElement("a");
      anchor.href = link.url;
      anchor.download = link.filename;
      anchor.rel = "noopener";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (error) {
      const gone = error instanceof ApiError && (error.status === 404 || error.status === 410);
      toast.error(gone ? t("انتهت صلاحية الملف؛ اطلب من المساعد إنشاءه من جديد.", "This file expired; ask the assistant to make it again.") : t("تعذّر تنزيل الملف", "The download failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3" data-testid="agent-file" data-kind={file.kind}>
      <span
        className={cn(
          "grid size-10 shrink-0 place-items-center rounded-xl",
          sheet ? "bg-[color-mix(in_oklab,var(--teal)_18%,var(--surface))] text-[color-mix(in_oklab,var(--teal)_65%,var(--text))]" : "bg-[color-mix(in_oklab,var(--coral)_16%,var(--surface))] text-[var(--coral)]",
        )}
        aria-hidden="true"
      >
        <KindIcon className="size-5" />
      </span>
      <div className="grid min-w-0 flex-1 gap-0.5">
        <span dir="auto" className="truncate text-[14px] font-bold text-fg">
          {file.title}
        </span>
        <span className="text-[12px] text-fg-muted">
          {sheet ? t("ملف Excel", "Excel sheet") : t("تقرير PDF", "PDF report")} · {formatBytes(file.size)}
          {expired ? ` · ${t("منتهي الصلاحية", "expired")}` : ""}
        </span>
      </div>
      <button
        type="button"
        onClick={download}
        disabled={busy || expired}
        className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[var(--ink,#17161b)] px-3.5 py-1.5 text-[13px] font-bold text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-[var(--focus)] disabled:cursor-default disabled:opacity-50"
      >
        <Icon name="download" className="size-4" />
        {busy ? t("يجهّز…", "Preparing…") : t("تنزيل", "Download")}
      </button>
    </div>
  );
}
