import { useEffect, useRef, useState } from "react";

import { renderCertificatePreview, renderCpdPreview, type CertificatePreviewInput, type CpdPreviewInput } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { ErrorAlert } from "@/components/ui/kit";

/** A4 at 96 dpi: the sizes the certificate HTML is laid out at. */
const LANDSCAPE = { width: 1123, height: 794 };
const PORTRAIT = { width: 794, height: 1123 };
const DEBOUNCE_MS = 300;

/**
 * Live certificate preview. The draft settings are rendered by the backend with the same template the issued
 * PDF is printed from (so what the admin sees is what customers get), then shown in a sandboxed `srcdoc`
 * iframe scaled to the panel width. Requests are debounced and the previous one is aborted.
 */
export function CertificatePreviewFrame({
  productRef,
  input,
}: {
  productRef: string;
  input: CertificatePreviewInput;
}) {
  return (
    <HtmlPreviewFrame
      page={LANDSCAPE}
      input={input}
      render={(body, signal) => renderCertificatePreview(productRef, body, signal)}
      deps={productRef}
    />
  );
}

/** The official CPD certificate draft (A4 portrait). */
export function CpdPreviewFrame({ input }: { input: CpdPreviewInput }) {
  return <HtmlPreviewFrame page={PORTRAIT} input={input} render={renderCpdPreview} />;
}

function HtmlPreviewFrame<T>({
  page,
  input,
  render,
  deps = "",
}: {
  page: { width: number; height: number };
  input: T;
  render: (body: T, signal: AbortSignal) => Promise<string>;
  /** Anything besides the input that should trigger a new render. */
  deps?: string;
}) {
  const t = useT();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const renderRef = useRef(render);
  const [scale, setScale] = useState(0.5);
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const serialized = JSON.stringify(input);

  useEffect(() => {
    renderRef.current = render;
  }, [render]);

  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / page.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, [page.width]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      renderRef
        .current(JSON.parse(serialized) as T, controller.signal)
        .then((next) => {
          setHtml(next);
          setError(null);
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
  }, [serialized, deps]);

  return (
    <div>
      <div
        ref={wrapRef}
        className="ma-cert-preview"
        style={{
          position: "relative",
          width: "100%",
          height: page.height * scale,
          overflow: "hidden",
          borderRadius: 8,
          border: "1px solid var(--line, #e5e5ea)",
          background: "#fff",
          boxShadow: "0 1px 3px rgba(0,0,0,.06)",
        }}
      >
        {html ? (
          <iframe
            title={t("معاينة الشهادة", "Certificate preview")}
            srcDoc={html}
            sandbox=""
            style={{
              width: page.width,
              height: page.height,
              border: 0,
              transform: `scale(${scale})`,
              transformOrigin: "top left",
              position: "absolute",
              left: 0,
              top: 0,
              opacity: loading ? 0.6 : 1,
              transition: "opacity .15s",
            }}
          />
        ) : null}
        {loading && !html ? (
          <div className="ma-studio-preview__state" role="status">
            {t("جارٍ تحميل المعاينة…", "Loading preview…")}
          </div>
        ) : null}
      </div>
      <ErrorAlert error={error} title={t("تعذّر عرض المعاينة", "Couldn't render the preview")} />
    </div>
  );
}
