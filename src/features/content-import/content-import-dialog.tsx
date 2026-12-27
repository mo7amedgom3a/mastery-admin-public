import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ExternalLink,
  FileText,
  Globe,
  Library,
  Link2,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";

import { AttachmentChips } from "@/components/ai/attachment-chips";
import { StateLoading, type LoadingStep } from "@/components/ai/state-loading";
import { UploadZone, type UploadItem } from "@/components/ai/upload-zone";
import { Button, ErrorAlert } from "@/components/ui/kit";
import { toast } from "@/components/ui/toast";
import { AgentMarkdown } from "@/features/agents/components/agent-markdown";
import { ApiError } from "@/lib/api/client";
import {
  SOURCE_ACCEPT,
  SOURCE_MAX_BYTES,
  addSourceUrl,
  contentSourceKeys,
  contentSourceQueries,
  createBlogDrafts,
  deleteSource,
  importArticle,
  searchWeb,
  sourceChipKind,
  uploadSource,
  type ContentSource,
  type ContentSourceDetail,
  type CreatedDraft,
  type ImportTarget,
  type SourceArticle,
  type SourceSegment,
} from "@/lib/api/content-sources";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";

/*
 * "Import from a link or file" for the Blog Studio and the Course Studio. Pick a source (a page read with
 * Firecrawl, an uploaded PDF / markdown / text file, a web search result, or one from the library), choose
 * the article when the source holds several, then either import it AS IS (verbatim, images copied into this
 * post's or page's assets) or hand it to the AI agent to write an original draft from it.
 */

export type ImportApplyOptions = { mode: "replace" | "append"; updateMeta: boolean };

export type ContentImportDialogProps = {
  open: boolean;
  onClose: () => void;
  target: Exclude<ImportTarget, { target: "none" }>;
  /** Blog: other articles of the same source can become their own draft posts. */
  allowDrafts?: boolean;
  /** Put the article into the editor (the studio parses the markdown with its own editor). */
  onInsert: (article: SourceArticle, options: ImportApplyOptions) => Promise<void> | void;
  /** "Write with AI": the studio opens its agent with the source attached. */
  onWriteWithAI: (request: { source: ContentSourceDetail; segment: SourceSegment | null; instructions: string }) => void;
  onDraftsCreated?: (drafts: CreatedDraft[]) => void;
};

type Tab = "url" | "file" | "search" | "library";

function message(error: unknown, fallback: string): string {
  return error instanceof ApiError && error.message ? error.message : fallback;
}

