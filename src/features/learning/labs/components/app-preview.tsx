import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { playAppEngine, previewAppEngine, type AppIssue } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Button, Card } from "@/components/ui/kit";
import { StorefrontViewport } from "@/features/learning/studio/preview/storefront-frame";
import { usePreviewChannel, type PreviewDevice, type PreviewRequestHandler } from "@/features/learning/studio/preview/use-preview-channel";

const DEBOUNCE_MS = 500;
const MAX_ACTIONS = 200;
const MAX_WAITING = 20;

/**
 * An app engine running in the storefront's lab frame with one scenario's data. The server joins the
 * app and the data into the document a learner's run plays (`app/preview`) and plays the learner's
 * actions through the real engine and scorer (`app/play`), so the preview ends on the real result.
 * Nothing is saved. `data` is the scenario's data (default: the app's own defaults); `definition`
 * previews an unsaved engine draft. `onIssues` gets what the check says about what is on screen.
 */
export function AppPreviewCard({
  engineId,
  name,
  data,
  definition,
  title,
  help,
  onIssues,
}: {
  engineId: string;
  name: string;
  data?: Record<string, unknown> | null;
  definition?: Record<string, unknown> | null;
  title?: string;
  help?: string;
  onIssues?: (issues: AppIssue[]) => void;
}) {
  const t = useT();
  const [device, setDevice] = useState<PreviewDevice>("desktop");
  const [shown, setShown] = useState<{ content: Record<string, unknown>; definition: Record<string, unknown> } | null>(null);
  const [failed, setFailed] = useState(false);
  const input = useMemo(() => ({ data: data ?? null, definition: definition ?? null }), [data, definition]);
  const latest = useRef({ engineId, input });
  const issuesRef = useRef(onIssues);
  useEffect(() => {
    latest.current = { engineId, input };
    issuesRef.current = onIssues;
  }, [engineId, input, onIssues]);

  // The server builds the document the frame renders; typing waits a moment first.
  useEffect(() => {
    const abort = new AbortController();
    const timer = window.setTimeout(() => {
      previewAppEngine(engineId, input, abort.signal).then(
        (result) => {
          setFailed(false);
          if (Object.keys(result.content).length) setShown({ content: result.content, definition: result.definition });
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
  }, [engineId, input]);

  const message = useMemo(() => {
    if (!shown) return null;
    const scoring = (shown.definition.scoring as Record<string, unknown> | undefined) ?? { dimensions: [], readiness: { ready: 60, excellent: 80 } };
    return {
      type: "render",
      page_id: null,
      blocks: {
        lab_id: "00000000-0000-0000-0000-000000000000",
        version: 0,
        engine: "blocks",
        scorer: "server",
        card: {
          slug: `app-engine-${engineId}`,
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
          scoring,
          recommendations: {},
          scenario_selection: "first",
          locale: "ar",
        },
        scenarios: [{ key: "main", title: name, weight: 1, sort_order: 0 }],
        scenario: { key: "main", title: name, schema_version: 1, catalog_version: 1, content: shown.content },
        preview: true,
      },
    };
  }, [shown, engineId, name]);

  const queue = useRef<Promise<void>>(Promise.resolve());
  const waiting = useRef(0);
  const play = useCallback<PreviewRequestHandler>((request, post) => {
    if (request.type !== "play" || typeof request.id !== "number") return;
    const reply = (result: unknown) => post({ type: "played", id: request.id, result });
    const actions = Array.isArray(request.actions)
      ? request.actions.filter((action): action is Record<string, unknown> => !!action && typeof action === "object" && !Array.isArray(action))
      : [];
    if (actions.length > MAX_ACTIONS || waiting.current >= MAX_WAITING) {
      reply(null);
      return;
    }
    waiting.current += 1;
    const current = latest.current;
    queue.current = queue.current
      .then(() => playAppEngine(current.engineId, { ...current.input, actions }))
      .then(
        (played) => reply({ page: played.page, state: played.state, steps: played.steps, scorecard: played.scorecard ?? null, result: played.result ?? null }),
        () => reply(null),
      )
      .finally(() => {
        waiting.current -= 1;
      });
  }, []);

  const target = useMemo(() => ({ kind: "lab" as const, key: `app-engine-${engineId}` }), [engineId]);
  const channel = usePreviewChannel("/preview/lab", message, target, play);

  return (
    <Card
      title={title ?? t("معاينة التطبيق", "App preview")}
      actions={
        <span className="ma-cell-flex" style={{ gap: 6, flexWrap: "wrap" }}>
          <Button sm kind={device === "desktop" ? "soft" : "ghost"} label={t("سطح المكتب", "Desktop")} onClick={() => setDevice("desktop")} />
          <Button sm kind={device === "mobile" ? "soft" : "ghost"} label={t("الهاتف", "Mobile")} onClick={() => setDevice("mobile")} />
          <Button sm kind="ghost" icon="refresh" label={t("إعادة التحميل", "Reload")} onClick={channel.reload} />
        </span>
      }
    >
      <p className="ma-help">
        {help ??
          t(
            "التطبيق كما يراه المتدرّب ببيانات هذا السيناريو. الأحداث والتقييم يمرّان على المحرّك الحقيقي ولا يُحفظ شيء.",
            "The app as a learner sees it with this scenario's data. Events and scoring go through the real engine and nothing is saved.",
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
        title={title ?? t("معاينة التطبيق", "App preview")}
        onLoad={channel.notifyLoaded}
        onRetry={channel.reload}
      />
    </Card>
  );
}
