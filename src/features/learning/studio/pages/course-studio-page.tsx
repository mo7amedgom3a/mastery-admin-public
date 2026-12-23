import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { Eye, EyeOff, FileCode, Globe, ListTree, Monitor, Smartphone } from "lucide-react";

import { Alert, Button, Card, ErrorAlert, Loading } from "@/components/ui/kit";
import { toast } from "@/components/ui/toast";
import { SourceBadge } from "@/components/ui/source-badge";
import {
  createCurriculumLesson,
  createCurriculumUnit,
  curriculumKeys,
  curriculumQueries,
  getStudio,
  productKeys,
  productQueries,
  publishStudio,
  putProductReadme,
  studioKeys,
  studioQueries,
  type PreviewKind,
  type StudioAsset,
  type StudioContent,
  type StudioMeta,
  type StudioPreviewCourseBase,
  type StudioPublishResult,
} from "@/lib/api";
import { can } from "@/lib/permissions";
import { productHref, refParam } from "@/lib/refs";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import { StudioEditor } from "@/features/learning/studio/editor/studio-editor";
import { StudioContext } from "@/features/learning/studio/editor/studio-context";
import { ReadmeBuilderDialog } from "@/features/learning/studio/editor/readme-builder-dialog";
import { markdownToStudioBlocks } from "@/features/learning/studio/editor/readme-parser";
import type { StudioEditor as Editor, StudioPartialBlock } from "@/features/learning/studio/editor/schema";
import { useDraftSaver, type SaveState } from "@/features/learning/studio/hooks/use-draft-saver";
import { COPILOT_CHANGED_EVENT } from "@/features/agents/page-context";
import { ContentImportDialog } from "@/features/content-import/content-import-dialog";
import { openAgentWithSource } from "@/features/content-import/write-with-ai";
import { documentProblem, emptyMeta, outlineOf, toDocument } from "@/features/learning/studio/model/document";
import {
  hasNonMarkdownBlocks,
  mergeNonMarkdownBlocks,
  sameMarkdown,
  studioBlocksToMarkdown,
} from "@/features/learning/studio/model/markdown";
import { AssetLibrary, AssetPickerDialog } from "@/features/learning/studio/panels/asset-library";
import { MetaPanel, type MetaPanelCurrent } from "@/features/learning/studio/panels/meta-panel";
import { VersionsPanel } from "@/features/learning/studio/panels/versions-panel";
import { PackageCoursesCard } from "@/features/learning/components/package-courses-card";
import { BundleTab } from "@/features/learning/product-detail/tabs/bundle-tab";
import { ReadmePanel } from "@/features/learning/studio/panels/readme-panel";
import { PreviewFrame, type PreviewDevice } from "@/features/learning/studio/preview/preview-frame";
import { CurriculumTab } from "@/features/learning/curriculum";

/** `/learning/catalog/:productId/studio`: the Studio of one product (any kind). */
export default function CourseStudioPage() {
  const t = useT();
  const productRef = refParam(useParams().productId);
  const page = useQuery(studioQueries.page(productRef));

  if (page.isLoading) return <Loading label={t("جارٍ فتح الاستوديو…", "Opening the studio…")} />;
  if (page.error || !page.data) return <ErrorAlert error={page.error} title={t("تعذّر فتح الاستوديو", "Couldn't open the studio")} />;
  return <StudioWorkspace key={productRef} productRef={productRef} initial={page.data} />;
}

/** What the product is called in the studio, so the copy is not course-only. */
function kindWords(productType: string | null | undefined, t: (ar: string, en: string) => string) {
  switch (productType) {
    case "package":
      return { page: t("صفحة الباقة", "package page"), content: t("محتوى الباقة", "Package content") };
    case "bundle":
      return { page: t("صفحة الحزمة", "bundle page"), content: t("محتوى الحزمة", "Bundle content") };
    case "consultation":
      return { page: t("صفحة الاستشارة", "consultation page"), content: t("تفاصيل الاستشارة", "Consultation details") };
    case "live_diploma":
      return { page: t("صفحة الدبلوم المباشر", "live diploma page"), content: t("محتوى الدبلوم", "Diploma content") };
    default:
      return { page: t("صفحة الدورة", "course page"), content: t("محتوى الدورة", "Curriculum") };
  }
}

type StudioSubPage = "editor" | "readme" | "package" | "bundle" | "curriculum" | "details" | "assets" | "history";
type Picker = { kind?: "image" | "video" | "file"; resolve: (asset: StudioAsset | null) => void };
/**
 * Editor ⇄ README sync: `pending` until the README is loaded, `conflict` while the two hold different pages and
 * the admin hasn't picked one, `off` for a live diploma (its README holds card elements blocks can't express).
 */
type SyncState = "pending" | "on" | "conflict" | "off";
const SYNC_DELAY_MS = 350;

const SAVE_LABEL: Record<SaveState, [string, string]> = {
  saved: ["تم الحفظ", "Saved"],
  dirty: ["تغييرات غير محفوظة", "Unsaved changes"],
  saving: ["جارٍ الحفظ…", "Saving…"],
  error: ["فشل الحفظ", "Save failed"],
  conflict: ["تعارض في التعديل", "Edit conflict"],
};

const LEGACY_SYNC: Record<string, [string, string]> = {
  synced: ["وكُتبت الصفحة في النظام القديم.", "The page was also written to the legacy platform."],
  disabled: ["الكتابة للنظام القديم معطلة؛ الصفحة منشورة على المتجر فقط.", "Legacy writes are off; the page is live on the storefront only."],
  skipped_no_legacy: ["", ""],
  failed: ["تعذّرت كتابة الصفحة في النظام القديم (راجع السجل).", "Writing the page to the legacy platform failed (see the logs)."],
  pending: ["", ""],
};