function domain(url: string | null | undefined): string {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function ContentImportDialog({
  open,
  onClose,
  target,
  allowDrafts = false,
  onInsert,
  onWriteWithAI,
  onDraftsCreated,
}: ContentImportDialogProps) {
  const t = useT();
  const [tab, setTab] = useState<Tab>("url");
  const [sourceId, setSourceId] = useState<string | null>(null);

  if (!open) return null;
  const close = () => {
    setSourceId(null);
    onClose();
  };

  const tabs: [Tab, string, string, typeof Link2][] = [
    ["url", "رابط", "Link", Link2],
    ["file", "ملف", "File", Upload],
    ["search", "بحث في الويب", "Web search", Search],
    ["library", "المكتبة", "Library", Library],
  ];

  return (
    <div className="ma-backdrop" onMouseDown={(event) => event.target === event.currentTarget && close()}>
      <div
        className="ma-studio-dialog"
        style={{ inlineSize: "min(980px, calc(100vw - 32px))", maxBlockSize: "calc(100vh - 48px)", overflow: "auto" }}
        role="dialog"
        aria-modal="true"
        aria-label={t("استيراد من رابط أو ملف", "Import from a link or file")}
        onKeyDown={(event) => event.key === "Escape" && close()}
      >
        <div className="ma-studio-dialog__head">
          <div className="flex items-center gap-2.5">
            <div className="ma-blog-dialog__icon">
              <Globe size={20} />
            </div>
            <div>
              <strong className="block text-[16px]">{t("استيراد من رابط أو ملف", "Import from a link or file")}</strong>
              <p className="ma-studio-dialog__text m-0 text-[12px]">
                {t(
                  "اقرأ صفحة ويب أو ملف PDF أو Markdown، ثم استورد المقال كما هو أو دع المساعد يكتب منه مسودة جديدة.",
                  "Read a web page, PDF or Markdown file, then import the article as is or let the agent write a new draft from it.",
                )}
              </p>
            </div>
          </div>
          <button type="button" className="ma-sblock__btn" onClick={close} aria-label={t("إغلاق", "Close")}>
            ×
          </button>
        </div>

        {sourceId ? (
          <SourceReview
            sourceId={sourceId}
            target={target}
            allowDrafts={allowDrafts}
            onBack={() => setSourceId(null)}
            onInsert={async (article, options) => {
              await onInsert(article, options);
            }}
            onWriteWithAI={(request) => {
              onWriteWithAI(request);
              close();
            }}
            onDraftsCreated={onDraftsCreated}
            onDone={close}
          />
        ) : (
          <>
            <div role="tablist" className="flex flex-wrap gap-1.5">
              {tabs.map(([key, ar, en, TabIcon]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  onClick={() => setTab(key)}
                  className={cn("ma-sblock__btn inline-flex items-center gap-1.5", tab === key && "is-active")}
                  style={tab === key ? { background: "var(--fill-strong, var(--fill-soft))", color: "var(--fg)" } : undefined}
                >
                  <TabIcon size={14} aria-hidden /> {t(ar, en)}
                </button>
              ))}
            </div>
            {tab === "url" ? <UrlPane onSource={setSourceId} /> : null}
            {tab === "file" ? <FilePane onSource={setSourceId} /> : null}
            {tab === "search" ? <SearchPane onSource={setSourceId} /> : null}
            {tab === "library" ? <LibraryPane onSource={setSourceId} /> : null}
          </>
        )}
      </div>
    </div>
  );
}

// ---- picking a source ------------------------------------------------------------------------------

function useRemember() {
  const queryClient = useQueryClient();
  return (source: ContentSourceDetail) => {
    queryClient.setQueryData(contentSourceKeys.detail(source.source_id), source);
    void queryClient.invalidateQueries({ queryKey: [...contentSourceKeys.all, "list"] });
  };
}

function UrlPane({ onSource }: { onSource: (id: string) => void }) {
  const t = useT();
  const remember = useRemember();
  const [url, setUrl] = useState("");
  const [startedAt, setStartedAt] = useState<number | undefined>();
  const read = useMutation({
    mutationFn: (link: string) => addSourceUrl(link),
    onMutate: () => setStartedAt(Date.now()),
    onSuccess: (source) => {
      remember(source);
      onSource(source.source_id);
    },
  });
  const steps: LoadingStep[] = [
    { key: "fetch", label: t("قراءة الصفحة", "Reading the page"), status: read.isPending ? "running" : read.isError ? "error" : "pending" },
    { key: "split", label: t("استخراج المقالات وتنظيفها", "Finding and cleaning the articles"), status: "pending" },
  ];
  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (url.trim()) read.mutate(url.trim());
        }}
      >
        <input
          dir="ltr"
          type="url"
          inputMode="url"
          className="ma-input min-w-[260px] flex-1"
          placeholder="https://thabithejazi.com/p/article-1"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          aria-label={t("رابط الصفحة", "Page link")}
          autoFocus
        />
        <Button kind="primary" type="submit" icon="arrowForward" label={t("قراءة الصفحة", "Read the page")} disabled={!url.trim() || read.isPending} />
      </form>
      <p className="m-0 text-[12px] text-fg-muted">
        {t(
          "تُقرأ الصفحة عبر Firecrawl (المحتوى الرئيسي فقط). الصفحة المقروءة اليوم تُستخدم من المكتبة دون تكلفة.",
          "The page is read with Firecrawl (main content only). A page read today comes from the library at no cost.",
        )}
      </p>
      {read.isPending ? <StateLoading steps={steps} startedAt={startedAt} labels={{ elapsed: (s) => t(`${s} ث`, `${s}s`) }} /> : null}
      {read.isError ? <ErrorAlert error={message(read.error, t("تعذّرت قراءة الصفحة", "Could not read the page"))} /> : null}
    </div>
  );
}

