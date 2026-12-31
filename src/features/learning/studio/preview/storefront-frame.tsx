import type { RefObject } from "react";

import { ApiError } from "@/lib/api/client";
import { useT } from "@/lib/i18n";

import { STOREFRONT_ORIGIN, type PreviewDevice } from "./use-preview-channel";

/** The framed storefront page (from `usePreviewChannel`) at desktop or phone width, with a loading / unreachable state. */
export function StorefrontViewport({
  frameRef,
  url,
  ready,
  blocked,
  device,
  title,
  onLoad,
  onRetry,
  tokenError,
}: {
  frameRef: RefObject<HTMLIFrameElement | null>;
  url: string;
  ready: boolean;
  blocked: boolean;
  device: PreviewDevice;
  title: string;
  /** The frame finished loading: ask it for a fresh handshake. */
  onLoad?: () => void;
  /** Shown with the unreachable state; remounts the frame. */
  onRetry?: () => void;
  /** The preview token request failed (SEC-15): say why instead of "unreachable". */
  tokenError?: unknown;
}) {
  const t = useT();
  const status = tokenError instanceof ApiError ? tokenError.status : null;
  const blockedText = !tokenError
    ? t(`تعذّر تحميل المعاينة من ${STOREFRONT_ORIGIN}`, `Couldn't load the preview from ${STOREFRONT_ORIGIN}`)
    : status === 403
      ? t("لا تملك صلاحية معاينة هذا العنصر.", "You don't have access to preview this item.")
      : status === 503
        ? t("المعاينة غير مهيّأة على الخادم (رمز المعاينة غير مضبوط).", "Previews are not configured on the server (no preview token secret).")
        : t("تعذّر إصدار رمز المعاينة.", "Couldn't issue a preview token.");
  return (
    <div className={`ma-studio-preview is-${device}`}>
      <div className="ma-studio-preview__viewport">
        <iframe
          ref={frameRef}
          src={url}
          title={title}
          className="ma-studio-preview__frame"
          // `allow-forms`: nested frames inherit these flags, and the labs sandbox host loads custom code
          // with a form post (mastery-front `workers/labs-sandbox`). Without it a custom widget never loads here.
          sandbox="allow-scripts allow-same-origin allow-forms"
          onLoad={onLoad}
        />
        {!ready ? (
          <div className="ma-studio-preview__state" role="status">
            {blocked ? (
              <div className="flex flex-col items-center gap-3">
                <span>{blockedText}</span>
                {onRetry ? (
                  <button type="button" className="ma-btn ma-btn--ghost ma-btn--sm" onClick={onRetry}>
                    {t("إعادة المحاولة", "Retry")}
                  </button>
                ) : null}
              </div>
            ) : (
              t("جارٍ تحميل المعاينة…", "Loading preview…")
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
