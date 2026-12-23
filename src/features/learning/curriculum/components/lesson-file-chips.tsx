import { FileText, FileVideo } from "lucide-react";

import { useT } from "@/lib/i18n";
import type { LessonFile } from "@/lib/api/learning/curriculum";

/** The files the LMS holds for a lesson: names only, the files themselves stay in the LMS. */
export function LessonFileChips({ files }: { files?: LessonFile[] }) {
  const t = useT();
  return (files ?? []).map((file, index) => {
    const Icon = file.kind === "video" ? FileVideo : FileText;
    const name = file.name || t("ملف بدون اسم", "Unnamed file");
    return (
      <span
        key={`${file.file_id}-${index}`}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "4px",
          maxWidth: "260px",
          padding: "2px 8px",
          background: "var(--surface)",
          border: "1px solid var(--line)",
          borderRadius: "var(--radius-pill)",
          fontSize: "11px",
          color: "var(--text-muted)",
        }}
        title={`${t("ملف في نظام LMS", "File in the LMS")}: ${name}`}
      >
        <Icon size={11} style={{ flexShrink: 0 }} aria-hidden />
        <bdi style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</bdi>
      </span>
    );
  });
}
