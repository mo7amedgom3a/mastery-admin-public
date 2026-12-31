import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  addUiTemplateToLab,
  getBlockDocument,
  labsKeys,
  labsQueries,
  labUiTemplateQueries,
  refreshUiTemplateBlock,
  validateBlockDocument,
  type BlockCatalog,
  type BlockDocument,
  type BlockNode,
  type BlockPage,
  type BlockTypeDef,
  type LabDetail,
  type LabScenario,
  type UiTemplateCatalogEntry,
} from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Alert, Badge, Button, Card, Empty, ErrorAlert, Field, Loading } from "@/components/ui/kit";
import { SelectField } from "@/components/ui/select";
import { StorefrontViewport } from "@/features/learning/studio/preview/storefront-frame";
import { usePreviewChannel, type PreviewDevice } from "@/features/learning/studio/preview/use-preview-channel";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";

import { IssueList, SchemaForm, type JsonSchema, type SchemaIssue } from "../schema-form";
import { useDocumentEditor, type DocumentEditor, type SaveState } from "../use-document-editor";
import { useLabPlay } from "../use-lab-play";
import { AiLivePanel } from "./ai-live-panel";
import {
  allBlockIds,
  blockPaths,
  cloneWithNewIds,
  insertBlock,
  issueOwner,
  locate,
  mapBlock,
  removeBlock,
  shiftBlock,
  uniqueBlockId,
} from "../block-tree";
import { categoryLabel, sameCode, templateStamp } from "../template-model";
import { HistoryPanel } from "./history-panel";
import { ScenarioFlowPanel } from "../graph/scenario-flow-panel";

type Props = {
  labId: string;
  labSlug: string;
  scenarios: LabScenario[];
  canWrite: boolean;
};

// A container at depth 0–2 can take children: three levels of nesting, as the server enforces.
const MAX_NESTING = 3;

const CATEGORY_LABEL: Record<string, { ar: string; en: string }> = {
  layout: { ar: "التخطيط", en: "Layout" },
  content: { ar: "المحتوى", en: "Content" },
  task: { ar: "المهام والمدخلات", en: "Tasks & inputs" },
  media: { ar: "الوسائط", en: "Media" },
  assessment: { ar: "التقييم", en: "Assessment" },
  advanced: { ar: "متقدم", en: "Advanced" },
};

/** Notion-style editor for a `blocks` scenario document: edits are local, autosaved and undoable. */
export function BlockBuilder({ labId, labSlug, scenarios, canWrite }: Props) {
  const [scenarioKey, setScenarioKey] = useState(scenarios[0]?.key ?? "main");
  const documentQuery = useQuery({ ...labsQueries.document(labId, scenarioKey), refetchOnWindowFocus: false });
  const catalogQuery = useQuery(labsQueries.blockTypes());
  const labQuery = useQuery(labsQueries.detail(labId));

  if (documentQuery.error) return <ErrorAlert error={documentQuery.error} />;
  if (catalogQuery.error) return <ErrorAlert error={catalogQuery.error} />;
  if (documentQuery.isLoading || !documentQuery.data || catalogQuery.isLoading || !catalogQuery.data) return <Loading />;

  return (
    <BuilderBody
      // A fresh editor per scenario; refetches of the same scenario never reset local edits.
      key={`${labId}:${scenarioKey}`}
      labId={labId}
      labSlug={labSlug}
      scenarios={scenarios}
      scenarioKey={scenarioKey}
      onScenario={setScenarioKey}
      document={documentQuery.data}
      catalog={catalogQuery.data}
      lab={labQuery.data}
      canWrite={canWrite}
    />
  );
}

function SaveIndicator({ editor }: { editor: DocumentEditor }) {
  const labels: Record<SaveState, [string, string, "success" | "warning" | "danger" | "info" | "neutral"]> = {
    saved: ["محفوظ", "Saved", "success"],
    dirty: ["تعديلات غير محفوظة", "Unsaved changes", "neutral"],
    saving: ["جارٍ الحفظ…", "Saving…", "info"],
    conflict: ["تعارض", "Conflict", "danger"],
    error: ["تعذّر الحفظ", "Save failed", "danger"],
  };
  const [ar, en, tone] = labels[editor.saveState];
  return (
    <span className="ma-cell-flex" style={{ gap: 6 }} aria-live="polite">
      <Badge def={{ label: { ar, en }, tone }} />
      {editor.savedAt && editor.saveState === "saved" ? (
        <span className="ma-help">{editor.savedAt.toLocaleTimeString()}</span>
      ) : null}
    </span>
  );
}

