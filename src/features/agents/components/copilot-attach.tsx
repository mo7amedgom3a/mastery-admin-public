import { useEffect, useState } from "react";
import { Link2, Paperclip } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { AttachmentChips } from "@/components/ai/attachment-chips";
import { UserBubble } from "@/components/ai/chat-thread";
import { UploadZone, type UploadItem } from "@/components/ai/upload-zone";
import { ApiError } from "@/lib/api/client";
import {
  AGENT_SOURCE_ACCEPT,
  fileChipKind,
  SOURCE_MAX_BYTES,
  addSourceUrl,
  sourceChipKind,
  splitAttachmentMarkers,
  uploadSource,
  type ContentSourceDetail,
} from "@/lib/api/content-sources";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n";
import { useCopilot, type CopilotAttachment } from "../store";
import { splitMentionMarkers } from "../mentions";
import { MentionChips } from "./copilot-mentions";

/*
 * Attachments for the copilot: PDF / Excel (.xlsx) / CSV / markdown / text files and web pages become content sources (the same
 * library the Studios import from) and go with the next message as ids; the agent reads them with
 * `sources.read`. The API appends `[📎 source:<id> «title»]` to the stored message, shown here as chips.
 */

export const MAX_ATTACHMENTS = 5;

function errorText(error: unknown, fallback: string): string {
  if (error instanceof ApiError && typeof error.message === "string" && error.message) return error.message;
  return fallback;
}

let counter = 0;
const tempId = () => `att-${Date.now().toString(36)}-${(counter++).toString(36)}`;

function readyChip(id: string, source: ContentSourceDetail): CopilotAttachment {
  return { id, sourceId: source.source_id, title: source.title, kind: sourceChipKind(source), status: "ready" };
}

/** The paperclip in the composer: opens the attach panel. */
export function AttachButton({ open, onToggle, disabled }: { open: boolean; onToggle: () => void; disabled?: boolean }) {
  const t = useT();
  return (
    <button
      type="button"
      aria-label={t("إرفاق ملف أو رابط", "Attach a file or link")}
      aria-expanded={open}
      disabled={disabled}
      onClick={onToggle}
      className={cn(
        "mb-0.5 grid size-8 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-fg-muted",
        "transition-[background-color,color] duration-150 hover:bg-[var(--fill-soft)] hover:text-fg",
        "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-[var(--focus)] disabled:opacity-40",
        open && "bg-[var(--fill-soft)] text-[var(--agent)]",
      )}
    >
      <Paperclip className="size-4" />
    </button>
  );
}