function FilePane({ onSource }: { onSource: (id: string) => void }) {
  const t = useT();
  const remember = useRemember();
  const [items, setItems] = useState<UploadItem[]>([]);
  const patch = (id: string, next: Partial<UploadItem>) =>
    setItems((list) => list.map((item) => (item.id === id ? { ...item, ...next } : item)));

  const onFiles = (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const id = `${Date.now()}`;
    setItems((list) => [...list.filter((item) => item.status === "error"), { id, name: file.name, size: file.size, progress: 0.4, status: "uploading" }]);
    const reading = window.setTimeout(() => patch(id, { progress: 1, status: "reading" }), 700);
    uploadSource(file)
      .then((source) => {
        patch(id, { status: "done", progress: 1 });
        remember(source);
        onSource(source.source_id);
      })
      .catch((error: unknown) => patch(id, { status: "error", error: message(error, t("تعذّر رفع الملف", "Could not upload the file")) }))
      .finally(() => window.clearTimeout(reading));
  };

  return (
    <div className="flex flex-col gap-2">
      <UploadZone
        accept={SOURCE_ACCEPT}
        maxBytes={SOURCE_MAX_BYTES}
        items={items}
        onFiles={onFiles}
        onRemove={(id) => setItems((list) => list.filter((item) => item.id !== id))}
        labels={{
          title: t("أفلت ملف PDF أو Markdown أو نص هنا", "Drop a PDF, Markdown or text file here"),
          hint: t("حتى 20 م.ب · يُحفظ الأصل في مكتبة المصادر", "Up to 20 MB · the original is kept in the source library"),
          browse: t("اختر ملفاً", "Choose a file"),
          tooLarge: t("الملف أكبر من 20 م.ب", "The file is over 20 MB"),
          wrongType: t("نوع غير مدعوم (PDF / MD / TXT فقط)", "Unsupported type (PDF / MD / TXT only)"),
          uploading: t("يرفع…", "Uploading…"),
          reading: t("يستخرج النص ويبحث عن المقالات…", "Extracting the text and finding the articles…"),
          done: t("جاهز", "Ready"),
          remove: t("إزالة", "Remove"),
        }}
      />
    </div>
  );
}

