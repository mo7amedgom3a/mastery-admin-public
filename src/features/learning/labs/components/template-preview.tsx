import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { playUiTemplate, previewUiTemplate, type UiTemplateDefinition, type UiTemplateIssue } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Button, Card } from "@/components/ui/kit";
import { StorefrontViewport } from "@/features/learning/studio/preview/storefront-frame";
import { usePreviewChannel, type PreviewDevice, type PreviewRequestHandler } from "@/features/learning/studio/preview/use-preview-channel";

const DEBOUNCE_MS = 500;
const MAX_ACTIONS = 200;
const MAX_WAITING = 20;

type CardInfo = { key: string; name: { ar: string; en?: string | null } };

/**
 * A UI template running in the storefront's lab frame, on its own: a one-page lab the server builds
 * from the draft (`ui-templates/preview`). The learner's actions go through the real engine
 * (`ui-templates/play`), so the template's events and effects behave as they will in a lab. Nothing
 * is saved. `onIssues` gets what the check says about the draft on screen.
 */
export function TemplatePreviewCard({
  card,
  definition,
  settings,
  title,
  onIssues,
}: {
  card: CardInfo;
  definition: UiTemplateDefinition | Record<string, unknown>;
  settings?: Record<string, unknown> | null;
  title?: string;
  onIssues?: (issues: UiTemplateIssue[]) => void;
}) {
  const t = useT();
  const [device, setDevice] = useState<PreviewDevice>("desktop");
  const [content, setContent] = useState<Record<string, unknown> | null>(null);
  const [failed, setFailed] = useState(false);
  const input = useMemo(() => ({ card: { key: card.key, name: card.name }, definition, settings: settings ?? null }), [card.key, card.name, definition, settings]);
  const latest = useRef(input);
  const issuesRef = useRef(onIssues);
  useEffect(() => {
    latest.current = input;
    issuesRef.current = onIssues;
  }, [input, onIssues]);

  // The server turns the draft into the document the frame renders; typing waits a moment first.
  useEffect(() => {
    const abort = new AbortController();
    const timer = window.setTimeout(() => {
      previewUiTemplate(input, abort.signal).then(
        (result) => {
          setFailed(false);
          if (Object.keys(result.content).length) setContent(result.content);
          issuesRef.current?.([...result.errors, ...result.warnings]);
        },
        () => {
          if (!abort.signal.aborted) setFailed(true);
        },
      );
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [input]);

  const message = useMemo(() => {
    if (!content) return null;
    const name = card.name?.ar || card.key;
    return {
      type: "render",
      page_id: "preview",
      blocks: {
        lab_id: "00000000-0000-0000-0000-000000000000",
        version: 0,
        engine: "blocks",
        scorer: "server",
        card: {
          slug: `ui-template-${card.key}`,
          engine_key: "blocks",
          title: name,
          tagline: "",
          field_category_id: null,
          category_name: null,
          difficulty: "beginner",
          minutes: 5,
          color: "sky",
          skills: [],
        },
        definition: {
          role: "",
          scenario: "",
          targets: [],
          constraints: [],
          phases: [],
          requirements: [],
          scoring: { dimensions: [], readiness: { ready: 60, excellent: 80 } },
          recommendations: {},
          scenario_selection: "first",
          locale: "ar",
        },
        scenarios: [{ key: "main", title: name, weight: 1, sort_order: 0 }],
        scenario: { key: "main", title: name, schema_version: 1, catalog_version: 1, content },
        preview: true,
      },
    };
  }, [content, card.key, card.name]);

  const queue = useRef<Promise<void>>(Promise.resolve());
  const waiting = useRef(0);
  const play = useCallback<PreviewRequestHandler>((data, post) => {
    if (data.type !== "play" || typeof data.id !== "number") return;
    const reply = (result: unknown) => post({ type: "played", id: data.id, result });
    const actions = Array.isArray(data.actions)
      ? data.actions.filter((action): action is Record<string, unknown> => !!action && typeof action === "object" && !Array.isArray(action))
      : [];
    if (actions.length > MAX_ACTIONS || waiting.current >= MAX_WAITING) {
      reply(null);
      return;
    }
    waiting.current += 1;
    queue.current = queue.current
      .then(() => playUiTemplate({ ...latest.current, actions }))
      .then(
        (played) => reply({ page: played.page, state: played.state, steps: played.steps }),
        () => reply(null),
      )
      .finally(() => {
        waiting.current -= 1;
      });
  }, []);

  const target = useMemo(() => ({ kind: "lab" as const, key: `ui-template-${card.key}` }), [card.key]);
  const channel = usePreviewChannel("/preview/lab", message, target, play);

  return (
    <Card
      title={title ?? t("معاينة القالب", "Template preview")}
      actions={
        <span className="ma-cell-flex" style={{ gap: 6, flexWrap: "wrap" }}>
          <Button sm kind={device === "desktop" ? "soft" : "ghost"} label={t("سطح المكتب", "Desktop")} onClick={() => setDevice("desktop")} />
          <Button sm kind={device === "mobile" ? "soft" : "ghost"} label={t("الهاتف", "Mobile")} onClick={() => setDevice("mobile")} />
          <Button sm kind="ghost" icon="refresh" label={t("إعادة التحميل", "Reload")} onClick={channel.reload} />
        </span>
      }
    >
      <p className="ma-help">
        {t(
          "القالب كما يراه المتدرّب، وحده في صفحة واحدة. الأحداث تمرّ على المحرّك الحقيقي ولا يُحفظ شيء.",
          "The template as a learner sees it, alone on one page. Events go through the real engine and nothing is saved.",
        )}
      </p>
      {failed ? <p className="ma-help" role="alert">{t("تعذّر تجهيز المعاينة. تحقّق من الاتصال ثم أعد التحميل.", "The preview could not be prepared. Check the connection, then reload.")}</p> : null}
      <StorefrontViewport
        frameRef={channel.frameRef}
        url={channel.url}
        ready={channel.ready}
        blocked={channel.blocked}
        tokenError={channel.tokenError}
        device={device}
        title={t("معاينة القالب", "Template preview")}
        onLoad={channel.notifyLoaded}
        onRetry={channel.reload}
      />
    </Card>
  );
}