function BuilderBody({
  labId,
  labSlug,
  scenarios,
  scenarioKey,
  onScenario,
  document,
  catalog,
  lab,
  canWrite,
}: {
  labId: string;
  labSlug: string;
  scenarios: LabScenario[];
  scenarioKey: string;
  onScenario: (key: string) => void;
  document: BlockDocument;
  catalog: BlockCatalog;
  lab?: LabDetail;
  canWrite: boolean;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const editor = useDocumentEditor({
    labId,
    scenarioKey,
    initial: document,
    canWrite,
    onSaved: () => {
      void queryClient.invalidateQueries({ queryKey: labsKeys.detail(labId) });
      void queryClient.invalidateQueries({ queryKey: labsKeys.history(labId, document.scenario_id) });
    },
  });
  const { doc, change } = editor;
  const pages = useMemo(() => doc.pages ?? [], [doc.pages]);

  const [activePageId, setActivePageId] = useState(pages[0]?.id ?? "");
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [palette, setPalette] = useState(false);
  // When set, the palette adds into this container instead of next to the selection.
  const [addParentId, setAddParentId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  // A manual validation applies to the revision it ran against; a later save supersedes it.
  const [validation, setValidation] = useState<{ revision: number; issues: SchemaIssue[] } | null>(null);
  const [inspectorTab, setInspectorTab] = useState<"form" | "json">("form");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewDevice, setPreviewDevice] = useState<PreviewDevice>("desktop");
  const [previewPageId, setPreviewPageId] = useState("");
  const [flowOpen, setFlowOpen] = useState(false);

  const activePage = pages.find((page) => page.id === activePageId) ?? pages[0];
  // The lab's own result screen: one section, shown with the result and never as a step.
  const resultPageId = doc.result?.page && pages.some((page) => page.id === doc.result?.page) ? doc.result.page : null;
  const onResultPage = Boolean(activePage && activePage.id === resultPageId);
  const selectedBlock = activePage ? (locate(activePage.blocks, selectedBlockId)?.block ?? null) : null;
  const selectedType = catalog.items.find((item) => item.type === selectedBlock?.type);
  // A surface block that came from a UI template: its settings get the template's own form.
  const selectedStamp = selectedBlock?.type === "surface" ? templateStamp(selectedBlock.props) : null;
  const selectedFormSchema = useMemo(() => {
    const schema = selectedType?.props_schema as JsonSchema | undefined;
    if (!schema || selectedBlock?.type !== "surface") return schema;
    const properties = { ...(schema.properties ?? {}) };
    delete properties.template;
    if (selectedStamp) delete properties.data;
    return { ...schema, properties };
  }, [selectedType, selectedBlock?.type, selectedStamp]);

  // Ctrl/Cmd+S saves immediately.
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void editor.flush();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [editor]);

  const issues: SchemaIssue[] =
    validation && validation.revision === editor.revision
      ? validation.issues
      : editor.issues.map((issue) => ({ path: issue.path, message: issue.message, level: issue.level }));

  // ----- document edits (all local; the editor autosaves) -----

  const editPage = (pageId: string, update: (page: BlockPage) => BlockPage, key: string | null = null) =>
    change((current) => ({
      ...current,
      pages: current.pages.map((page) => (page.id === pageId ? update(page) : page)),
    }), key);

  const newBlock = (type: BlockTypeDef, taken: Set<string>): BlockNode => {
    const block: BlockNode = {
      id: uniqueBlockId(taken, type.type),
      type: type.type,
      props: structuredClone(type.defaults) as Record<string, unknown>,
      children: [],
      visible_when: [],
      admin_only: false,
      version: 1,
    };
    // Columns and tabs start with two panels, so the container is usable right away.
    const panel = catalog.items.find((item) => item.type === "panel");
    if ((type.type === "columns" || type.type === "tabs") && panel) {
      block.children = [0, 1].map((index) => {
        const child = newBlock(panel, taken);
        child.props = { ...child.props, title: { ar: `لوحة ${index + 1}`, en: `Panel ${index + 1}` } };
        return child;
      });
    }
    return block;
  };

  const addBlock = (type: BlockTypeDef) => {
    if (!activePage) return;
    const block = newBlock(type, allBlockIds(pages));
    editPage(activePage.id, (page) => {
      if (addParentId) return { ...page, blocks: insertBlock(page.blocks, addParentId, block) };
      const anchor = locate(page.blocks, selectedBlockId);
      return { ...page, blocks: insertBlock(page.blocks, anchor?.parentId ?? null, block, anchor?.block.id ?? null) };
    });
    setSelectedBlockId(block.id);
    setPalette(false);
    setAddParentId(null);
  };

  // ----- UI templates: approved custom UI from the library. The server copies the approved version
  // into a surface block and adds the events and variables the scenario lacks. -----
  const templateCatalog = useQuery(labUiTemplateQueries.catalog());
  // A result template only fits the result section, and nothing else does there.
  const templates = useMemo(
    () => (templateCatalog.data?.items ?? []).filter((item) => (item.scope === "result") === onResultPage),
    [templateCatalog.data, onResultPage],
  );
  const insertTemplate = useMutation({
    mutationFn: (entry: UiTemplateCatalogEntry) => {
      const before = allBlockIds(pages);
      return editor
        .serverEdit((revision) =>
          addUiTemplateToLab(labId, { key: entry.template, page_id: activePage?.id ?? null, parent_id: addParentId, base_revision: revision, scenario_key: scenarioKey }),
        )
        .then((next) => ({ next, before }));
    },
    onSuccess: ({ next, before }, entry) => {
      const content = next.content as unknown as { pages?: BlockPage[] };
      const added = [...allBlockIds(content.pages ?? [])].find((id) => !before.has(id));
      if (added) setSelectedBlockId(added);
      setPalette(false);
      setAddParentId(null);
      toast.success(t(`أُضيف القالب «${entry.label.ar}» (الإصدار ${entry.version})`, `Template “${entry.label.en || entry.label.ar}” added (version ${entry.version})`));
    },
    onError: () => toast.error(t("تعذّرت إضافة القالب. احفظ تعديلاتك ثم حاول مرة أخرى.", "The template could not be added. Save your edits, then try again.")),
  });
  const refreshTemplate = useMutation({
    mutationFn: (blockId: string) =>
      editor.serverEdit((revision) => refreshUiTemplateBlock(labId, blockId, { base_revision: revision, scenario_key: scenarioKey })),
    onSuccess: () => toast.success(t("انتقل البلوك إلى أحدث إصدار معتمد من القالب", "The block now uses the newest approved version of the template")),
    onError: () => toast.error(t("تعذّر التحديث. احفظ تعديلاتك ثم حاول مرة أخرى.", "The update failed. Save your edits, then try again.")),
  });

  const openPalette = (parentId: string | null) => {
    setAddParentId(parentId);
    setPalette(true);
  };

  const moveBlock = (blockId: string, delta: number) =>
    activePage && editPage(activePage.id, (page) => ({ ...page, blocks: shiftBlock(page.blocks, blockId, delta) }));

  const moveBlockToPage = (blockId: string, targetPageId: string) => {
    if (!activePage || targetPageId === activePage.id) return;
    change((current) => {
      const source = current.pages.find((page) => page.id === activePage.id);
      const block = source ? locate(source.blocks, blockId)?.block : undefined;
      if (!block) return current;
      return {
        ...current,
        pages: current.pages.map((page) =>
          page.id === activePage.id
            ? { ...page, blocks: removeBlock(page.blocks, blockId) }
            : page.id === targetPageId
              ? { ...page, blocks: [...page.blocks, block] }
              : page,
        ),
      };
    });
    setActivePageId(targetPageId);
  };

  const duplicateBlock = (blockId: string) =>
    activePage &&
    editPage(activePage.id, (page) => {
      const found = locate(page.blocks, blockId);
      if (!found) return page;
      const copy = cloneWithNewIds(found.block, allBlockIds(pages));
      return { ...page, blocks: insertBlock(page.blocks, found.parentId, copy, blockId) };
    });

  const deleteBlock = (blockId: string) => {
    if (!activePage) return;
    editPage(activePage.id, (page) => ({ ...page, blocks: removeBlock(page.blocks, blockId) }));
    if (selectedBlockId === blockId) setSelectedBlockId(null);
  };

  const updateBlock = (blockId: string, update: (block: BlockNode) => BlockNode, key: string) =>
    activePage &&
    editPage(activePage.id, (page) => ({ ...page, blocks: mapBlock(page.blocks, blockId, update) }), key);

  const addPage = () => {
    const id = uniquePageId(pages, `section-${pages.length + 1}`);
    change((current) => ({
      ...current,
      pages: [...current.pages, { id, title: { ar: "قسم جديد", en: "New section" }, blocks: [], show_in_trail: true }],
    }));
    setActivePageId(id);
    setPreviewPageId(id);
    setSelectedBlockId(null);
  };

  const movePage = (pageId: string, delta: number) =>
    change((current) => {
      const from = current.pages.findIndex((page) => page.id === pageId);
      const to = from + delta;
      if (from < 0 || to < 0 || to >= current.pages.length) return current;
      const list = [...current.pages];
      const [moved] = list.splice(from, 1);
      list.splice(to, 0, moved);
      return { ...current, pages: list };
    });

  const deletePage = (pageId: string) => {
    if (pages.length <= 1) return;
    change((current) => ({
      ...current,
      pages: current.pages.filter((page) => page.id !== pageId),
      // The result screen goes with its section: back to the standard scorecard.
      result: current.result?.page === pageId ? null : current.result,
    }));
    setSelectedBlockId(null);
    if (activePageId === pageId) {
      const next = pages.find((page) => page.id !== pageId);
      if (next) {
        setActivePageId(next.id);
        setPreviewPageId(next.id);
      }
    }
  };

  // ----- server actions -----

  const validate = useMutation({
    mutationFn: () =>
      validateBlockDocument(labId, { content: doc as unknown as Record<string, unknown>, scenario_key: scenarioKey }),
    onSuccess: (result) => {
      setValidation({
        revision: editor.revision,
        issues: [
          ...result.errors.map((issue) => ({ path: issue.path, message: issue.message, level: "error" as const })),
          ...result.warnings.map((issue) => ({ path: issue.path, message: issue.message, level: "warning" as const })),
        ],
      });
      toast[result.valid ? "success" : "error"](
        result.valid ? t("المستند صالح", "Document is valid") : t(`${result.errors.length} خطأ`, `${result.errors.length} error(s)`),
      );
    },
  });

  const groups = useMemo(() => {
    const map = new Map<string, BlockTypeDef[]>();
    for (const item of catalog.items) {
      const list = map.get(item.category) ?? [];
      list.push(item);
      map.set(item.category, list);
    }
    return [...map.entries()];
  }, [catalog.items]);

  // Live preview: the unsaved draft is posted into the storefront's `/preview/lab` frame, opened on
  // the active section. No API write happens; the runner scores a finish locally in studio mode.
  const previewRuntime = useMemo(() => {
    if (!previewOpen || !lab) return null;
    const labCard = lab.lab;
    return {
      lab_id: labCard.lab_id,
      version: labCard.published_version ?? 0,
      engine: "blocks",
      scorer: "server",
      card: {
        slug: labCard.slug,
        engine_key: "blocks",
        title: labCard.title,
        tagline: labCard.tagline,
        field_category_id: labCard.field_category_id,
        category_name: labCard.category_name,
        difficulty: labCard.difficulty,
        minutes: labCard.minutes,
        color: labCard.color,
        skills: labCard.skills,
      },
      definition: lab.definition,
      scenarios: scenarios.map((scenario) => ({
        key: scenario.key,
        title: scenario.title,
        weight: scenario.weight,
        sort_order: scenario.sort_order,
      })),
      scenario: {
        key: scenarioKey,
        title: document.scenario_title,
        schema_version: document.schema_version,
        catalog_version: document.catalog_version,
        content: {
          ...doc,
          pages,
          fields: doc.fields ?? [],
          personas: doc.personas ?? [],
        },
      },
      preview: true,
    };
  }, [previewOpen, lab, scenarios, scenarioKey, document, doc, pages]);

  const previewMessage = useMemo(
    () => (previewRuntime ? { type: "render", blocks: previewRuntime, page_id: previewPageId || activePage?.id || null } : null),
    [previewRuntime, previewPageId, activePage?.id],
  );
  const previewTarget = useMemo(() => ({ kind: "lab" as const, key: labId }), [labId]);
  const previewPlay = useLabPlay(labId, previewMessage);
  const previewChannel = usePreviewChannel("/preview/lab", previewMessage, previewTarget, previewPlay);

  // Issue paths use indices (/pages/0/blocks/2/children/1/props/…); map them back to block ids.
  const paths = useMemo(() => blockPaths(pages), [pages]);
  const owned = issues.map((issue) => ({ issue, owner: issueOwner(issue.path, paths) }));
  const blockIssues = selectedBlock
    ? owned
        .filter(({ owner }) => owner?.blockId === selectedBlock.id && owner.rest.startsWith("/props"))
        .map(({ issue, owner }) => ({ ...issue, path: owner!.rest.slice("/props".length) }))
    : [];
  const issueCount = (blockId: string) => owned.filter(({ owner }) => owner?.blockId === blockId).length;

  const documentSchema = catalog.document_schema as JsonSchema;
  const librarySchema = (name: "fields" | "personas" | "variables" | "events" | "metrics" | "runs", title: string): JsonSchema => ({
    ...(documentSchema.properties?.[name] ?? { type: "array" }),
    title,
    $defs: documentSchema.$defs,
  });
  // An older API has no live AI in the document: the card then stays hidden.
  const aiSchema = documentSchema.$defs?.AiSpec
    ? ({ ...(documentSchema.$defs.AiSpec as JsonSchema), title: t("الذكاء الحي", "Live AI"), $defs: documentSchema.$defs } as JsonSchema)
    : null;
  const aiPart = (doc.ai ?? null) as { personas?: { persona?: unknown }[]; submissions?: unknown[] } | null;
  const aiPersonaIds = (aiPart?.personas ?? []).map((item) => (typeof item?.persona === "string" ? item.persona : "")).filter(Boolean);
  const aiHasSubmissions = Boolean(aiPart?.submissions?.length);
  const pageEffectsSchema = {
    ...((documentSchema.$defs?.Page as JsonSchema | undefined)?.properties?.on_enter ?? { type: "array" }),
    $defs: documentSchema.$defs,
  } as JsonSchema;
  const pageIndex = activePage ? pages.findIndex((page) => page.id === activePage.id) : -1;
  // An older API has no `next` rules on a page: the editor then stays hidden.
  const pageNextProperty = (documentSchema.$defs?.Page as JsonSchema | undefined)?.properties?.next;
  const pageNextSchema = pageNextProperty ? ({ ...pageNextProperty, $defs: documentSchema.$defs } as JsonSchema) : null;
  const pageNextIssues = issues
    .filter((issue) => issue.path.startsWith(`/pages/${pageIndex}/next/`) || issue.path === `/pages/${pageIndex}/next`)
    .map((issue) => ({ ...issue, path: issue.path.slice(`/pages/${pageIndex}/next`.length) }));
  const pageEffectIssues = issues
    .filter((issue) => issue.path.startsWith(`/pages/${pageIndex}/on_enter`))
    .map((issue) => ({ ...issue, path: issue.path.slice(`/pages/${pageIndex}/on_enter`.length) }));
  const libraryIssues = (name: string) =>
    issues
      .filter((issue) => issue.path.startsWith(`/${name}`) || issue.path.startsWith(`${name}/`))
      .map((issue) => ({ ...issue, path: issue.path.startsWith("/") ? issue.path.slice(name.length + 1) : issue.path.slice(name.length) }));

  // One row per block; container blocks list their children indented underneath.
  const renderRows = (list: BlockNode[], depth: number): ReactNode =>
    list.map((block, index) => {
      const definition = catalog.items.find((item) => item.type === block.type);
      const count = issueCount(block.id);
      const selected = selectedBlockId === block.id;
      return (
        <div key={block.id} style={{ display: "grid", gap: "var(--space-2)" }}>
          <div
            className="ma-cell-flex"
            style={{
              justifyContent: "space-between",
              gap: 12,
              padding: "var(--space-3)",
              marginInlineStart: depth ? depth * 24 : 0,
              border: selected ? "2px solid var(--accent)" : "1px solid var(--line)",
              borderInlineStart: depth && !selected ? "3px solid var(--line)" : undefined,
              borderRadius: "var(--radius-control)",
              background: "var(--surface)",
            }}
          >
            <button
              type="button"
              aria-pressed={selected}
              onClick={() => setSelectedBlockId(selected ? null : block.id)}
              style={{ background: "none", border: 0, textAlign: "start", cursor: "pointer", flex: 1, color: "inherit" }}
            >
              <div className="ma-cell-flex" style={{ gap: 8, flexWrap: "wrap" }}>
                <Badge def={{ label: { ar: definition?.label.ar ?? block.type, en: definition?.label.en ?? block.type }, tone: definition?.containers ? "neutral" : "info" }} />
                <strong>{summaryOf(block, t)}</strong>
                {block.admin_only ? <Badge def={{ label: { ar: "إداري", en: "Admin" }, tone: "warning" }} /> : null}
                {count ? <Badge def={{ label: { ar: `${count} ملاحظة`, en: `${count} issue(s)` }, tone: "danger" }} /> : null}
              </div>
              <div className="ma-help">
                <bdi>{block.id}</bdi> · {block.type}
                {definition?.containers ? ` · ${t(`${block.children?.length ?? 0} بلوك داخلي`, `${block.children?.length ?? 0} inside`)}` : ""}
              </div>
            </button>
            {canWrite ? (
              <div className="ma-cell-flex" style={{ gap: 4 }}>
                {definition?.containers && depth < MAX_NESTING ? (
                  <Button sm kind="soft" icon="plus" label={t("أضف داخله", "Add inside")} onClick={() => openPalette(block.id)} />
                ) : null}
                <Button sm kind="ghost" icon="up" label={t("أعلى", "Up")} disabled={index === 0} onClick={() => moveBlock(block.id, -1)} />
                <Button sm kind="ghost" icon="down" label={t("أسفل", "Down")} disabled={index === list.length - 1} onClick={() => moveBlock(block.id, 1)} />
                <Button sm kind="ghost" icon="copy" label={t("نسخ", "Duplicate")} onClick={() => duplicateBlock(block.id)} />
                <Button sm kind="ghost" icon="trash" label={t("حذف", "Delete")} onClick={() => deleteBlock(block.id)} />
              </div>
            ) : null}
          </div>
          {block.children?.length ? renderRows(block.children, depth + 1) : null}
        </div>
      );
    });

  // The palette offers only what the target container accepts (tabs take panels only).
  const paletteParent = addParentId && activePage ? locate(activePage.blocks, addParentId)?.block : undefined;
  const paletteAccepts = paletteParent ? catalog.items.find((item) => item.type === paletteParent.type)?.accepts : null;
  const paletteGroups = paletteAccepts?.length
    ? groups.map(([category, items]) => [category, items.filter((item) => paletteAccepts.includes(item.type))] as const).filter(([, items]) => items.length)
    : groups;

  return (
    <>
      {previewOpen ? (
        <Card
          title={t("معاينة مباشرة للمسودة", "Live draft preview")}
          actions={
            <span className="ma-cell-flex" style={{ gap: 6, flexWrap: "wrap" }}>
              <SelectField
                label={t("القسم", "Section")}
                value={previewPageId || activePage?.id || ""}
                onChange={setPreviewPageId}
                options={pages.map((page) => ({ value: page.id, label: page.title?.ar || page.id }))}
              />
              <Button sm kind={previewDevice === "desktop" ? "soft" : "ghost"} label={t("سطح المكتب", "Desktop")} onClick={() => setPreviewDevice("desktop")} />
              <Button sm kind={previewDevice === "mobile" ? "soft" : "ghost"} label={t("الهاتف", "Mobile")} onClick={() => setPreviewDevice("mobile")} />
              <Button sm kind="ghost" icon="refresh" label={t("إعادة التحميل", "Reload")} onClick={previewChannel.reload} />
            </span>
          }
        >
          <p className="ma-help">
            {t(
              "هذه معاينة حية للمسودة غير المنشورة. تعديلاتك تظهر بعد لحظات ولا تُنشئ محاولة أو تحليلات.",
              "This is a live preview of the unpublished draft. Edits appear after a moment and never write attempts or analytics.",
            )}
          </p>
          <StorefrontViewport
            frameRef={previewChannel.frameRef}
            url={previewChannel.url}
            ready={previewChannel.ready}
            blocked={previewChannel.blocked}
            tokenError={previewChannel.tokenError}
            device={previewDevice}
            title={t("معاينة المختبر", "Lab preview")}
            onLoad={previewChannel.notifyLoaded}
            onRetry={previewChannel.reload}
          />
        </Card>
      ) : null}

      {flowOpen ? (
        <ScenarioFlowPanel
          labId={labId}
          scenarioId={document.scenario_id}
          title={t("مسار السيناريو", "Scenario flow")}
          content={doc as unknown as Record<string, unknown>}
          dirty={editor.saveState !== "saved"}
          height={460}
          onFocus={(focus) => {
            if (focus.pageId) {
              setActivePageId(focus.pageId);
              setPreviewPageId(focus.pageId);
            }
            if (focus.blockId) setSelectedBlockId(focus.blockId);
          }}
        />
      ) : null}

      <Card
        title={t("محرّر الأقسام والبلوكات", "Section & block builder")}
        actions={
          <span className="ma-cell-flex" style={{ gap: 6, flexWrap: "wrap" }}>
            <SaveIndicator editor={editor} />
            <SelectField
              label={t("السيناريو", "Scenario")}
              value={scenarioKey}
              onChange={(key) => void editor.flush().then(() => onScenario(key))}
              options={scenarios.map((scenario) => ({ value: scenario.key, label: scenario.title || scenario.key }))}
            />
            <Button sm kind="ghost" label={t("تراجع", "Undo")} disabled={!canWrite || !editor.canUndo} onClick={editor.undo} />
            <Button sm kind="ghost" label={t("إعادة", "Redo")} disabled={!canWrite || !editor.canRedo} onClick={editor.redo} />
            <Button sm kind={showHistory ? "soft" : "ghost"} icon="history" label={t("السجل", "History")} onClick={() => setShowHistory((open) => !open)} />
            <Button
              sm
              kind={previewOpen ? "soft" : "ghost"}
              icon="eye"
              label={previewOpen ? t("إخفاء المعاينة", "Hide preview") : t("معاينة مباشرة", "Live preview")}
              disabled={!lab}
              onClick={() => setPreviewOpen((open) => !open)}
            />
            <Button
              sm
              kind={flowOpen ? "soft" : "ghost"}
              icon="layers"
              label={flowOpen ? t("إخفاء المسار", "Hide flow") : t("معاينة المسار", "Flow preview")}
              onClick={() => setFlowOpen((open) => !open)}
            />
            <Button
              sm
              kind="ghost"
              label={validate.isPending ? t("جارٍ التحقق…", "Validating…") : t("تحقق", "Validate")}
              disabled={validate.isPending}
              onClick={() => validate.mutate()}
            />
          </span>
        }
      >
        <p className="ma-help">
          {t(
            "التعديلات تُحفظ تلقائيًا بعد توقفك عن الكتابة (Ctrl+S للحفظ الآن، Ctrl+Z للتراجع). كل قسم يحمل بلوكات مكتوبة؛ اختر بلوكًا لتحرير خصائصه.",
            "Edits autosave once you pause (Ctrl+S saves now, Ctrl+Z undoes). Each section holds typed blocks; select a block to edit its props.",
          )}
          {" · "}
          <bdi>{labSlug}</bdi> · r{editor.revision}
        </p>

        {editor.saveState === "error" && editor.error ? (
          <Alert kind="danger" title={t("تعذّر الحفظ التلقائي", "Autosave failed")}>
            <p>{editor.error}</p>
            <Button sm kind="soft" label={t("أعد المحاولة", "Retry")} onClick={() => void editor.flush()} />
          </Alert>
        ) : null}

        {issues.length ? (
          <Alert kind={issues.some((issue) => issue.level === "error") ? "danger" : "warning"} title={t("ملاحظات التحقق", "Validation notes")}>
            <IssueList issues={issues.slice(0, 20)} />
          </Alert>
        ) : null}

        <div className="ma-cell-flex" role="tablist" style={{ gap: 6, flexWrap: "wrap", marginBlockEnd: "var(--space-3)" }}>
          {pages.map((page) => (
            <Button
              key={page.id}
              sm
              kind={page.id === activePage?.id ? "primary" : "ghost"}
              label={`${page.title?.ar || page.id}${page.id === resultPageId ? t(" · النتيجة", " · result") : ""}`}
              onClick={() => {
                setActivePageId(page.id);
                setPreviewPageId(page.id);
                setSelectedBlockId(null);
              }}
            />
          ))}
          {canWrite ? <Button sm kind="soft" icon="plus" label={t("قسم", "Section")} onClick={addPage} /> : null}
        </div>

        {activePage ? (
          <div style={{ display: "grid", gap: "var(--space-3)" }}>
            <div className="ma-cell-flex" style={{ gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
              <div style={{ flex: "1 1 220px" }}>
                <Field
                  id="page-title-ar"
                  label={t("عنوان القسم", "Section title")}
                  value={activePage.title?.ar ?? ""}
                  readOnly={!canWrite}
                  onChange={(value) =>
                    editPage(activePage.id, (page) => ({ ...page, title: { ar: value, en: page.title?.en ?? null } }), `page-title:${activePage.id}`)
                  }
                />
              </div>
              <div style={{ flex: "1 1 220px" }}>
                <Field
                  id="page-title-en"
                  label={t("العنوان بالإنجليزية", "English title")}
                  dir="ltr"
                  value={activePage.title?.en ?? ""}
                  readOnly={!canWrite}
                  onChange={(value) =>
                    editPage(activePage.id, (page) => ({ ...page, title: { ar: page.title?.ar ?? "", en: value || null } }), `page-title-en:${activePage.id}`)
                  }
                />
              </div>
              <label className="ma-check" style={{ gap: 6 }}>
                <input
                  type="checkbox"
                  checked={activePage.show_in_trail !== false}
                  disabled={!canWrite}
                  onChange={() => editPage(activePage.id, (page) => ({ ...page, show_in_trail: page.show_in_trail === false }))}
                />
                {t("يظهر في المسار", "Show in trail")}
              </label>
              <label className="ma-check" style={{ gap: 6 }}>
                <input
                  type="checkbox"
                  checked={onResultPage}
                  disabled={!canWrite || pages[0]?.id === activePage.id}
                  onChange={() =>
                    change((current) => ({ ...current, result: current.result?.page === activePage.id ? null : { page: activePage.id, standard: true } }))
                  }
                />
                {t("شاشة النتيجة", "Result screen")}
              </label>
              {onResultPage ? (
                <label className="ma-check" style={{ gap: 6 }}>
                  <input
                    type="checkbox"
                    checked={doc.result?.standard !== false}
                    disabled={!canWrite}
                    onChange={() =>
                      change((current) => ({ ...current, result: { page: activePage.id, standard: current.result?.standard === false } }))
                    }
                  />
                  {t("مع تحليل المحاور المعتاد", "With the usual dimension breakdown")}
                </label>
              ) : null}
              {canWrite ? (
                <span className="ma-cell-flex" style={{ gap: 4 }}>
                  <Button sm kind="ghost" icon="up" label={t("قبل", "Earlier")} disabled={pages[0]?.id === activePage.id} onClick={() => movePage(activePage.id, -1)} />
                  <Button sm kind="ghost" icon="down" label={t("بعد", "Later")} disabled={pages.at(-1)?.id === activePage.id} onClick={() => movePage(activePage.id, 1)} />
                  <Button sm kind="ghost" icon="trash" label={t("حذف القسم", "Delete section")} disabled={pages.length <= 1} onClick={() => deletePage(activePage.id)} />
                </span>
              ) : null}
            </div>

            {onResultPage ? (
              <Alert kind="info" title={t("هذا القسم هو شاشة النتيجة", "This section is the result screen")}>
                <p className="ma-help" style={{ margin: 0 }}>
                  {t(
                    "يظهر عند نهاية التجربة فوق الدرجة والنقاط والخطوات التالية، ولا يكون خطوة في المسار. استخدم فيه بلوكات العرض فقط (نص، مؤشرات، رسوم، خط زمني) أو واجهة مخصصة نطاقها «result». القيم: {{result.overall}} و{{result.readiness}} و{{result.percentile}} و{{metric.<id>}}، ومصادر الرسوم result.dimensions و metric:<id> و var:<id>. افتح المعاينة على هذا القسم لترى نتيجة تجربة فعلية.",
                    "It shows when the run ends, above the score, XP and next steps, and is never a step. Use display blocks only (text, stats, charts, timeline) or custom UI with scope “result”. Values: {{result.overall}}, {{result.readiness}}, {{result.percentile}}, {{metric.<id>}}; chart sources result.dimensions, metric:<id> and var:<id>. Open the preview on this section to see the result of a real run.",
                  )}
                </p>
              </Alert>
            ) : null}

            <details>
              <summary className="ma-help" style={{ cursor: "pointer" }}>
                {t(
                  `تأثيرات عند دخول القسم (${activePage.on_enter?.length ?? 0})`,
                  `Effects when the section opens (${activePage.on_enter?.length ?? 0})`,
                )}
              </summary>
              <fieldset disabled={!canWrite} style={{ border: 0, padding: 0, margin: "var(--space-2) 0 0" }}>
                <SchemaForm
                  key={`on-enter:${activePage.id}`}
                  schema={{ ...pageEffectsSchema, title: t("تُطبَّق مرة واحدة أول مرة يفتح فيها الطالب القسم", "Applied once, the first time the learner opens the section") }}
                  value={activePage.on_enter ?? []}
                  onChange={(effects) => editPage(activePage.id, (page) => ({ ...page, on_enter: effects as unknown[] }), `on-enter:${activePage.id}`)}
                  issues={pageEffectIssues}
                />
              </fieldset>
            </details>

            {pageNextSchema ? (
              <details>
                <summary className="ma-help" style={{ cursor: "pointer" }}>
                  {t("القسم التالي بشرط", "Conditional next section")} ({(activePage.next ?? []).length})
                </summary>
                <p className="ma-help">
                  {t(
                    "أول قاعدة يتحقق شرطها تحدد القسم التالي (مثل metric.revenue >= 11000). الخادم هو من يختار؛ إن لم تتحقق أي قاعدة يذهب المتدرّب إلى القسم التالي المعتاد.",
                    "The first rule whose condition holds decides the next section (for example metric.revenue >= 11000). The server picks it; when no rule holds the learner goes to the usual next section.",
                  )}
                </p>
                <fieldset disabled={!canWrite} style={{ border: 0, padding: 0, margin: "var(--space-2) 0 0" }}>
                  <SchemaForm
                    key={`next:${activePage.id}`}
                    schema={{ ...pageNextSchema, title: t("القواعد", "Rules") }}
                    value={activePage.next ?? []}
                    onChange={(next) => editPage(activePage.id, (page) => ({ ...page, next: next as unknown[] }), `next:${activePage.id}`)}
                    issues={pageNextIssues}
                  />
                </fieldset>
              </details>
            ) : null}

            {activePage.blocks.length === 0 ? (
              <Empty
                text={t("القسم فارغ. أضف أول بلوك.", "Empty section. Add the first block.")}
                action={canWrite ? <Button sm kind="primary" label={t("إضافة بلوك", "Add block")} onClick={() => openPalette(null)} /> : undefined}
              />
            ) : (
              renderRows(activePage.blocks, 0)
            )}
            {canWrite ? (
              <Button
                sm
                kind="soft"
                icon="plus"
                label={selectedBlock ? t("إضافة بلوك بعد المحدد", "Add block after selection") : t("إضافة بلوك", "Add block")}
                onClick={() => openPalette(null)}
              />
            ) : null}
          </div>
        ) : (
          <Empty text={t("لا صفحات في هذا السيناريو.", "This scenario has no sections.")} />
        )}
      </Card>

      {selectedBlock && selectedType ? (
        <Card
          title={t(`خصائص: ${selectedType.label.ar}`, `Props: ${selectedType.label.en}`)}
          actions={
            <span className="ma-cell-flex" style={{ gap: 6 }}>
              <Button sm kind={inspectorTab === "form" ? "soft" : "ghost"} label={t("نموذج", "Form")} onClick={() => setInspectorTab("form")} />
              <Button sm kind={inspectorTab === "json" ? "soft" : "ghost"} label="JSON" onClick={() => setInspectorTab("json")} />
              <Button sm kind="ghost" icon="x" label={t("إغلاق", "Close")} onClick={() => setSelectedBlockId(null)} />
            </span>
          }
        >
          <div className="ma-form-grid">
            <Field id="block-id" label={t("المعرّف", "Id")} value={selectedBlock.id} dir="ltr" readOnly onChange={() => undefined} />
            <Field id="block-type" label={t("النوع", "Type")} value={selectedBlock.type} dir="ltr" readOnly onChange={() => undefined} />
          </div>
          <div className="ma-cell-flex" style={{ gap: 12, flexWrap: "wrap", marginBlock: "var(--space-3)" }}>
            <label className="ma-check" style={{ gap: 8 }}>
              <input
                type="checkbox"
                checked={Boolean(selectedBlock.admin_only)}
                disabled={!canWrite}
                onChange={() => updateBlock(selectedBlock.id, (block) => ({ ...block, admin_only: !block.admin_only }), `admin:${selectedBlock.id}`)}
              />
              {t("إداري فقط (لا يظهر للطالب)", "Admin only (never sent to learners)")}
            </label>
            {pages.length > 1 && canWrite ? (
              <SelectField
                label={t("نقل إلى قسم", "Move to section")}
                value=""
                onChange={(pageId) => pageId && moveBlockToPage(selectedBlock.id, pageId)}
                options={[
                  { value: "", label: t("اختر قسمًا…", "Choose a section…") },
                  ...pages.filter((page) => page.id !== activePage?.id).map((page) => ({ value: page.id, label: page.title?.ar || page.id })),
                ]}
              />
            ) : null}
          </div>
          {selectedStamp && inspectorTab === "form" ? (
            <TemplateBlockCard
              block={selectedBlock}
              entry={templates.find((item) => item.template === selectedStamp.key) ?? (templateCatalog.data?.items ?? []).find((item) => item.template === selectedStamp.key)}
              loaded={!!templateCatalog.data}
              canWrite={canWrite}
              issues={blockIssues}
              updating={refreshTemplate.isPending}
              onUpdate={() => refreshTemplate.mutate(selectedBlock.id)}
              onSettings={(data) => updateBlock(selectedBlock.id, (block) => ({ ...block, props: { ...block.props, data } }), `template-data:${selectedBlock.id}`)}
            />
          ) : null}
          <fieldset disabled={!canWrite} style={{ border: 0, padding: 0, margin: 0 }}>
            <SchemaForm
              key={`${selectedBlock.id}:${inspectorTab}`}
              schema={inspectorTab === "form" ? (selectedFormSchema ?? (selectedType.props_schema as JsonSchema)) : { type: "object", additionalProperties: true }}
              value={selectedBlock.props}
              onChange={(props) =>
                updateBlock(selectedBlock.id, (block) => ({ ...block, props: props as Record<string, unknown> }), `props:${selectedBlock.id}`)
              }
              issues={blockIssues}
            />
          </fieldset>
          {blockIssues.length ? <IssueList issues={blockIssues} /> : null}
        </Card>
      ) : null}

      <Card title={t("مكتبة الحقول والأشخاص", "Fields & personas library")}>
        <p className="ma-help">
          {t(
            "الحقول تُعرَّف مرة واحدة ويشير إليها بلوك النموذج بمعرّفها؛ الأشخاص يُستخدمون في بلوكات الحوار. الحقائق المخفية والمحفزات لا تُرسل للطالب.",
            "Fields are defined once and referenced by id from form blocks; personas are used by dialogue blocks. Hidden facts and triggers are never sent to learners.",
          )}
        </p>
        <fieldset disabled={!canWrite} style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: "var(--space-4)" }}>
          <div>
            <SchemaForm
              schema={librarySchema("fields", t("الحقول", "Fields"))}
              value={doc.fields ?? []}
              onChange={(fields) => change((current) => ({ ...current, fields: fields as unknown[] }), "library:fields")}
              issues={libraryIssues("fields")}
            />
          </div>
          <div>
            <SchemaForm
              schema={librarySchema("personas", t("الأشخاص", "Personas"))}
              value={doc.personas ?? []}
              onChange={(personas) => change((current) => ({ ...current, personas: personas as unknown[] }), "library:personas")}
              issues={libraryIssues("personas")}
            />
          </div>
        </fieldset>
      </Card>

      {documentSchema.properties?.events ? (
        <Card title={t("عقد الواجهات المخصصة: الأحداث والمقاييس والتشغيلات", "Custom UI contract: events, metrics and playthroughs")}>
          <p className="ma-help">
            {t(
              "الواجهة المخصصة تُبلغ فقط بما فعله المتدرّب (lab.emit)، والخادم يطبّق أثر الحدث ويحسب المقاييس ويقيّم. الأحداث: الاسم وشكل البيانات والحدود والأثر. المقاييس: صيغة تُحسب من المتغيرات (مثل var.price * var.units). التشغيلات: خطوات متدرّب قوي وآخر ضعيف مع النتيجة المتوقعة؛ يشغّلها فحص الجودة قبل طلب النشر.",
              "Custom UI only reports what the learner did (lab.emit); the server applies the event's effects, computes the metrics and scores. Events: name, payload shape, limits and effects. Metrics: a formula over the variables (for example var.price * var.units). Playthroughs: the steps of a strong learner and a weak one with the result you expect; the quality check plays them before a publish request.",
            )}
          </p>
          <fieldset disabled={!canWrite} style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: "var(--space-4)" }}>
            <SchemaForm
              schema={librarySchema("events", t("الأحداث", "Events"))}
              value={doc.events ?? []}
              onChange={(events) => change((current) => ({ ...current, events: events as unknown[] }), "contract:events")}
              issues={libraryIssues("events")}
            />
            <SchemaForm
              schema={librarySchema("metrics", t("المقاييس", "Metrics"))}
              value={doc.metrics ?? []}
              onChange={(metrics) => change((current) => ({ ...current, metrics: metrics as unknown[] }), "contract:metrics")}
              issues={libraryIssues("metrics")}
            />
            <SchemaForm
              schema={librarySchema("runs", t("التشغيلات المعلنة", "Declared playthroughs"))}
              value={doc.runs ?? []}
              onChange={(runs) => change((current) => ({ ...current, runs: runs as unknown[] }), "contract:runs")}
              issues={libraryIssues("runs")}
            />
          </fieldset>
        </Card>
      ) : null}

      {aiSchema ? (
        <Card title={t("الذكاء الحي: شخصيات تردّ بنفسها وإجابات يقيّمها الذكاء", "Live AI: characters that answer and AI-graded answers")}>
          <p className="ma-help">
            {t(
              "الشخصية الحية يلعبها نموذج: المتدرّب يكتب ما يشاء (بلوك «محادثة حيّة») والنموذج يردّ في دورها. الهدف والحقائق لا تُرسل للمتدرّب. الشخصية تغيّر الحالة فقط عبر إشاراتها: أحداث في العقد أعلاه عليها by: \"ai\". الردود المكتوبة (fallback) تُستخدم للزائر ولمن لا يملك نقاطًا؛ بدونها يحتاج المعمل تسجيل الدخول ونقاطًا. الإجابات المكتوبة (بلوك «إجابة مكتوبة») تُقيَّم بمعيار ai_judge في التقييم الناتج. المعمل يستخدم نقاط الذكاء الاصطناعي للمتدرّب.",
              "A live character is played by a model: the learner writes anything (the \"Live AI chat\" block) and the model answers in role. The goal and facts are never sent to the learner. The character changes the state only through its signals: events of the contract above marked by: \"ai\". Scripted replies (fallback) serve guests and learners without points; without them the lab needs sign-in and points. Hand-ins (the \"Hand-in\" block) are graded by an ai_judge term in the outcome rubric. The lab spends the learner's AI points.",
            )}
          </p>
          <fieldset disabled={!canWrite} style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: "var(--space-4)" }}>
            {doc.ai ? (
              <div style={{ display: "grid", gap: "var(--space-2)" }}>
                <SchemaForm
                  schema={aiSchema}
                  value={doc.ai}
                  onChange={(ai) => change((current) => ({ ...current, ai }), "contract:ai")}
                  issues={libraryIssues("ai")}
                />
                <div>
                  <Button sm kind="ghost" icon="trash" label={t("إزالة الذكاء الحي", "Remove live AI")} onClick={() => change((current) => ({ ...current, ai: null }))} />
                </div>
              </div>
            ) : (
              <div>
                <Button
                  sm
                  kind="soft"
                  icon="plus"
                  label={t("إضافة ذكاء حي", "Add live AI")}
                  onClick={() => change((current) => ({ ...current, ai: { personas: [], submissions: [], feedback: null } }))}
                />
              </div>
            )}
          </fieldset>
          {doc.ai && (aiPersonaIds.length || aiHasSubmissions) ? (
            <div style={{ marginBlockStart: "var(--space-4)", paddingBlockStart: "var(--space-4)", borderBlockStart: "1px solid var(--line)" }}>
              <AiLivePanel labId={labId} scenarioKey={scenarioKey} content={doc as unknown as Record<string, unknown>} personas={aiPersonaIds} />
            </div>
          ) : null}
        </Card>
      ) : null}

      <Card title={t("الحالة الحية والتقييم الناتج", "Live state & outcome rubric")}>
        <p className="ma-help">
          {t(
            "المتغيرات أرقام أو نصوص أو مفاتيح تغيّرها اختيارات الطالب وأحداث الواجهات (effects). تظهر في البطاقات والرسوم عبر {{var.id}} وتُقيَّم في التقييم الناتج. التقييم الناتج اختياري: يحسب درجات الأبعاد من الحالة النهائية بشروط مثل var.trust >= 70.",
            "Variables are numbers, text or flags that learner choices and widget events change (effects). Show them in tiles and charts with {{var.id}} and score them in the outcome rubric. The rubric is optional: it scores dimensions from the final state with terms like var.trust >= 70.",
          )}
        </p>
        <fieldset disabled={!canWrite} style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: "var(--space-4)" }}>
          <SchemaForm
            schema={librarySchema("variables", t("المتغيرات", "Variables"))}
            value={doc.variables ?? []}
            onChange={(variables) => change((current) => ({ ...current, variables: variables as unknown[] }), "state:variables")}
            issues={libraryIssues("variables")}
          />
          {doc.rubric ? (
            <div style={{ display: "grid", gap: "var(--space-2)" }}>
              <SchemaForm
                schema={{ ...(documentSchema.$defs?.OutcomeRubric ?? { type: "object" }), title: t("التقييم الناتج", "Outcome rubric"), $defs: documentSchema.$defs } as JsonSchema}
                value={doc.rubric}
                onChange={(rubric) => change((current) => ({ ...current, rubric }), "state:rubric")}
                issues={libraryIssues("rubric")}
              />
              <span>
                <Button sm kind="ghost" icon="trash" label={t("إزالة التقييم الناتج", "Remove outcome rubric")} onClick={() => change((current) => ({ ...current, rubric: null }))} />
              </span>
            </div>
          ) : (
            <span>
              <Button
                sm
                kind="soft"
                icon="plus"
                label={t("إضافة تقييم ناتج", "Add outcome rubric")}
                onClick={() => change((current) => ({ ...current, rubric: { dimensions: [], verdicts: [], highlights: [] } }))}
              />
            </span>
          )}
        </fieldset>
      </Card>

      {showHistory ? (
        <HistoryPanel
          labId={labId}
          scenarioId={document.scenario_id}
          baseRevision={editor.revision}
          canWrite={canWrite}
          beforeRestore={editor.flush}
          onRestored={async () => {
            const latest = await getBlockDocument(labId, scenarioKey);
            editor.replace(latest);
            setSelectedBlockId(null);
            void queryClient.invalidateQueries({ queryKey: labsKeys.detail(labId) });
          }}
        />
      ) : null}

      <Modal
        open={palette}
        onOpenChange={(open) => {
          setPalette(open);
          if (!open) setAddParentId(null);
        }}
        title={paletteParent ? t(`إضافة داخل ${paletteParent.id}`, `Add inside ${paletteParent.id}`) : t("إضافة بلوك", "Add block")}
        size="lg"
        description={t("اختر نوع البلوك. تُملأ الخصائص الافتراضية ويمكنك تعديلها بعد الإضافة.", "Pick a block type. Defaults are filled; edit the props after adding.")}
      >
        {templates.length && (!paletteAccepts?.length || paletteAccepts.includes("surface")) ? (
          <div className="ma-field">
            <span className="ma-label">{t("قوالب الواجهات المعتمدة", "Approved UI templates")}</span>
            <span className="ma-help">
              {t("واجهات خاصة اعتمدها مراجِع. استخدامها لا يحتاج مراجعة كود ثانية.", "Custom UI a reviewer approved. Using one needs no second code review.")}
            </span>
            <div className="ma-form-grid">
              {templates.map((entry) => (
                <button
                  key={entry.template}
                  type="button"
                  className="ma-btn ma-btn--soft"
                  style={{ justifyContent: "space-between", minHeight: 56 }}
                  disabled={!canWrite || insertTemplate.isPending}
                  title={entry.usage ?? entry.description?.ar ?? undefined}
                  onClick={() => insertTemplate.mutate(entry)}
                >
                  <span>{t(entry.label.ar, entry.label.en || entry.label.ar)}</span>
                  <span className="ma-help">{t(categoryLabel(entry.category).ar, categoryLabel(entry.category).en)} · v{entry.version}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {paletteGroups.map(([category, items]) => (
          <div key={category} className="ma-field">
            <span className="ma-label">{t(CATEGORY_LABEL[category]?.ar ?? category, CATEGORY_LABEL[category]?.en ?? category)}</span>
            <div className="ma-form-grid">
              {items.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  className="ma-btn ma-btn--soft"
                  style={{ justifyContent: "space-between", minHeight: 56 }}
                  onClick={() => addBlock(item)}
                >
                  <span>{t(item.label.ar, item.label.en)}</span>
                  <span className="ma-help">{item.type}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </Modal>

      <Modal
        open={editor.saveState === "conflict"}
        onOpenChange={() => undefined}
        title={t("تعديل متزامن", "Edited elsewhere")}
        description={t(
          "حفظ شخص آخر (أو تبويب آخر) هذا السيناريو بعد أن فتحته. اختر: تحميل نسخته وإلغاء تعديلاتك، أو حفظ نسختك فوقها (تبقى نسخته في السجل).",
          "Someone else (or another tab) saved this scenario after you opened it. Load their version and drop your edits, or save yours on top (theirs stays in the history).",
        )}
        footer={
          <>
            <Button kind="ghost" label={t("تحميل نسختهم", "Load theirs")} onClick={() => void editor.reload()} />
            <Button kind="primary" label={t("حفظ نسختي فوقها", "Keep mine")} onClick={() => void editor.overwrite()} />
          </>
        }
      >
        <span />
      </Modal>
    </>
  );
}

/** A surface block that came from a UI template: which version, whether its code is still the approved one, and its settings. */
function TemplateBlockCard({
  block,
  entry,
  loaded,
  canWrite,
  issues,
  updating,
  onUpdate,
  onSettings,
}: {
  block: BlockNode;
  entry: UiTemplateCatalogEntry | undefined;
  loaded: boolean;
  canWrite: boolean;
  issues: SchemaIssue[];
  updating: boolean;
  onUpdate: () => void;
  onSettings: (data: Record<string, unknown>) => void;
}) {
  const t = useT();
  const stamp = templateStamp(block.props);
  if (!stamp) return null;
  const behind = !!entry && entry.version > stamp.version;
  const edited = !!entry && entry.version === stamp.version && !sameCode(block.props, entry.props);
  const schema = (stamp.settings_schema ?? entry?.settings_schema ?? { type: "object", properties: {} }) as JsonSchema;
  const hasSettings = Object.keys(schema.properties ?? {}).length > 0;
  return (
    <div className="ma-field" style={{ border: "1px solid var(--line)", borderRadius: "var(--radius-control)", padding: "var(--space-3)", marginBlockEnd: "var(--space-3)", gap: "var(--space-2)" }}>
      <div className="ma-cell-flex" style={{ justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <span>
          <strong>{t("من قالب", "From the template")}</strong>{" "}
          <bdi dir="ltr">{stamp.key}</bdi> · v{stamp.version}{" "}
          <Badge def={edited ? { label: { ar: "الكود معدَّل: يُراجَع من جديد", en: "Code edited: reviewed again" }, tone: "warning" } : { label: { ar: "كود معتمد", en: "Approved code" }, tone: "success" }} />
        </span>
        {behind && canWrite ? (
          <Button sm kind="soft" icon="refresh" label={updating ? t("جارٍ التحديث…", "Updating…") : t(`التحديث إلى v${entry.version}`, `Update to v${entry.version}`)} disabled={updating} onClick={onUpdate} />
        ) : null}
      </div>
      {loaded && !entry ? <span className="ma-help">{t("هذا القالب لم يعد في المكتبة (مؤرشف). البلوك يبقى يعمل بنسخته.", "This template is no longer in the library (archived). The block keeps working with its copy.")}</span> : null}
      {behind ? <span className="ma-help">{t("يوجد إصدار أحدث معتمد. التحديث يحتفظ بإعداداتك.", "A newer approved version exists. Updating keeps your settings.")}</span> : null}
      {entry?.usage ? <span className="ma-help" style={{ whiteSpace: "pre-wrap" }}>{entry.usage}</span> : null}
      {hasSettings ? (
        <fieldset disabled={!canWrite} style={{ border: 0, padding: 0, margin: 0, minInlineSize: 0 }}>
          <span className="ma-label">{t("إعدادات القالب", "Template settings")}</span>
          <SchemaForm
            schema={schema}
            value={(block.props.data ?? {}) as Record<string, unknown>}
            onChange={(data) => onSettings((data ?? {}) as Record<string, unknown>)}
            issues={issues}
            path="/data"
          />
        </fieldset>
      ) : (
        <span className="ma-help">{t("هذا القالب بلا إعدادات.", "This template has no settings.")}</span>
      )}
    </div>
  );
}

function summaryOf(block: BlockNode, t: (ar: string, en: string) => string): string {
  const props = block.props ?? {};
  for (const key of ["title", "prompt", "text", "label", "markdown"]) {
    const value = props[key];
    if (typeof value === "string" && value.trim()) return value.trim().slice(0, 80);
    if (value && typeof value === "object" && typeof (value as { ar?: string }).ar === "string") {
      return (value as { ar: string }).ar.slice(0, 80);
    }
  }
  // Messenger threads are named after the contact; tabs and columns after their panels.
  const contact = (props.contact as { name?: string } | undefined)?.name;
  if (contact) return contact.slice(0, 80);
  const panels = (block.children ?? []).map((child) => summaryOf(child, t)).filter((label) => label !== blockFallback(t));
  if (panels.length) return panels.join(" · ").slice(0, 80);
  return blockFallback(t);
}

function blockFallback(t: (ar: string, en: string) => string): string {
  return t("بلوك", "Block");
}

function slug(value: string): string {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "block";
}

function uniquePageId(pages: BlockPage[], title: string): string {
  const known = new Set(pages.map((page) => page.id));
  const base = slug(title);
  if (!known.has(base)) return base;
  let index = 2;
  while (known.has(`${base}-${index}`)) index += 1;
  return `${base}-${index}`;
}

