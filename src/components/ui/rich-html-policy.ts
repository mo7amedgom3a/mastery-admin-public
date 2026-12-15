import DOMPurify from "dompurify";

/**
 * Legacy rich text is stored upstream and reaches the admin through the API. Treat it as untrusted
 * at the rendering boundary: the legacy mirror can contain author HTML, migrated content can be
 * stale, and an XSS here runs with an admin session. Only presentational markup is allowed. Links
 * open in the same tab (no `target`) and active content (scripts, frames, forms, SVG) is removed.
 */
const ALLOWED_TAGS = [
  "a",
  "b",
  "strong",
  "i",
  "em",
  "u",
  "s",
  "br",
  "p",
  "div",
  "span",
  "ul",
  "ol",
  "li",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "blockquote",
  "pre",
  "code",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "hr",
  "img",
  "figure",
  "figcaption",
  "small",
  "sub",
  "sup",
];

const ALLOWED_ATTR = [
  "href",
  "title",
  "class",
  "style",
  "src",
  "alt",
  "width",
  "height",
  "dir",
  "lang",
  "colspan",
  "rowspan",
  "align",
  "valign",
  "border",
  "cellpadding",
  "cellspacing",
  "rel",
];

export function sanitizeRichHtml(html: string | null | undefined): string {
  if (!html) return "";
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: [
      "script",
      "iframe",
      "object",
      "embed",
      "form",
      "input",
      "button",
      "textarea",
      "select",
      "option",
      "base",
      "meta",
      "link",
      "style",
      "svg",
      "math",
      "template",
    ],
    FORBID_ATTR: ["srcdoc", "formaction", "xlink:href", "onerror"],
  });
}
