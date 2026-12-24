import { useEffect, useRef, useState } from "react";

import type { EmailFindings, EmailPreview } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import { Alert, ErrorAlert } from "@/components/ui/kit";

const DEBOUNCE_MS = 400;

/**
 * Live e-mail preview: the unsaved draft is rendered by the backend (same sandboxed renderer the sends use),
 * then shown in a script-less `srcdoc` iframe at desktop or phone width. Debounced; the previous request is
 * aborted. `onFindings` receives the checks of each render.
 */
export function EmailPreviewPane<T>({
  input,
  render,
  onFindings,
  showText = true,
  startWidth = "desktop",
}: {
  input: T;
  render: (body: T, signal: AbortSignal) => Promise<EmailPreview>;
  onFindings?: (findings: EmailFindings) => void;
  showText?: boolean;
  /** Phone fits a narrow column, where the desktop layout is cut off. */
  startWidth?: "desktop" | "mobile";
}) {
  const t = useT();
  const renderRef = useRef(render);
  const findingsRef = useRef(onFindings);
  const [result, setResult] = useState<EmailPreview | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [width, setWidth] = useState(startWidth);
  const [view, setView] = useState<"html" | "text">("html");
  const serialized = JSON.stringify(input);

  useEffect(() => {
    renderRef.current = render;
    findingsRef.current = onFindings;
  }, [render, onFindings]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      renderRef
        .current(JSON.parse(serialized) as T, controller.signal)
        .then((next) => {
          setResult(next);
          setError(null);
          findingsRef.current?.(next.findings);
        })
        .catch((err: unknown) => {
          if (!controller.signal.aborted) setError(err);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [serialized]);

  return (
    <div className="ma-em-preview">
      <div className="ma-em-preview__bar">
        <div className="ma-em-seg" role="group" aria-label={t("عرض المعاينة", "Preview view")}>
          <button type="button" aria-pressed={view === "html" && width === "desktop"} onClick={() => { setView("html"); setWidth("desktop"); }}>
            {t("حاسوب", "Desktop")}
          </button>
          <button type="button" aria-pressed={view === "html" && width === "mobile"} onClick={() => { setView("html"); setWidth("mobile"); }}>
            {t("جوال", "Phone")}
          </button>
          {showText ? (
            <button type="button" aria-pressed={view === "text"} onClick={() => setView("text")}>
              {t("نص عادي", "Plain text")}
            </button>
          ) : null}
        </div>
        {loading ? <span className="ma-em-stat" role="status">{t("جارٍ العرض…", "Rendering…")}</span> : null}
      </div>
      {result?.subject !== undefined ? (
        <div className="ma-em-preview__subject">
          <small>{t("العنوان", "Subject")}</small>
          {result.subject || t("(بدون عنوان)", "(no subject)")}
        </div>
      ) : null}
      {result && !result.ok ? (
        <Alert kind="danger" title={t("تعذّر عرض الرسالة", "Couldn't render the e-mail")}>
          <code dir="ltr">{result.error}</code>
        </Alert>
      ) : null}
      <ErrorAlert error={error} title={t("تعذّر طلب المعاينة", "Couldn't load the preview")} />
      {view === "text" && result?.text !== undefined ? (
        <div className="ma-em-preview__text" dir="auto">{result.text}</div>
      ) : (
        <div className={cn("ma-em-preview__frame", width === "mobile" && "is-mobile")} style={{ opacity: loading ? 0.6 : 1 }}>
          {result?.html ? <iframe title={t("معاينة الرسالة", "E-mail preview")} srcDoc={result.html} sandbox="" /> : null}
          {!result && loading ? <div className="ma-studio-preview__state" role="status">{t("جارٍ تحميل المعاينة…", "Loading preview…")}</div> : null}
        </div>
      )}
    </div>
  );
}

/** Errors and warnings from the checks, field by field. */
export function FindingsList({ findings }: { findings: EmailFindings | null | undefined }) {
  const t = useT();
  if (!findings || (!findings.errors.length && !findings.warnings.length)) {
    return <p className="ma-em-stat">{t("لا ملاحظات: القالب جاهز للنشر.", "No issues: ready to publish.")}</p>;
  }
  return (
    <ul className="ma-em-findings">
      {findings.errors.map((item, index) => (
        <li key={`e${index}`} className="is-error">
          <strong>{t("خطأ", "Error")}</strong> · <code>{item.field}</code> — {item.message}
        </li>
      ))}
      {findings.warnings.map((item, index) => (
        <li key={`w${index}`} className="is-warning">
          <strong>{t("تنبيه", "Warning")}</strong> · <code>{item.field}</code> — {item.message}
        </li>
      ))}
    </ul>
  );
}
