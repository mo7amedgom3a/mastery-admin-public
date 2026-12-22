import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Monitor, Smartphone } from "lucide-react";

import type { BlogDocument } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { PREVIEW_TOKEN_REFRESH_MS, previewTokenQueries } from "@/lib/api/system/preview-tokens";
import {
  storefrontPreviewUrl,
  usePreviewChannel,
  type PreviewDevice,
} from "@/features/learning/studio/preview/use-preview-channel";
import { StorefrontViewport } from "@/features/learning/studio/preview/storefront-frame";

/**
 * Live preview: the storefront's blog post page (`mastery-front /preview/blog`) in an iframe. The studio posts the
 * draft document (and the post's preview base) on every change. The "open in a new tab" link loads the saved draft
 * by slug, so the editor's unsaved changes are not in it. Both carry a 30-minute preview token for the post's slug
 * (SEC-15), refreshed before it expires.
 */
export function BlogPreviewFrame({
  slug,
  base,
  document,
}: {
  slug: string;
  base: unknown;
  document: BlogDocument;
}) {
  const t = useT();
  const [device, setDevice] = useState<PreviewDevice>("desktop");
  const message = useMemo(
    () => ({ type: "render", kind: "blog-post", base, document }),
    [base, document],
  );
  const target = useMemo(() => ({ kind: "blog" as const, key: slug }), [slug]);
  const { frameRef, url, ready, blocked, reload, notifyLoaded, tokenError } = usePreviewChannel("/preview/blog", message, target);
  const openToken = useQuery({
    ...previewTokenQueries.token(target),
    enabled: Boolean(slug),
    refetchInterval: PREVIEW_TOKEN_REFRESH_MS,
  });
  const openUrl = openToken.data
    ? `${storefrontPreviewUrl("/preview/blog", openToken.data.token)}&slug=${encodeURIComponent(slug)}`
    : null;

  return (
    <div className="ma-blog-preview">
      <div className="ma-blog-preview__bar">
        <div className="ma-seg" role="group" aria-label={t("جهاز المعاينة", "Preview device")}>
          <button type="button" aria-pressed={device === "desktop"} onClick={() => setDevice("desktop")} title={t("سطح المكتب", "Desktop")}>
            <Monitor size={16} aria-hidden />
          </button>
          <button type="button" aria-pressed={device === "mobile"} onClick={() => setDevice("mobile")} title={t("الجوال", "Mobile")}>
            <Smartphone size={16} aria-hidden />
          </button>
        </div>
        {openUrl ? (
          <a className="ma-sblock__btn" href={openUrl} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={14} aria-hidden />
            {t("فتح في تبويب جديد", "Open in a new tab")}
          </a>
        ) : (
          <span className="ma-sblock__btn" aria-disabled="true" title={openToken.isError ? t("تعذّر إصدار رمز المعاينة", "Couldn't issue a preview token") : undefined}>
            <ExternalLink size={14} aria-hidden />
            {t("فتح في تبويب جديد", "Open in a new tab")}
          </span>
        )}
      </div>
      <StorefrontViewport
        frameRef={frameRef}
        url={url}
        ready={ready}
        blocked={blocked}
        device={device}
        title={t("معاينة مقال المدونة", "Blog post preview")}
        onLoad={notifyLoaded}
        onRetry={reload}
        tokenError={tokenError}
      />
    </div>
  );
}
