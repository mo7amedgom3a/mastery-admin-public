import { useRef, useState } from "react";

import type { CampaignMessage } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Card, Field } from "@/components/ui/kit";

type TextField = "subject" | "heading" | "body";

/** The message as a short form. Variables go in at the cursor of the field last used. */
export function CampaignMessageForm({
  message,
  onChange,
  placeholders,
  disabled = false,
  bare = false,
}: {
  message: CampaignMessage;
  onChange: (message: CampaignMessage) => void;
  placeholders: Record<string, string>;
  disabled?: boolean;
  /** Without the card, inside a dialog. */
  bare?: boolean;
}) {
  const t = useT();
  const [body, setBody] = useState(message.paragraphs.join("\n\n"));
  const target = useRef<{ field: TextField; at: number }>({ field: "body", at: body.length });
  const set = (patch: Partial<CampaignMessage>) => onChange({ ...message, ...patch });
  const changeBody = (value: string) => {
    setBody(value);
    set({ paragraphs: value.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean) });
  };
  const track = (field: TextField) => ({
    onSelect: (event: { currentTarget: HTMLInputElement | HTMLTextAreaElement }) => {
      target.current = { field, at: event.currentTarget.selectionStart ?? event.currentTarget.value.length };
    },
  });
  const insert = (name: string) => {
    const { field, at } = target.current;
    const code = `{{ ${name} }}`;
    const current = field === "body" ? body : message[field];
    const next = current.slice(0, at) + code + current.slice(at);
    target.current = { field, at: at + code.length };
    if (field === "body") changeBody(next);
    else set({ [field]: next });
  };

  const form = (
      <fieldset className="ma-em-stack ma-em-plain" disabled={disabled}>
        <Field id="msg-subject" label={t("عنوان الرسالة", "Subject")} value={message.subject} onChange={(subject) => set({ subject })} maxLength={200} required {...track("subject")} />
        <Field id="msg-heading" label={t("العنوان داخل الرسالة", "Heading inside the e-mail")} value={message.heading} onChange={(heading) => set({ heading })} maxLength={200} {...track("heading")} />
        <Field
          id="msg-body"
          type="textarea"
          rows={9}
          label={t("النص", "Text")}
          hint={t("اترك سطرًا فارغًا بين الفقرات.", "Leave an empty line between paragraphs.")}
          value={body}
          onChange={changeBody}
          required
          {...track("body")}
        />
        <div className="ma-field">
          <span className="ma-label">{t("أضف من بيانات العميل", "Insert the customer's details")}</span>
          <div className="ma-em-chips">
            {Object.entries(placeholders).map(([name, label]) => (
              <button key={name} type="button" className="ma-chip" title={`{{ ${name} }}`} onClick={() => insert(name)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="ma-em-filters ma-em-filters--flush">
          <Field id="msg-button" label={t("نص الزر", "Button text")} hint={t("فارغ = بلا زر.", "Empty = no button.")} value={message.button_label} onChange={(button_label) => set({ button_label })} maxLength={60} />
          <Field
            id="msg-url"
            label={t("رابط الزر", "Button link")}
            hint={t("فارغ = صفحة المنتج الذي طلبه العميل، أو سلته أو مفضلته.", "Empty = the page of the product they ordered, or their cart or wishlist.")}
            value={message.button_url}
            onChange={(button_url) => set({ button_url: button_url.trim() })}
            placeholder="https://"
            dir="ltr"
            maxLength={600}
          />
        </div>
        <label className="ma-check">
          <input type="checkbox" checked={message.support_button} onChange={(event) => set({ support_button: event.target.checked })} />
          <span>{t("أضف زر «تواصل مع خدمة العملاء» (يفتح تذكرة عن الطلب)", "Add a “Contact support” button (opens a ticket about the order)")}</span>
        </label>
        <label className="ma-check">
          <input type="checkbox" checked={message.whatsapp_button ?? false} onChange={(event) => set({ whatsapp_button: event.target.checked })} />
          <span>{t("أضف زر واتساب الأخضر (يفتح محادثة مع فريق المبيعات)", "Add the green WhatsApp button (opens a chat with the sales team)")}</span>
        </label>
        <Field id="msg-pre" label={t("السطر الذي يظهر بعد العنوان في البريد (اختياري)", "Line shown after the subject in the inbox (optional)")} value={message.preheader} onChange={(preheader) => set({ preheader })} maxLength={200} />
        <p className="ma-em-stat">{t("رابط إيقاف الرسائل يُضاف تلقائيًا.", "The unsubscribe link is added for you.")}</p>
      </fieldset>
  );
  return bare ? form : <Card title={t("2. الرسالة", "2. The message")}>{form}</Card>;
}