/** Upload zone + "read a link" form above the composer. */
export function AttachPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const { attachments, setAttachments } = useCopilot();
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [url, setUrl] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);
  const full = attachments.length >= MAX_ATTACHMENTS;

  const patchUpload = (id: string, patch: Partial<UploadItem>) =>
    setUploads((list) => list.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  const onFiles = (files: File[]) => {
    for (const file of files.slice(0, MAX_ATTACHMENTS - attachments.length)) {
      const id = tempId();
      setUploads((list) => [...list, { id, name: file.name, size: file.size, progress: 0.35, status: "uploading" }]);
      setAttachments((list) => [...list, { id, title: file.name, kind: fileChipKind(file.name), status: "loading" }]);
      // The request uploads and reads in one go: show it as reading once the bytes are sent.
      const reading = window.setTimeout(() => patchUpload(id, { progress: 1, status: "reading" }), 600);
      uploadSource(file)
        .then((source) => {
          patchUpload(id, {
            progress: 1,
            status: "done",
            detail:
              sourceChipKind(source) === "sheet"
                ? t(`${source.page_count ?? 1} ورقة`, `${source.page_count ?? 1} ${source.page_count === 1 ? "sheet" : "sheets"}`)
                : [
                    source.page_count ? t(`${source.page_count} صفحة`, `${source.page_count} pages`) : null,
                    t(`${source.word_count.toLocaleString()} كلمة`, `${source.word_count.toLocaleString()} words`),
                  ].filter(Boolean).join(" · "),
          });
          setAttachments((list) => list.map((item) => (item.id === id ? readyChip(id, source) : item)));
        })
        .catch((error: unknown) => {
          const message = errorText(error, t("تعذّر رفع الملف", "Could not upload the file"));
          patchUpload(id, { status: "error", error: message });
          setAttachments((list) => list.filter((item) => item.id !== id));
        })
        .finally(() => window.clearTimeout(reading));
    }
  };

  const addUrl = () => {
    const link = url.trim();
    if (!link) return;
    const id = tempId();
    setUrl("");
    setUrlError(null);
    setAttachments((list) => [...list, { id, title: link.replace(/^https?:\/\//, "").slice(0, 60), kind: "url", status: "loading" }]);
    addSourceUrl(link)
      .then((source) => setAttachments((list) => list.map((item) => (item.id === id ? readyChip(id, source) : item))))
      .catch((error: unknown) => {
        setUrlError(errorText(error, t("تعذّرت قراءة الصفحة", "Could not read the page")));
        setAttachments((list) => list.filter((item) => item.id !== id));
      });
  };

  return (
    <AnimatePresence initial={false}>
      {open ? (
        <motion.div
          key="attach"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 6, transition: { duration: 0.12 } }}
          transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
          className="mx-3 mb-1 flex flex-col gap-2 rounded-[18px] bg-surface p-2.5 ring-1 ring-line"
        >
          <UploadZone
            accept={AGENT_SOURCE_ACCEPT}
            maxBytes={SOURCE_MAX_BYTES}
            multiple
            disabled={full}
            items={uploads}
            onFiles={onFiles}
            onRemove={(id) => {
              setUploads((list) => list.filter((item) => item.id !== id));
              setAttachments((list) => list.filter((item) => item.id !== id));
            }}
            labels={{
              title: t("أفلت ملف PDF أو Excel أو CSV أو نص", "Drop a PDF, Excel, CSV or text file"),
              hint: t("حتى 20 م.ب · يقرؤه المساعد ويستشهد بصفحاته، ويحلّل أوراق Excel", "Up to 20 MB · the assistant reads it, cites its pages and analyses Excel sheets"),
              browse: t("اختر ملفاً", "Choose a file"),
              tooLarge: t("الملف أكبر من 20 م.ب", "The file is over 20 MB"),
              wrongType: t("نوع غير مدعوم (PDF / XLSX / CSV / MD / TXT فقط)", "Unsupported type (PDF / XLSX / CSV / MD / TXT only)"),
              uploading: t("يرفع…", "Uploading…"),
              reading: t("يقرأ الملف…", "Reading…"),
              done: t("جاهز", "Ready"),
              remove: t("إزالة", "Remove"),
            }}
          />
          <form
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              addUrl();
            }}
          >
            <span className="relative min-w-0 flex-1">
              <Link2 className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-muted" />
              <input
                dir="ltr"
                type="url"
                inputMode="url"
                value={url}
                disabled={full}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://…"
                aria-label={t("رابط صفحة ليقرأها المساعد", "A page link for the assistant to read")}
                className="ma-input h-8 w-full ps-8 text-[13px]"
              />
            </span>
            <button type="submit" className="ma-sblock__btn h-8" disabled={!url.trim() || full}>
              {t("قراءة الرابط", "Read link")}
            </button>
            <button type="button" className="ma-sblock__btn h-8" onClick={onClose}>
              {t("تم", "Done")}
            </button>
          </form>
          {urlError ? <p className="m-0 text-[12px] text-[var(--danger)]">{urlError}</p> : null}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

/** Chips of what goes with the next message. */
export function PendingAttachments() {
  const t = useT();
  const { attachments, setAttachments } = useCopilot();
  if (!attachments.length) return null;
  return (
    <div className="px-2 pt-1.5 pb-1">
      <AttachmentChips
        items={attachments}
        removeLabel={t("إزالة المرفق", "Remove attachment")}
        onRemove={(id) => setAttachments((list) => list.filter((item) => item.id !== id))}
      />
    </div>
  );
}

/** Sends a message a page prepared (the Studio's "write with AI") once the panel is open. */
export function ComposeRunner({ onCompose }: { onCompose: (text: string, send: boolean) => void }) {
  const compose = useCopilot((state) => state.compose);
  useEffect(() => {
    // Read and clear from the store, not the rendered value: StrictMode re-runs this effect with the
    // same `compose`, and sending it twice starts a second run without the attachments.
    const pending = useCopilot.getState().compose;
    if (!pending) return;
    useCopilot.getState().clearCompose();
    onCompose(pending.text, pending.send);
  }, [compose, onCompose]);
  return null;
}

/** The admin's message, with its mention and attachment markers as chips under the bubble. */
export function UserMessage({ text, fresh }: { text: string; fresh?: boolean }) {
  const t = useT();
  const split = splitAttachmentMarkers(text);
  const { text: clean, mentions } = splitMentionMarkers(split.text);
  const attachments = split.attachments;
  return (
    <div className="flex flex-col items-end gap-1.5 self-end">
      {clean ? <UserBubble text={clean} fresh={fresh} /> : null}
      {mentions.length ? <MentionChips items={mentions} className="justify-end" /> : null}
      {attachments.length ? (
        <AttachmentChips
          items={attachments.map((item) => ({ id: item.id, title: item.title, kind: "txt" as const, status: "ready" as const }))}
          removeLabel={t("إزالة", "Remove")}
        />
      ) : null}
    </div>
  );
}
