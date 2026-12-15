import { useMemo } from "react";

import { sanitizeRichHtml } from "./rich-html-policy";

/**
 * Renders legacy rich-text (HTML) bodies from the mirror — consultation info sections, course
 * descriptions, etc. The upstream mirror is not a browser trust boundary, so the markup is
 * sanitized at render time; `.ma-rich` normalizes the allowed inline styles, spacing and RTL
 * direction so it reads like the rest of the panel.
 */
export function RichHtml({ html, className }: { html: string | null | undefined; className?: string }) {
  const safeHtml = useMemo(() => sanitizeRichHtml(html), [html]);
  if (!safeHtml) return null;
  return (
    <div
      className={className ? `ma-rich ${className}` : "ma-rich"}
      dangerouslySetInnerHTML={{ __html: safeHtml }}
    />
  );
}