function StudioWorkspace({ productRef, initial }: { productRef: string; initial: StudioContent }) {
  const t = useT();
  const queryClient = useQueryClient();
  const editable = can("studio.edit");
  // Publishing needs `admin:catalog:publish`: a content author can draft without going live.
  const canPublish = can("studio.publish");

  const [meta, setMeta] = useState<StudioMeta>(initial.draft.meta ?? emptyMeta());
  const initialBlocks = useMemo(() => (initial.draft.blocks as unknown[]) ?? [], [initial.draft.blocks]);
  const [blocks, setBlocks] = useState<unknown[]>(initialBlocks);
  const [seed, setSeed] = useState({ key: `${initial.draft_revision}-0`, blocks: initialBlocks });
  const [status, setStatus] = useState({
    version: initial.published_version_no ?? null, changed: initial.has_unpublished_changes, seeded: initial.seeded,
  });
  // A live diploma's page is its README (with card elements), so its studio opens there.
  const [subPage, setSubPage] = useState<StudioSubPage>(initial.product_type === "live_diploma" ? "readme" : "editor");
  const [showOutline, setShowOutline] = useState(false);
  const [device, setDevice] = useState<PreviewDevice>("desktop");
  const [showPreview, setShowPreview] = useState(true);
  const [picker, setPicker] = useState<Picker | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [readmeOpen, setReadmeOpen] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [readmeText, setReadmeTextState] = useState<string | null>(null);
  /** Latest README text, for timers and the publish mutation (state in their closures may be stale). */
  const readmeRef = useRef<string | null>(null);
  const setReadmeText = useCallback((next: string | null) => {
    readmeRef.current = next;
    setReadmeTextState(next);
  }, []);
  const [sync, setSync] = useState<SyncState>(initial.product_type === "live_diploma" ? "off" : "pending");
  const [published, setPublished] = useState<StudioPublishResult | null>(null);
  const [focus, setFocus] = useState<{ id: string; at: number } | null>(null);
  const editorRef = useRef<Editor | null>(null);
  const blocksRef = useRef<unknown[]>(initialBlocks);
  blocksRef.current = blocks;
  const metaRef = useRef(meta);
  metaRef.current = meta;
  const syncRef = useRef(sync);
  syncRef.current = sync;

  const handleApplyReadmeBlocks = (newBlocks: StudioPartialBlock[], mode: "replace" | "append") => {
    if (!editorRef.current) return;
    if (mode === "replace") {
      editorRef.current.replaceBlocks(editorRef.current.document, newBlocks);
      onBlocks(newBlocks);
    } else {
      const doc = editorRef.current.document;
      const lastBlock = doc[doc.length - 1];
      editorRef.current.insertBlocks(newBlocks, lastBlock, "after");
      onBlocks(editorRef.current.document);
    }
  };

  const handleSyncCurriculum = async (syllabus: { unitName: string; lessons: string[] }[]) => {
    for (let i = 0; i < syllabus.length; i++) {
      const item = syllabus[i];
      const unit = await createCurriculumUnit(productRef, {
        name: item.unitName,
        order: (unitsQuery.data?.length ?? 0) + i + 1,
      });
      for (let j = 0; j < item.lessons.length; j++) {
        await createCurriculumLesson(productRef, unit.id, {
          name: item.lessons[j],
          order: j + 1,
        });
      }
    }
    queryClient.invalidateQueries({ queryKey: curriculumKeys.units(productRef) });
    queryClient.invalidateQueries({ queryKey: studioKeys.previewBase(productRef) });
  };

  const saver = useDraftSaver(
    productRef,
    initial.draft_revision,
    (content) => {
      setStatus((s) => ({ ...s, changed: content.has_unpublished_changes, seeded: false }));
      queryClient.setQueryData(studioQueries.page(productRef).queryKey, content);
    },
  );
  const { reset } = saver;
  useEffect(() => reset(initial.draft_revision), [reset, initial.draft_revision]);

  // The block editor and the README tab edit one page: every edit in one is mirrored into the other. On open
  // they are reconciled once: an empty draft is built from the README (seed only: opening a page never writes a
  // draft); a README that was only generated (never saved) follows the draft; when both were authored and differ,
  // the admin picks which one to keep (`conflict`).
  const readmeQuery = useQuery(studioQueries.readme(productRef));
  const readmeImport = useRef(false);
  const userEdited = useRef(false);
  /** True while the editor holds README blocks that were never saved (so Publish must save them first). */
  const pendingImport = useRef(false);
  const [importedFromReadme, setImportedFromReadme] = useState(false);
  useEffect(() => {
    if (readmeImport.current || readmeQuery.isLoading) return;
    readmeImport.current = true;
    if (readmeQuery.isError) {
      setSync("off");
      return;
    }
    const markdown = readmeQuery.data?.markdown ?? "";
    setReadmeText(markdown);
    // A live diploma's README holds `:::` card elements the block editor can't represent; it stays markdown.
    if (initial.product_type === "live_diploma") return;
    const current = userEdited.current ? blocksRef.current : initialBlocks;
    if (current.length === 0) {
      const imported = markdown.trim() ? markdownToStudioBlocks(markdown) : [];
      if (imported.length > 0) {
        pendingImport.current = true;
        setBlocks(imported);
        setSeed({ key: `${initial.draft_revision}-readme`, blocks: imported });
        setImportedFromReadme(true);
      }
      setSync("on");
      return;
    }
    const fromBlocks = studioBlocksToMarkdown(current);
    if (!markdown.trim() || readmeQuery.data?.source !== "readme") {
      // Nothing authored in the README yet: it follows the draft (saved with "Save README" or on publish).
      if (fromBlocks.trim()) setReadmeText(fromBlocks);
      setSync("on");
      return;
    }
    const fromReadme = studioBlocksToMarkdown(markdownToStudioBlocks(markdown));
    setSync(sameMarkdown(fromBlocks, fromReadme) ? "on" : "conflict");
    // Runs once per opened studio: afterwards the two are kept in sync by the edit handlers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readmeQuery.isLoading, readmeQuery.isError, readmeQuery.data]);

  const document = useMemo(() => toDocument(meta, blocks), [meta, blocks]);
  const problem = useMemo(() => documentProblem(document), [document]);
  const outline = useMemo(() => outlineOf(blocks), [blocks]);

  // Units/lessons exist for courses and diplomas only; a package/bundle/consultation has none.
  const hasCurriculum = initial.product_type === "course" || initial.product_type === "diploma";
  const base = useQuery(studioQueries.previewBase(productRef));
  const unitsQuery = useQuery({ ...curriculumQueries.units(productRef), enabled: hasCurriculum });
  // What the page shows today: its product image and trainers. Page Details offers them when the draft is empty.
  const productQuery = useQuery({ ...productQueries.detail(productRef), staleTime: 60_000 });
  const productInstructors = useQuery({
    ...productQueries.instructors(productRef), retry: false, staleTime: 60_000,
    enabled: initial.product_type !== "bundle",
  });
  const currentMedia = useMemo<MetaPanelCurrent | null>(() => {
    const product = productQuery.data?.product;
    const url = product?.image || product?.square_image;
    if (!url) return null;
    const alt = product?.title ?? "";
    return { cover: { url, alt }, banner: { url, alt, headline: "" } };
  }, [productQuery.data]);
  // The preview reflects the page as it is today: when the draft has no cover, show the product's current image.
  const previewDocument = useMemo(() => {
    if (meta.cover || !currentMedia?.cover) return document;
    return {
      ...document,
      meta: {
        ...(document.meta ?? emptyMeta()),
        cover: { asset_id: null, url: currentMedia.cover.url, alt: currentMedia.cover.alt ?? "" },
      },
    };
  }, [document, meta.cover, currentMedia]);
  const words = kindWords(initial.product_type, t);

  const kind: PreviewKind = (base.data?.kind as PreviewKind | undefined) ?? (initial.product_type as PreviewKind) ?? "course";

  const liveBase = useMemo(() => {
    const payload = base.data;
    if (!payload) return null;
    if ((payload.kind === "course" || payload.kind === "diploma") && payload.base) {
      const courseBase = payload.base as StudioPreviewCourseBase;
      if (!unitsQuery.data || !unitsQuery.data.length) return courseBase;

      const mappedUnits: StudioPreviewCourseBase["units"] = unitsQuery.data.map((u, uIdx) => {
        const computedDur = (u.lessons ?? []).reduce((acc, l) => acc + (l.duration || 0), 0);
        return {
          id: u.id,
          name: u.name,
          order: u.order ?? uIdx + 1,
          duration: u.duration ?? (computedDur > 0 ? computedDur : null),
          description: u.description ?? null,
          materials: (u.lessons ?? []).map((l, lIdx) => ({
            id: l.id,
            name: l.name,
            order: l.order ?? lIdx + 1,
            duration: l.duration ?? null,
            body: l.body ?? null,
            is_free: l.is_free,
            file_id: l.file_id ?? null,
            file_name: l.file_name ?? null,
            file_type: null,
            video_id: null,
            clip_id: null,
            playback_url: l.asset_url ?? null,
            thumbnail_url: null,
            iframe_url: null,
            link: l.link ?? null,
            link2: l.link2 ?? null,
          })),
        };
      });

      return {
        ...courseBase,
        units: mappedUnits,
      };
    }
    // The storefront previews these as their real page, found by the product slug (`consultation-21`, `course-50`).
    // A course or diploma has no base when it is not linked to an LMS course.
    if (["consultation", "course", "diploma"].includes(payload.kind) && !payload.base) {
      const slug = productQuery.data?.product.slug;
      return slug ? { slug } : null;
    }
    return payload.base ?? null;
  }, [base.data, unitsQuery.data, productQuery.data]);

  const edit = (nextMeta: StudioMeta, nextBlocks: unknown[]) => {
    if (!editable) return;
    setStatus((s) => ({ ...s, changed: true }));
    saver.schedule(toDocument(nextMeta, nextBlocks));
  };
  const onMeta = (next: StudioMeta) => {
    setMeta(next);
    edit(next, blocks);
  };
  // Mirroring is debounced (typing stays cheap) and flushed before a tab switch or a publish.
  const toReadme = useRef<{ timer?: number; blocks?: unknown[] }>({});
  const toBlocks = useRef<{ timer?: number; markdown?: string }>({});
  const flushToReadme = useCallback(() => {
    window.clearTimeout(toReadme.current.timer);
    const pending = toReadme.current.blocks;
    toReadme.current = {};
    if (pending && syncRef.current === "on") setReadmeText(studioBlocksToMarkdown(pending));
  }, [setReadmeText]);

  /** Replaces the page's blocks from outside the editor (README edits, conflict resolution). */
  const replaceBlocks = (next: unknown[]) => {
    userEdited.current = true;
    pendingImport.current = false;
    setBlocks(next);
    blocksRef.current = next;
    // A new key rebuilds the editor (if it is mounted) from the new blocks.
    setSeed({ key: `${saver.revision.current}-sync-${Date.now()}`, blocks: next });
    edit(metaRef.current, next);
  };

  const flushToBlocks = () => {
    window.clearTimeout(toBlocks.current.timer);
    const markdown = toBlocks.current.markdown;
    toBlocks.current = {};
    if (markdown === undefined || syncRef.current !== "on") return;
    replaceBlocks(mergeNonMarkdownBlocks(blocksRef.current, markdownToStudioBlocks(markdown)));
  };

  const onBlocks = useCallback(
    (next: unknown[]) => {
      userEdited.current = true;
      pendingImport.current = false;
      setBlocks(next);
      edit(meta, next);
      if (syncRef.current !== "on") return;
      window.clearTimeout(toReadme.current.timer);
      toReadme.current = { blocks: next, timer: window.setTimeout(flushToReadme, SYNC_DELAY_MS) };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [meta, editable, flushToReadme],
  );

  /** An edit in the README tab: kept as typed, and mirrored into the editor's blocks. */
  const onReadme = (next: string) => {
    setReadmeText(next);
    if (!editable || syncRef.current !== "on") return;
    window.clearTimeout(toBlocks.current.timer);
    toBlocks.current = { markdown: next, timer: window.setTimeout(flushToBlocks, SYNC_DELAY_MS) };
  };

  /** Settles a conflict by keeping one side and overwriting the other with it. */
  const resolveSync = (keep: "readme" | "editor") => {
    setSync("on");
    syncRef.current = "on";
    if (keep === "editor") setReadmeText(studioBlocksToMarkdown(blocksRef.current));
    else replaceBlocks(mergeNonMarkdownBlocks(blocksRef.current, markdownToStudioBlocks(readmeRef.current ?? "")));
  };

  const switchTo = (next: StudioSubPage) => {
    flushToReadme();
    flushToBlocks();
    setSubPage(next);
  };

  useEffect(
    () => () => {
      window.clearTimeout(toReadme.current.timer);
      window.clearTimeout(toBlocks.current.timer);
    },
    [],
  );

  /** Replaces the editor with a draft loaded from the server (restore, reload after a conflict). */
  const load = (content: StudioContent) => {
    const nextBlocks = (content.draft.blocks as unknown[]) ?? [];
    setMeta(content.draft.meta ?? emptyMeta());
    setBlocks(nextBlocks);
    setSeed({ key: `${content.draft_revision}-${Date.now()}`, blocks: nextBlocks });
    setStatus({ version: content.published_version_no ?? null, changed: content.has_unpublished_changes, seeded: content.seeded });
    pendingImport.current = false;
    saver.reset(content.draft_revision);
    if (syncRef.current === "on") setReadmeText(studioBlocksToMarkdown(nextBlocks));
  };

  const pickAsset = useCallback(
    (assetKind?: "image" | "video" | "file") => new Promise<StudioAsset | null>((resolve) => setPicker({ kind: assetKind, resolve })),
    [],
  );

  const publish = useMutation({
    mutationFn: async (note: string) => {
      if (problem) throw new Error(problem);
      flushToReadme();
      flushToBlocks();
      // A draft seeded from the README (or a brand-new page) is not saved yet; persist it first.
      if (saver.revision.current === 0 || pendingImport.current) saver.schedule(toDocument(metaRef.current, blocksRef.current));
      await saver.flush();
      // README edits not saved with "Save README" yet go out with the publish (a live diploma's page is its README).
      const readme = readmeRef.current;
      if (readme != null && readmeQuery.data && (readme !== readmeQuery.data.markdown || readmeQuery.data.source !== "readme")) {
        queryClient.setQueryData(studioKeys.readme(productRef), await putProductReadme(productRef, readme));
      }
      return publishStudio(productRef, { note: note.trim() || null, base_revision: saver.revision.current });
    },
    onSuccess: (result) => {
      pendingImport.current = false;
      setPublished(result);
      setPublishOpen(false);
      setStatus({ version: result.version.version_no, changed: result.content.has_unpublished_changes, seeded: false });
      queryClient.invalidateQueries({ queryKey: studioKeys.versions(productRef) });
      queryClient.invalidateQueries({ queryKey: productKeys.detail(productRef) });
    },
  });

  const reload = useMutation({ mutationFn: () => getStudio(productRef), onSuccess: load });
  const overwrite = useMutation({ mutationFn: () => saver.overwrite() });

  // The copilot wrote this page's draft: reload it, unless the admin has unsaved edits (their next save
  // then gets the usual conflict and they choose which version to keep).
  const loadRef = useRef(load);
  loadRef.current = load;
  const saveStateRef = useRef(saver.state);
  saveStateRef.current = saver.state;
  useEffect(() => {
    const onChanged = () => {
      void getStudio(productRef).then((fresh) => {
        if (fresh.draft_revision === saver.revision.current) return;
        if (saveStateRef.current !== "saved") {
          toast.warning(t("غيّر المساعد هذه الصفحة", "The copilot changed this page"), {
            description: t("لديك تعديلات غير محفوظة؛ احفظها أو أعد التحميل لرؤية نسخة المساعد.",
              "You have unsaved edits; save them or reload to see the copilot's version."),
          });
          return;
        }
        loadRef.current(fresh);
        queryClient.setQueryData(studioQueries.page(productRef).queryKey, fresh);
        toast.info(t("حدّث المساعد الصفحة", "The copilot updated this page"));
      }).catch(() => {});
    };
    window.addEventListener(COPILOT_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(COPILOT_CHANGED_EVENT, onChanged);
  }, [productRef, queryClient, saver.revision, t]);

  // ⌘/Ctrl S saves now; ⌘/Ctrl ⇧ P opens publish.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      const key = event.key.toLowerCase();
      if (key === "s") {
        event.preventDefault();
        void saver.flush().catch(() => {});
      } else if (key === "p" && event.shiftKey && editable && canPublish) {
        event.preventDefault();
        setPublishOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saver, editable, canPublish]);

  const goTo = (blockId: string) => {
    const element = window.document.querySelector(`.ma-studio-editor [data-id="${CSS.escape(blockId)}"]`);
    element?.scrollIntoView({ behavior: "smooth", block: "center" });
    try {
      editorRef.current?.setTextCursorPosition(blockId, "end");
    } catch {
      /* the block may have been removed */
    }
    setFocus({ id: blockId, at: Date.now() });
  };

  const [saveAr, saveEn] = SAVE_LABEL[saver.state];
  const context = useMemo(
    () => ({ productRef, pickAsset, instructors: meta.instructors ?? [] }),
    [productRef, pickAsset, meta.instructors],
  );

  return (
    <StudioContext.Provider value={context}>
      <header className="ma-studio-head">
        <Button kind="ghost" icon="chevronStart" iconDir href={productHref(productRef)} label={t("المنتج", "Product")} sm />
        <div className="ma-studio-head__title">
          <h1>{meta.title || initial.product_title || productRef}</h1>
          <div className="ma-studio-head__meta">
            <SourceBadge source={initial.source} />
            <span className={cn("ma-studio-save", `is-${saver.state}`)} role="status">{t(saveAr, saveEn)}</span>
            <span className="ma-studio-head__pub">
              {status.version
                ? t(`منشورة: النسخة ${status.version}`, `Published: version ${status.version}`)
                : t("لم تُنشر بعد", "Not published yet")}
              {status.version && status.changed ? t(" · تعديلات غير منشورة", " · unpublished changes") : ""}
            </span>
          </div>
        </div>
        <div className="ma-studio-head__actions">
          <div className="ma-seg" role="group" aria-label={t("جهاز المعاينة", "Preview device")}>
            <button type="button" aria-pressed={device === "desktop"} onClick={() => setDevice("desktop")} title={t("سطح المكتب", "Desktop")}>
              <Monitor size={16} aria-hidden />
            </button>
            <button type="button" aria-pressed={device === "mobile"} onClick={() => setDevice("mobile")} title={t("الجوال", "Mobile")}>
              <Smartphone size={16} aria-hidden />
            </button>
          </div>
          <button
            type="button"
            className="ma-sblock__btn"
            aria-pressed={showPreview}
            onClick={() => setShowPreview((value) => !value)}
          >
            {showPreview ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
            {showPreview ? t("إخفاء المعاينة", "Hide preview") : t("إظهار المعاينة", "Show preview")}
          </button>
          <Button
            kind="primary"
            icon="check"
            label={t("نشر", "Publish")}
            disabled={!editable || !canPublish || publish.isPending || saver.state === "conflict"}
            title={!canPublish ? t("النشر يحتاج صلاحية «نشر الدورات»", "Publishing needs the “Publish courses” permission") : undefined}
            onClick={() => setPublishOpen(true)}
          />
        </div>
      </header>

      {!editable ? (
        <Alert kind="info" title={t("وضع القراءة فقط", "Read-only")}>
          {t("تحتاج صلاحية admin:catalog:write لتعديل الصفحة.", "You need admin:catalog:write to edit this page.")}
        </Alert>
      ) : null}
      {status.seeded || importedFromReadme ? (
        <Alert kind="info" title={t("مسودة جديدة", "New draft")}>
          {importedFromReadme
            ? t(
                `بُنيت هذه المسودة من README ${words.page} الحالي: حُوّل النص إلى كتل قابلة للتحرير. لن يتغير شيء على المتجر قبل النشر.`,
                `This draft was built from the current README of the ${words.page}: the text was parsed into editable blocks. Nothing changes on the storefront until you publish.`,
              )
            : t(
                `بُنيت هذه المسودة من ${words.page} الحالية. لن يتغير شيء على المتجر قبل النشر.`,
                `This draft was built from the current ${words.page}. Nothing changes on the storefront until you publish.`,
              )}
        </Alert>
      ) : null}
      {saver.state === "conflict" ? (
        <Alert kind="warning" title={t("عُدّلت المسودة في مكان آخر", "The draft was changed elsewhere")}>
          {t("حمّل أحدث نسخة (تُفقد تعديلاتك هنا) أو احفظ نسختك فوقها.", "Load the latest draft (your edits here are lost) or save yours over it.")}
          <div className="ma-studio-actions">
            <Button sm label={t("تحميل الأحدث", "Load latest")} disabled={reload.isPending} onClick={() => reload.mutate()} />
            <Button sm kind="secondary" label={t("حفظ نسختي", "Keep mine")} disabled={overwrite.isPending} onClick={() => overwrite.mutate()} />
          </div>
        </Alert>
      ) : null}
      {saver.state === "error" ? <ErrorAlert error={saver.error} title={t("تعذّر حفظ المسودة", "Couldn't save the draft")} /> : null}
      {problem && saver.state !== "saved" ? (
        <Alert kind="warning" title={t("الصفحة تحتاج تصحيحًا قبل الحفظ", "The page needs a fix before it can be saved")}>{problem}</Alert>
      ) : null}
      {published ? (
        <Alert kind={published.legacy_sync === "failed" ? "warning" : "success"} title={t(`نُشرت النسخة ${published.version.version_no}`, `Published version ${published.version.version_no}`)}>
          {t(...(LEGACY_SYNC[published.legacy_sync] ?? LEGACY_SYNC.pending))}
          {published.revalidated ? ` ${t("وحُدّثت صفحة المتجر.", "The storefront page was refreshed.")}` : ""}
        </Alert>
      ) : null}

      {sync === "conflict" && (subPage === "editor" || subPage === "readme") ? (
        <Alert kind="warning" title={t("المحرر وREADME يحملان محتوى مختلفًا", "The editor and the README hold different content")}>
          {t(
            "حُفظ README ومسودة المحرر كلٌّ على حدة، فاختلف المحتوى بينهما. اختر النسخة التي تريد الاحتفاظ بها؛ ستُكتب في الأخرى ويبقيان متزامنين بعد ذلك. لن يتغير شيء على المتجر قبل الحفظ أو النشر.",
            "The README and the editor draft were saved separately and no longer match. Pick the one to keep: it is written into the other, and the two stay in sync from then on. Nothing changes on the storefront until you save or publish.",
          )}
          {hasNonMarkdownBlocks(blocks)
            ? ` ${t("البانر وبطاقات المدربين والمعارض تبقى في المحرر في الحالتين.", "Banners, trainer cards and galleries stay in the editor either way.")}`
            : ""}
          {editable ? (
            <div className="ma-studio-actions">
              <Button sm kind="primary" label={t("استخدام README", "Use the README")} onClick={() => resolveSync("readme")} />
              <Button sm kind="secondary" label={t("استخدام محتوى المحرر", "Use the editor content")} onClick={() => resolveSync("editor")} />
            </div>
          ) : null}
        </Alert>
      ) : null}

      <div className="ma-pagetabs" role="tablist" aria-label={t("أقسام الاستوديو", "Studio sub-pages")} style={{ marginBlock: "var(--space-3)" }}>
        {(
          [
            ["editor", "المحرر والمعاينة", "Editor & Preview"],
            ["readme", "README (المحتوى)", "README (content)"],
            ...(kind === "package" ? [["package", "دورات الباقة", "Package courses"]] : []),
            ...(kind === "bundle" ? [["bundle", "عناصر الحزمة", "Bundle members"]] : []),
            ...(hasCurriculum ? [["curriculum", words.content, "Curriculum"]] : []),
            ["details", "بيانات الصفحة", "Page Details"],
            ["assets", "مكتبة الملفات", "Asset Library"],
            ["history", "سجل النسخ", "Version History"],
          ] as [StudioSubPage, string, string][]
        ).map(([id, ar, en]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={subPage === id}
            className={cn("ma-pagetab", subPage === id && "is-active")}
            onClick={() => switchTo(id)}
          >
            {t(ar, en)}
          </button>
        ))}
      </div>

      {subPage === "editor" ? (
        <div className={cn("ma-studio", "ma-studio--workspace", !showPreview && "is-no-preview")}>
          <section className="ma-studio__canvas" aria-label={t("محرر الصفحة", "Page editor")}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "0 var(--space-6) var(--space-3)", flexWrap: "wrap", gap: "8px" }}>
              <p className="ma-studio__hint" style={{ margin: 0 }}>
                {t("اكتب / لإضافة عنوان أو قائمة أو صورة أو بانر… واسحب المقبض ⋮⋮ لإعادة الترتيب.", "Type / to add a heading, list, image, banner… Drag the ⋮⋮ handle to reorder.")}
              </p>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <button
                  type="button"
                  className="ma-sblock__btn"
                  onClick={() => setSourceOpen(true)}
                  style={{ fontSize: "12px", display: "inline-flex", alignItems: "center", gap: "4px" }}
                >
                  <Globe size={14} aria-hidden />
                  {t("استيراد من رابط أو ملف", "Import from a link or file")}
                </button>
                <button
                  type="button"
                  className="ma-sblock__btn"
                  onClick={() => setReadmeOpen(true)}
                  style={{ fontSize: "12px", display: "inline-flex", alignItems: "center", gap: "4px" }}
                >
                  <FileCode size={14} aria-hidden />
                  {t("كود README / بناء سريع", "README Code / Quick Build")}
                </button>
                {outline.length > 0 ? (
                  <button
                    type="button"
                    className="ma-sblock__btn"
                    onClick={() => setShowOutline((v) => !v)}
                    style={{ fontSize: "12px", display: "inline-flex", alignItems: "center", gap: "4px" }}
                  >
                    <ListTree size={14} aria-hidden />
                    {showOutline ? t("إخفاء المخطط", "Hide outline") : t(`المخطط (${outline.length})`, `Outline (${outline.length})`)}
                  </button>
                ) : null}
              </div>
            </div>

            {showOutline && outline.length > 0 ? (
              <div style={{ margin: "0 var(--space-6) var(--space-3)", padding: "var(--space-3)", background: "var(--surface-alt)", borderRadius: "var(--radius-soft)", border: "1px solid var(--line)" }}>
                <ol className="ma-studio-outline" style={{ margin: 0, padding: 0 }}>
                  {outline.map((item) => (
                    <li key={item.id} className={`is-h${item.level}`}>
                      <button type="button" onClick={() => goTo(item.id)}>{item.title || t("(عنوان فارغ)", "(empty heading)")}</button>
                    </li>
                  ))}
                </ol>
              </div>
            ) : null}

            <StudioEditor
              productRef={productRef}
              editorKey={seed.key}
              initialBlocks={blocks}
              dir={initial.locale_code.startsWith("ar") ? "rtl" : "ltr"}
              onChange={onBlocks}
              onReady={(editor) => {
                editorRef.current = editor;
              }}
              onOpenReadmeModal={() => setReadmeOpen(true)}
            />
          </section>

          {showPreview ? (
            <section className="ma-studio__preview" aria-label={t("المعاينة", "Preview")}>
              {base.isError ? <ErrorAlert error={base.error} title={t("تعذّر تحميل بيانات المعاينة", "Couldn't load preview data")} /> : null}
              <PreviewFrame productRef={productRef} base={liveBase} document={previewDocument} kind={kind} device={device} focusBlockId={focus} />
            </section>
          ) : null}
        </div>
      ) : null}

      {subPage === "readme" ? (
        <div className={cn("ma-studio", "ma-studio--workspace", !showPreview && "is-no-preview")}>
          <section className="ma-studio__canvas" style={{ overflowY: "auto", maxHeight: "calc(100vh - 170px)", padding: "var(--space-2) var(--space-3)" }}>
            <Card title={t("README المنتج (Markdown)", "Product README (Markdown)")}>
              <ReadmePanel
                productRef={productRef}
                editable={editable && sync !== "conflict"}
                value={readmeText}
                onChange={onReadme}
                kind={initial.product_type}
                notice={
                  sync === "on" ? (
                    <p className="ma-studio__hint" style={{ margin: 0 }}>
                      {t(
                        "متزامن مع المحرر: أي تعديل هنا يظهر في المحرر والعكس. يُحفظ README بزر «حفظ README» أو عند النشر.",
                        "Synced with the editor: edits here show in the editor and vice versa. The README is saved with “Save README” or on publish.",
                      )}
                      {hasNonMarkdownBlocks(blocks)
                        ? ` ${t("البانر وبطاقات المدربين والمعارض لا تُكتب في README وتبقى في المحرر.", "Banners, trainer cards and galleries are not written to the README; they stay in the editor.")}`
                        : ""}
                    </p>
                  ) : null
                }
              />
            </Card>
          </section>
          {showPreview ? (
            <section className="ma-studio__preview" aria-label={t("المعاينة", "Preview")}>
              {base.isError ? <ErrorAlert error={base.error} title={t("تعذّر تحميل بيانات المعاينة", "Couldn't load preview data")} /> : null}
              <PreviewFrame productRef={productRef} base={liveBase} document={previewDocument} kind={kind} device={device} readme={readmeText} focusBlockId={{ id: "about", at: 0 }} />
            </section>
          ) : null}
        </div>
      ) : null}

      {subPage === "package" && kind === "package" ? (
        <div className={cn("ma-studio", "ma-studio--workspace", !showPreview && "is-no-preview")}>
          <section className="ma-studio__canvas" style={{ overflowY: "auto", maxHeight: "calc(100vh - 170px)", padding: "var(--space-2) var(--space-3)" }}>
            <PackageCoursesCard productRef={productRef} editable={editable} />
          </section>
          {showPreview ? (
            <section className="ma-studio__preview" aria-label={t("المعاينة", "Preview")}>
              {base.isError ? <ErrorAlert error={base.error} title={t("تعذّر تحميل بيانات المعاينة", "Couldn't load preview data")} /> : null}
              <PreviewFrame productRef={productRef} base={liveBase} document={previewDocument} kind={kind} device={device} readme={readmeText} focusBlockId={{ id: "contents", at: 0 }} />
            </section>
          ) : null}
        </div>
      ) : null}

      {subPage === "bundle" && kind === "bundle" ? (
        <div className={cn("ma-studio", "ma-studio--workspace", !showPreview && "is-no-preview")}>
          <section className="ma-studio__canvas" style={{ overflowY: "auto", maxHeight: "calc(100vh - 170px)", padding: "var(--space-2) var(--space-3)" }}>
            <BundleTab productRef={productRef} productId={initial.links.b2c_product_id ?? null} studio editable={editable} />
          </section>
          {showPreview ? (
            <section className="ma-studio__preview" aria-label={t("المعاينة", "Preview")}>
              {base.isError ? <ErrorAlert error={base.error} title={t("تعذّر تحميل بيانات المعاينة", "Couldn't load preview data")} /> : null}
              <PreviewFrame productRef={productRef} base={liveBase} document={previewDocument} kind={kind} device={device} focusBlockId={{ id: "contents", at: 0 }} />
            </section>
          ) : null}
        </div>
      ) : null}

      {subPage === "curriculum" ? (
        <div className={cn("ma-studio", "ma-studio--workspace", !showPreview && "is-no-preview")}>
          <section
            className="ma-studio__canvas"
            style={{
              overflowY: "auto",
              maxHeight: "calc(100vh - 170px)",
              padding: "var(--space-2) var(--space-3)",
            }}
          >
            <CurriculumTab productRef={productRef} />
          </section>

          {showPreview ? (
            <section className="ma-studio__preview" aria-label={t("المعاينة", "Preview")}>
              {base.isError ? (
                <ErrorAlert error={base.error} title={t("تعذّر تحميل بيانات المعاينة", "Couldn't load preview data")} />
              ) : null}
              <PreviewFrame
                productRef={productRef}
                base={liveBase}
                document={previewDocument}
                kind={kind}
                device={device}
                focusBlockId={{ id: "curriculum", at: Date.now() }}
              />
            </section>
          ) : null}
        </div>
      ) : null}

      {subPage === "details" ? (
        <div className={cn("ma-studio", "ma-studio--workspace", !showPreview && "is-no-preview")}>
          <section
            className="ma-studio__canvas"
            style={{
              overflowY: "auto",
              maxHeight: "calc(100vh - 170px)",
              padding: "var(--space-2) var(--space-3)",
            }}
          >
            <Card title={t("بيانات وتفاصيل الصفحة", "Page Details")}>
            <MetaPanel live={initial.product_type === "live_diploma"} meta={meta} productRef={productRef} current={currentMedia} instructorDetails={productInstructors.data ?? []} onChange={onMeta} pickAsset={pickAsset} />
            </Card>
          </section>

          {showPreview ? (
            <section className="ma-studio__preview" aria-label={t("المعاينة", "Preview")}>
              {base.isError ? (
                <ErrorAlert error={base.error} title={t("تعذّر تحميل بيانات المعاينة", "Couldn't load preview data")} />
              ) : null}
              <PreviewFrame
                productRef={productRef}
                base={liveBase}
                document={previewDocument}
                kind={kind}
                device={device}
              />
            </section>
          ) : null}
        </div>
      ) : null}

      {subPage === "assets" ? (
        <div style={{ marginTop: "var(--space-3)", width: "100%" }}>
          <Card title={t("مكتبة الملفات والوسائط", "Asset Library")}>
            <AssetLibrary productRef={productRef} />
          </Card>
        </div>
      ) : null}

      {subPage === "history" ? (
        <div style={{ marginTop: "var(--space-3)", width: "100%" }}>
          <Card title={t("سجل النسخ المنشورة", "Version History")}>
            <VersionsPanel productRef={productRef} onRestored={load} />
          </Card>
        </div>
      ) : null}

      {picker ? (
        <AssetPickerDialog
          productRef={productRef}
          kind={picker.kind}
          onClose={(asset) => {
            picker.resolve(asset);
            setPicker(null);
          }}
        />
      ) : null}
      {publishOpen ? (
        <PublishDialog
          pending={publish.isPending}
          error={publish.error}
          onCancel={() => setPublishOpen(false)}
          onPublish={(note) => publish.mutate(note)}
        />
      ) : null}
      {readmeOpen ? (
        <ReadmeBuilderDialog
          isOpen={readmeOpen}
          onClose={() => setReadmeOpen(false)}
          editor={editorRef.current}
          meta={meta}
          initialMarkdown={readmeText ?? readmeQuery.data?.markdown ?? ""}
          onUpdateMeta={onMeta}
          onApplyBlocks={handleApplyReadmeBlocks}
          onSyncCurriculum={hasCurriculum ? handleSyncCurriculum : undefined}
        />
      ) : null}
      <ContentImportDialog
        open={sourceOpen}
        onClose={() => setSourceOpen(false)}
        target={{ target: "course", product_ref: productRef }}
        onInsert={(article, options) => {
          const parsed = markdownToStudioBlocks(article.markdown);
          if (!parsed.length) throw new Error(t("المحتوى فارغ بعد التحويل", "The content is empty after conversion"));
          handleApplyReadmeBlocks(parsed, options.mode);
          if (options.updateMeta && article.summary) onMeta({ ...meta, summary: article.summary });
        }}
        onWriteWithAI={({ source, segment, instructions }) => {
          void saver.flush().catch(() => {});
          openAgentWithSource({
            specialist: "content",
            source,
            segment,
            text: t(
              `اكتب صفحة هذه الدورة (${productRef}) في الاستوديو اعتماداً على المصدر المرفق${segment && (source.segments?.length ?? 0) > 1 ? ` (الجزء «${segment.title}»، segment_id: ${segment.id})` : ""}. اقرأه بـ sources_read، واقرأ الصفحة الحالية بـ studio_get، ثم اكتب أقساماً واضحة (لمن هذه الدورة، ماذا ستتعلم، الأسئلة الشائعة…) بصياغة أصلية واحفظها بـ studio_write_page.${instructions ? `\nتوجيهات: ${instructions}` : ""}`,
              `Write this course's page (${productRef}) in the Studio from the attached source${segment && (source.segments?.length ?? 0) > 1 ? ` (the part “${segment.title}”, segment_id: ${segment.id})` : ""}. Read it with sources_read and the current page with studio_get, then write clear sections (who it is for, what you will learn, FAQ…) in original wording and save it with studio_write_page.${instructions ? `\nNotes: ${instructions}` : ""}`,
            ),
          });
        }}
      />
    </StudioContext.Provider>
  );
}

function PublishDialog({
  pending,
  error,
  onCancel,
  onPublish,
}: {
  pending: boolean;
  error: unknown;
  onCancel: () => void;
  onPublish: (note: string) => void;
}) {
  const t = useT();
  const [note, setNote] = useState("");
  return (
    <div className="ma-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onCancel()}>
      <div className="ma-studio-dialog ma-studio-dialog--sm" role="dialog" aria-modal="true" aria-label={t("نشر الصفحة", "Publish the page")}
        onKeyDown={(event) => event.key === "Escape" && onCancel()}>
        <div className="ma-studio-dialog__head">
          <strong>{t("نشر الصفحة", "Publish the page")}</strong>
        </div>
        <p className="ma-studio-dialog__text">
          {t("ستظهر المسودة الحالية للزوار على صفحة المنتج.", "The current draft goes live on the product page.")}
        </p>
        <label className="ma-label" htmlFor="studio-publish-note">{t("ما الذي تغيّر؟ (اختياري)", "What changed? (optional)")}</label>
        <textarea id="studio-publish-note" className="ma-input ma-textarea" rows={3} value={note} onChange={(event) => setNote(event.target.value)} autoFocus />
        <ErrorAlert error={error} title={t("تعذّر النشر", "Couldn't publish")} />
        <div className="ma-studio-actions">
          <Button kind="primary" label={pending ? t("جارٍ النشر…", "Publishing…") : t("نشر", "Publish")} disabled={pending} onClick={() => onPublish(note)} />
          <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={onCancel} />
        </div>
      </div>
    </div>
  );
}