function SearchPane({ onSource }: { onSource: (id: string) => void }) {
  const t = useT();
  const remember = useRemember();
  const [query, setQuery] = useState("");
  const [reading, setReading] = useState<string | null>(null);
  const search = useMutation({ mutationFn: (q: string) => searchWeb(q) });
  const read = useMutation({
    mutationFn: (url: string) => addSourceUrl(url),
    onMutate: (url) => setReading(url),
    onSettled: () => setReading(null),
    onSuccess: (source) => {
      remember(source);
      onSource(source.source_id);
    },
  });
  const results = search.data?.results ?? [];
  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (query.trim().length > 1) search.mutate(query.trim());
        }}
      >
        <input
          dir="auto"
          className="ma-input min-w-[260px] flex-1"
          placeholder={t("مثال: ثابت حجازي التسويق بالمحتوى", "e.g. content marketing for small businesses")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label={t("ابحث في الويب", "Search the web")}
          autoFocus
        />
        <Button kind="primary" type="submit" icon="search" label={t("بحث", "Search")} disabled={query.trim().length < 2 || search.isPending} />
      </form>
      {search.isPending ? <p className="m-0 text-[13px] text-fg-muted">{t("يبحث…", "Searching…")}</p> : null}
      {search.isError ? <ErrorAlert error={message(search.error, t("تعذّر البحث", "Search failed"))} /> : null}
      {read.isError ? <ErrorAlert error={message(read.error, t("تعذّرت قراءة الصفحة", "Could not read the page"))} /> : null}
      {search.isSuccess && !results.length ? <p className="m-0 text-[13px] text-fg-muted">{t("لا نتائج.", "No results.")}</p> : null}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {results.map((result) => (
          <li key={result.url} className="flex items-start gap-3 rounded-[12px] p-3 ring-1 ring-line">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--fill-soft)] text-[13px] font-bold uppercase">
              {domain(result.url).charAt(0)}
            </span>
            <div className="min-w-0 flex-1">
              <strong className="block truncate text-[14px]" dir="auto">{result.title}</strong>
              <span className="block truncate text-[12px] text-fg-muted" dir="ltr">{domain(result.url)}</span>
              {result.description ? <p className="m-0 mt-1 line-clamp-2 text-[12.5px] text-fg-muted" dir="auto">{result.description}</p> : null}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <a className="ma-sblock__btn" href={result.url} target="_blank" rel="noreferrer noopener" aria-label={t("فتح", "Open")}>
                <ExternalLink size={13} />
              </a>
              <button type="button" className="ma-sblock__btn" disabled={read.isPending} onClick={() => read.mutate(result.url)}>
                {reading === result.url ? t("يقرأ…", "Reading…") : t("استيراد", "Import")}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function LibraryPane({ onSource }: { onSource: (id: string) => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [q, setQ] = useState("");
  const list = useQuery(contentSourceQueries.list(null, q));
  const remove = useMutation({
    mutationFn: deleteSource,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: [...contentSourceKeys.all, "list"] }),
  });
  const items = (list.data?.items ?? []).filter((item) => item.kind !== "search");
  return (
    <div className="flex flex-col gap-3">
      <input
        dir="auto"
        className="ma-input"
        placeholder={t("ابحث في المصادر: عنوان، ملف، رابط", "Search sources: title, file, link")}
        value={q}
        onChange={(event) => setQ(event.target.value)}
        aria-label={t("بحث في المكتبة", "Search the library")}
      />
      {list.isError ? <ErrorAlert error={list.error} /> : null}
      {list.isSuccess && !items.length ? <p className="m-0 text-[13px] text-fg-muted">{t("المكتبة فارغة بعد.", "The library is empty.")}</p> : null}
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {items.map((item) => (
          <LibraryRow key={item.source_id} item={item} onOpen={() => onSource(item.source_id)} onDelete={() => remove.mutate(item.source_id)} />
        ))}
      </ul>
    </div>
  );
}

function LibraryRow({ item, onOpen, onDelete }: { item: ContentSource; onOpen: () => void; onDelete: () => void }) {
  const t = useT();
  const kind = sourceChipKind(item);
  const Icon = kind === "url" ? Globe : FileText;
  return (
    <li className="flex items-center gap-3 rounded-[12px] px-3 py-2 ring-1 ring-line">
      <Icon size={16} className="shrink-0 text-fg-muted" aria-hidden />
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 cursor-pointer border-0 bg-transparent p-0 text-start">
        <strong className="block truncate text-[13.5px]" dir="auto">{item.title}</strong>
        <span className="block truncate text-[12px] text-fg-muted">
          {[item.url ? domain(item.url) : item.filename, t(`${item.word_count.toLocaleString()} كلمة`, `${item.word_count.toLocaleString()} words`),
            item.segments.length > 1 ? t(`${item.segments.length} أجزاء`, `${item.segments.length} parts`) : null,
            item.created_at ? formatDateTime(item.created_at) : null].filter(Boolean).join(" · ")}
        </span>
      </button>
      <button type="button" className="ma-sblock__btn" onClick={onDelete} aria-label={t("حذف من المكتبة", "Delete from the library")}>
        <Trash2 size={13} />
      </button>
    </li>
  );
}

// ---- reviewing and importing -----------------------------------------------------------------------

const KIND_LABEL: Record<string, [string, string]> = {
  article: ["مقال", "Article"],
  about: ["نبذة", "About"],
  other: ["أخرى", "Other"],
};

function SourceReview({
  sourceId,
  target,
  allowDrafts,
  onBack,
  onInsert,
  onWriteWithAI,
  onDraftsCreated,
  onDone,
}: {
  sourceId: string;
  target: ContentImportDialogProps["target"];
  allowDrafts: boolean;
  onBack: () => void;
  onInsert: (article: SourceArticle, options: ImportApplyOptions) => Promise<void>;
  onWriteWithAI: ContentImportDialogProps["onWriteWithAI"];
  onDraftsCreated?: (drafts: CreatedDraft[]) => void;
  onDone: () => void;
}) {
  const t = useT();
  const source = useQuery(contentSourceQueries.detail(sourceId));
  const segments = useMemo(() => source.data?.segments ?? [], [source.data]);
  const firstArticle = segments.find((s) => s.kind === "article")?.id ?? segments[0]?.id ?? null;
  const [chosen, setChosen] = useState<string | null>(null);
  const current = chosen ?? firstArticle;
  const [extra, setExtra] = useState<string[]>([]);
  const [mode, setMode] = useState<"as_is" | "ai">("as_is");
  const [applyMode, setApplyMode] = useState<"replace" | "append">("replace");
  const [updateMeta, setUpdateMeta] = useState(true);
  const [instructions, setInstructions] = useState("");
  const article = useQuery({ ...contentSourceQueries.article(sourceId, current), enabled: Boolean(current) });

  const run = useMutation({
    mutationFn: async () => {
      if (!current) throw new Error(t("لا يوجد مقال للاستيراد", "Nothing to import"));
      const prepared = await importArticle(sourceId, current, target);
      await onInsert(prepared, { mode: applyMode, updateMeta });
      const others = extra.filter((id) => id !== current);
      const drafts = allowDrafts && others.length ? await createBlogDrafts(sourceId, others) : [];
      return { prepared, drafts };
    },
    onSuccess: ({ prepared, drafts }) => {
      const failed = prepared.images?.failed.length ?? 0;
      toast.success(
        t(
          `تم استيراد «${prepared.title}»${prepared.images?.copied ? ` ونُسخت ${prepared.images.copied} صورة` : ""}${drafts.length ? ` وأُنشئت ${drafts.length} مسودة` : ""}.`,
          `Imported “${prepared.title}”${prepared.images?.copied ? `, ${prepared.images.copied} images copied` : ""}${drafts.length ? `, ${drafts.length} drafts created` : ""}.`,
        ),
      );
      if (failed) toast.error(t(`تعذّر نسخ ${failed} صورة؛ بقي رابطها الأصلي.`, `${failed} images could not be copied; they keep their original link.`));
      if (drafts.length) onDraftsCreated?.(drafts);
      onDone();
    },
  });

  if (source.isLoading) return <p className="m-0 text-[13px] text-fg-muted">{t("يحمّل المصدر…", "Loading the source…")}</p>;
  if (source.isError || !source.data) return <ErrorAlert error={source.error} />;
  const data = source.data;
  const segment = segments.find((s) => s.id === current) ?? null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="ma-sblock__btn inline-flex items-center gap-1" onClick={onBack}>
          <ArrowLeft size={13} className="ma-icon-dir rotate-180 rtl:rotate-0" /> {t("مصدر آخر", "Another source")}
        </button>
        <AttachmentChips items={[{ id: data.source_id, title: data.title, kind: sourceChipKind(data), status: "ready" }]} removeLabel="" />
        <span className="text-[12px] text-fg-muted">
          {[data.url ? domain(data.url) : data.filename, data.page_count ? t(`${data.page_count} صفحة`, `${data.page_count} pages`) : null,
            t(`${data.word_count.toLocaleString()} كلمة`, `${data.word_count.toLocaleString()} words`),
            data.image_count ? t(`${data.image_count} صورة`, `${data.image_count} images`) : null].filter(Boolean).join(" · ")}
        </span>
      </div>

      <div className="grid gap-3 md:grid-cols-[minmax(0,280px)_minmax(0,1fr)]">
        <div className="flex flex-col gap-2">
          <span className="text-[12px] font-semibold text-fg-muted">
            {segments.length > 1
              ? t(`وجدنا ${segments.length} أجزاء: اختر ما يُستورد هنا`, `${segments.length} parts found: pick the one for this page`)
              : t("المقال", "The article")}
          </span>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {segments.map((s) => (
              <li key={s.id} className={cn("rounded-[12px] p-2.5 ring-1", s.id === current ? "ring-[var(--purple)] bg-[color-mix(in_oklab,var(--purple)_8%,transparent)]" : "ring-line")}>
                <label className="flex cursor-pointer items-start gap-2">
                  <input type="radio" name="import-segment" checked={s.id === current} onChange={() => setChosen(s.id)} className="mt-1" />
                  <span className="min-w-0">
                    <strong className="block text-[13px] leading-5" dir="auto">{s.title}</strong>
                    <span className="block text-[11.5px] text-fg-muted">
                      {[t(...(KIND_LABEL[s.kind] ?? KIND_LABEL.other)), s.words ? t(`${s.words} كلمة`, `${s.words} words`) : null, s.author, s.date].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                </label>
                {allowDrafts && segments.length > 1 && s.id !== current && mode === "as_is" ? (
                  <label className="ma-check mt-1.5 text-[12px]">
                    <input
                      type="checkbox"
                      checked={extra.includes(s.id)}
                      onChange={(event) => setExtra((list) => (event.target.checked ? [...list, s.id] : list.filter((id) => id !== s.id)))}
                    />
                    <span>{t("وأنشئه كمسودة مقال مستقلة", "Also create it as its own draft post")}</span>
                  </label>
                ) : null}
              </li>
            ))}
          </ul>
        </div>

        <div className="flex min-w-0 flex-col gap-2">
          <span className="text-[12px] font-semibold text-fg-muted">{t("معاينة (النص الأصلي)", "Preview (original text)")}</span>
          <div className="max-h-[340px] overflow-auto rounded-[12px] bg-[var(--fill-soft)] p-3 text-[13.5px] leading-7" dir="auto">
            {article.isLoading ? t("يحمّل…", "Loading…") : article.isError ? <ErrorAlert error={article.error} /> : (
              <>
                <h3 className="m-0 mb-2 text-[16px]">{article.data?.title}</h3>
                <AgentMarkdown text={(article.data?.markdown ?? "").slice(0, 6000)} />
              </>
            )}
          </div>
        </div>
      </div>

      <div role="radiogroup" aria-label={t("طريقة الاستيراد", "How to import")} className="grid gap-2 sm:grid-cols-2">
        {([
          ["as_is", FileText, "كما هو", "As is", "النص الأصلي بعد تنظيفه، والصور تُنسخ إلى ملفات هذه الصفحة.", "The original text, cleaned; images are copied into this page's files."],
          ["ai", Sparkles, "اكتب بالذكاء الاصطناعي", "Write with AI", "يقرأ المساعد المصدر ويكتب مسودة أصلية بأسلوب ماستري، ثم تراجعها.", "The assistant reads the source and writes an original draft in Mastery's voice for you to review."],
        ] as const).map(([key, ModeIcon, ar, en, arText, enText]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={mode === key}
            onClick={() => setMode(key)}
            className={cn("flex cursor-pointer items-start gap-2.5 rounded-[14px] border-0 bg-transparent p-3 text-start ring-1", mode === key ? "ring-2 ring-[var(--purple)]" : "ring-line")}
          >
            <ModeIcon size={18} className="mt-0.5 shrink-0" aria-hidden />
            <span>
              <strong className="block text-[13.5px]">{t(ar, en)}</strong>
              <span className="block text-[12px] text-fg-muted">{t(arText, enText)}</span>
            </span>
          </button>
        ))}
      </div>

      {mode === "as_is" ? (
        <div className="ma-blog-dialog__options">
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-semibold">{t("طريقة التطبيق:", "Apply as:")}</span>
            <label className="ma-check">
              <input type="radio" name="content-import-apply" checked={applyMode === "replace"} onChange={() => setApplyMode("replace")} />
              <span>{t("استبدال المحتوى", "Replace the content")}</span>
            </label>
            <label className="ma-check">
              <input type="radio" name="content-import-apply" checked={applyMode === "append"} onChange={() => setApplyMode("append")} />
              <span>{t("إضافة إلى النهاية", "Append at the end")}</span>
            </label>
          </div>
          <label className="ma-check">
            <input type="checkbox" checked={updateMeta} onChange={(event) => setUpdateMeta(event.target.checked)} />
            <span>{t("استخدام عنوان المقال ونبذته", "Use the article's title and summary")}</span>
          </label>
        </div>
      ) : (
        <label className="flex flex-col gap-1">
          <span className="text-[12px] font-semibold text-fg-muted">{t("توجيهات للمساعد (اختياري)", "Notes for the assistant (optional)")}</span>
          <textarea
            dir="auto"
            rows={3}
            className="ma-input ma-textarea"
            value={instructions}
            maxLength={1200}
            onChange={(event) => setInstructions(event.target.value)}
            placeholder={t("مثال: أقصر بنصف، مع أمثلة من السوق السعودي وخاتمة تدعو لدورة التسويق.", "e.g. half the length, Saudi market examples, end with a call to the marketing course.")}
          />
        </label>
      )}

      {run.isError ? <ErrorAlert error={message(run.error, t("تعذّر الاستيراد", "Import failed"))} /> : null}

      <div className="ma-studio-actions">
        {mode === "as_is" ? (
          <Button
            kind="primary"
            icon="check"
            label={run.isPending ? t("يستورد وينسخ الصور…", "Importing, copying images…") : extra.length ? t(`استيراد (+${extra.length} مسودة)`, `Import (+${extra.length} drafts)`) : t("استيراد", "Import")}
            disabled={!current || run.isPending}
            onClick={() => run.mutate()}
          />
        ) : (
          <Button
            kind="primary"
            iconNode={<Sparkles size={15} />}
            label={t("اكتب المسودة مع المساعد", "Write the draft with the assistant")}
            disabled={!current}
            onClick={() => onWriteWithAI({ source: data, segment, instructions: instructions.trim() })}
          />
        )}
        <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={onDone} disabled={run.isPending} />
      </div>
    </div>
  );
}
