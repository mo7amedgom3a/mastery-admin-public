import { useEffect, useMemo } from "react";

import type { PreviewKind, StudioDocument } from "@/lib/api";
import type { PreviewTokenKind } from "@/lib/api/system/preview-tokens";
import { useT } from "@/lib/i18n";

import { StorefrontViewport } from "./storefront-frame";
import { usePreviewChannel, type PreviewDevice } from "./use-preview-channel";

/*
 * Live preview: the storefront's real product page (mastery-front `/preview/product`) in an iframe. The studio
 * posts the draft (and the product's storefront data) on every change.
 */

export type { PreviewDevice } from "./use-preview-channel";

/** The preview-token kind of a studio product type (SEC-15). */
export function previewTokenKind(kind: PreviewKind): PreviewTokenKind {
  if (kind === "package" || kind === "bundle" || kind === "consultation") return kind;
  return "product";
}

export function PreviewFrame({
  productRef,
  base,
  document,
  kind,
  device,
  focusBlockId,
  readme,
}: {
  /** The product's ref: the key the preview token is issued for. */
  productRef: string;
  base: unknown;
  document: StudioDocument;
  kind: PreviewKind;
  device: PreviewDevice;
  /** Scrolls the preview to this block (outline clicks). */
  focusBlockId?: { id: string; at: number } | null;
  /** The product README (markdown) being edited; the storefront renders it live in place of the about sections. */
  readme?: string | null;
}) {
  const t = useT();
  const message = useMemo(
    () => ({ type: "render", kind, base, document, readme: readme ?? null }),
    [kind, base, document, readme],
  );
  const target = useMemo(() => ({ kind: previewTokenKind(kind), key: productRef }), [kind, productRef]);
  const { frameRef, url, ready, blocked, post, reload, tokenError } = usePreviewChannel("/preview/product", message, target);

  useEffect(() => {
    if (!ready || !focusBlockId) return;
    post({ type: "scroll", blockId: focusBlockId.id });
  }, [ready, post, focusBlockId]);

  return (
    <StorefrontViewport frameRef={frameRef} url={url} ready={ready} blocked={blocked} device={device}
      tokenError={tokenError} onRetry={reload}
      title={t("معاينة صفحة الدورة", "Course page preview")} />
  );
}
