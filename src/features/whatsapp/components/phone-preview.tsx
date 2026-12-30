import type { ReactNode } from "react";

import type { WaButton } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Icon } from "@/components/ui/icon";
import { fillBody } from "@/features/whatsapp/lib";

const MARKS: [RegExp, (text: string, key: string) => ReactNode][] = [
  [/\*([^*\n]+)\*/, (text, key) => <strong key={key}>{text}</strong>],
  [/_([^_\n]+)_/, (text, key) => <em key={key}>{text}</em>],
  [/~([^~\n]+)~/, (text, key) => <s key={key}>{text}</s>],
];

/** WhatsApp's own formatting: *bold*, _italic_, ~struck~. Everything else stays text. */
function formatted(text: string, key = "0"): ReactNode[] {
  for (const [pattern, wrap] of MARKS) {
    const found = pattern.exec(text);
    if (found) {
      return [
        ...formatted(text.slice(0, found.index), `${key}a`),
        wrap(found[1], `${key}m`),
        ...formatted(text.slice(found.index + found[0].length), `${key}b`),
      ];
    }
  }
  return text ? [text] : [];
}

/** The message as the customer's phone shows it. */
export function PhonePreview({
  header,
  body,
  footer,
  buttons,
  values = {},
}: {
  header?: { kind?: string; format?: string; text: string } | null;
  body: string;
  footer?: string;
  buttons?: WaButton[];
  values?: Record<string, string>;
}) {
  const t = useT();
  const kind = header?.kind ?? header?.format ?? "none";
  return (
    <div className="ma-wa-phone" role="img" aria-label={t("شكل الرسالة في واتساب", "How the message looks in WhatsApp")}>
      <div className="ma-wa-phone__bar">{t("ماستري أكاديمي", "Mastery Academy")}</div>
      <div className="ma-wa-phone__chat">
        <div className="ma-wa-bubble" dir="auto">
          {kind !== "none" && kind !== "text" ? (
            <div className="ma-wa-media"><Icon name="image" /> {kind === "video" ? t("فيديو", "Video") : kind === "document" ? t("ملف", "Document") : t("صورة", "Image")}</div>
          ) : null}
          {kind === "text" && header?.text ? <p className="ma-wa-head">{header.text}</p> : null}
          <p className="ma-wa-body">{body ? formatted(fillBody(body, values)) : t("نص الرسالة", "Message text")}</p>
          {footer ? <p className="ma-wa-foot">{footer}</p> : null}
        </div>
        {buttons?.length ? (
          <div className="ma-wa-buttons">
            {buttons.map((button, index) => <span key={index}>{button.text || t("نص الزر", "Button text")}</span>)}
          </div>
        ) : null}
      </div>
    </div>
  );
}
