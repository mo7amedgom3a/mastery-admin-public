import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail, MessageCircle, Phone } from "lucide-react";

import { subscriptionKeys, subscriptionQueries, updateOnboardingContact, type OnboardingContact } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { toast } from "@/components/ui/toast";
import { Alert, Avatar, Button, Card, ErrorAlert, Field, FormActions, Loading, PageHead } from "@/components/ui/kit";
import { PageState } from "@/components/ui/primitives";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[\d\s()-]{7,20}$/;
// The storefront's own message when none is set here.
const DEFAULT_MESSAGE = "سيتواصل معك فريق Mastery B2B لبدء التهيئة وإعداد برامج فريقك. لا تحتاج إلى اختيار الدورات بنفسك.";

type Draft = {
  first_name: string;
  last_name: string;
  email: string;
  position: string;
  phone: string;
  whatsapp: string;
  message_ar: string;
};

function draftOf(contact: OnboardingContact): Draft {
  return {
    first_name: contact.first_name,
    last_name: contact.last_name,
    email: contact.email,
    position: contact.position ?? "",
    phone: contact.phone ?? "",
    whatsapp: contact.whatsapp ?? "",
    message_ar: contact.message_ar ?? "",
  };
}

/** What a company subscriber sees on the success page and on "اشتراكي" (Arabic, like the storefront). */
function StorefrontPreview({ draft }: { draft: Draft }) {
  const name = `${draft.first_name} ${draft.last_name}`.trim() || "—";
  return (
    <div dir="rtl" style={{ display: "grid", gap: "var(--space-3)" }}>
      <strong style={{ fontSize: "1.1rem" }}>سيتواصل معك فريق Mastery B2B</strong>
      <p style={{ margin: 0, color: "var(--fg-muted)", lineHeight: 1.8 }}>{draft.message_ar.trim() || DEFAULT_MESSAGE}</p>
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", border: "1px solid var(--line)", borderRadius: 12, padding: "var(--space-3)" }}>
        <Avatar initials={Array.from(name)[0] ?? "؟"} lg />
        <div style={{ display: "grid" }}>
          <span style={{ fontSize: ".8rem", color: "var(--fg-muted)" }}>مسؤول التهيئة</span>
          <strong>{name}</strong>
          {draft.position.trim() ? <span style={{ fontSize: ".85rem", color: "var(--fg-muted)" }}>{draft.position}</span> : null}
        </div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)" }}>
        <span className="ma-btn ma-btn--soft ma-btn--sm">
          <Mail aria-hidden="true" className="size-4 fill-none" />
          <bdi dir="ltr">{draft.email || "—"}</bdi>
        </span>
        {draft.whatsapp.trim() ? (
          <span className="ma-btn ma-btn--ghost ma-btn--sm">
            <MessageCircle aria-hidden="true" className="size-4 fill-none" />
            واتساب
          </span>
        ) : null}
        {draft.phone.trim() ? (
          <span className="ma-btn ma-btn--ghost ma-btn--sm">
            <Phone aria-hidden="true" className="size-4 fill-none" />
            <bdi dir="ltr">{draft.phone}</bdi>
          </span>
        ) : null}
      </div>
    </div>
  );
}

function ContactForm({ contact }: { contact: OnboardingContact }) {
  const t = useT();
  const queryClient = useQueryClient();
  const writable = can("subscriptionsWrite.write");
  const [draft, setDraft] = useState<Draft>(() => draftOf(contact));
  const set = (key: keyof Draft) => (value: string) => setDraft((prev) => ({ ...prev, [key]: value }));

  const emailBad = !EMAIL_RE.test(draft.email.trim());
  const phoneBad = draft.phone.trim() !== "" && !PHONE_RE.test(draft.phone.trim());
  const whatsappBad = draft.whatsapp.trim() !== "" && !PHONE_RE.test(draft.whatsapp.trim());
  const invalid = !draft.first_name.trim() || !draft.last_name.trim() || emailBad || phoneBad || whatsappBad;

  const save = useMutation({
    mutationFn: () =>
      updateOnboardingContact({
        first_name: draft.first_name.trim(),
        last_name: draft.last_name.trim(),
        email: draft.email.trim(),
        position: draft.position.trim() || null,
        phone: draft.phone.trim() || null,
        whatsapp: draft.whatsapp.trim() || null,
        message_ar: draft.message_ar.trim() || null,
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(subscriptionKeys.onboardingContact(), saved);
      toast.success(t("تم الحفظ — يظهر للشركات فوراً", "Saved — companies see it right away"));
    },
  });

  return (
    <form
      className="ma-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!invalid) save.mutate();
      }}
    >
      <div className="ma-cols ma-cols--2">
        <fieldset disabled={!writable} style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: "var(--space-4)" }}>
          <Card title={t("مسؤول التهيئة", "Onboarding contact")}>
            <div className="ma-form">
              <div className="ma-form-grid">
                <Field id="oc-first" label={t("الاسم الأول", "First name")} required value={draft.first_name} onChange={set("first_name")} />
                <Field id="oc-last" label={t("اسم العائلة", "Last name")} required value={draft.last_name} onChange={set("last_name")} />
              </div>
              <Field id="oc-email" type="email" label={t("البريد الإلكتروني", "Email")} required value={draft.email} onChange={set("email")} dir="ltr"
                hint={emailBad ? t("أدخل بريداً صحيحاً.", "Enter a valid email.") : t("يصله أيضاً إشعار عند اشتراك كل شركة.", "Also emailed whenever a company subscribes.")} />
              <Field id="oc-position" label={t("المسمى الوظيفي", "Position")} value={draft.position} onChange={set("position")} />
              <div className="ma-form-grid">
                <Field id="oc-phone" type="tel" label={t("الهاتف", "Phone")} value={draft.phone} onChange={set("phone")} dir="ltr"
                  hint={phoneBad ? t("رقم غير صحيح.", "Not a valid number.") : t("اختياري", "Optional")} />
                <Field id="oc-whatsapp" type="tel" label={t("واتساب", "WhatsApp")} value={draft.whatsapp} onChange={set("whatsapp")} dir="ltr"
                  hint={whatsappBad ? t("رقم غير صحيح.", "Not a valid number.") : t("مع رمز الدولة، مثل +20…", "With country code, e.g. +20…")} />
              </div>
              <Field id="oc-message" type="textarea" rows={3} label={t("رسالة للشركات (عربي)", "Message to companies (Arabic)")} value={draft.message_ar}
                onChange={set("message_ar")} dir="rtl" hint={t("فارغ = الرسالة الافتراضية", "Empty = the default message")} />
            </div>
          </Card>
        </fieldset>
        <Card title={t("كما تراه الشركة", "What companies see")}>
          <StorefrontPreview draft={draft} />
        </Card>
      </div>

      {contact.updated_at ? (
        <p className="ma-help">
          {t("آخر تعديل", "Last changed")} {formatDateTime(contact.updated_at)}
          {contact.updated_by ? ` · ${contact.updated_by}` : ""}
        </p>
      ) : null}
      <ErrorAlert error={save.error} title={t("تعذّر الحفظ", "Couldn't save")} />
      {writable ? (
        <FormActions>
          <Button kind="primary" type="submit" disabled={invalid || save.isPending}
            label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ", "Save")} />
        </FormActions>
      ) : null}
    </form>
  );
}

/**
 * Company subscriptions are onboarded by the Mastery B2B team instead of learners picking courses.
 * This is the person companies are told to expect after paying (`/admin/subscriptions/onboarding-contact`).
 */
export default function OnboardingContactPage() {
  const t = useT();
  const contact = useQuery(subscriptionQueries.onboardingContact());
  return (
    <>
      <PageHead
        title={t("مسؤول تهيئة الشركات", "Company onboarding contact")}
        sub={t(
          "بعد دفع اشتراك الشركة، تُبلَّغ الشركة بأن فريق Mastery B2B سيتواصل معها، وتظهر لها بيانات هذا الشخص بدلاً من اختيار الدورات.",
          "After a company pays, it is told the Mastery B2B team will contact it and sees this person instead of a course picker.",
        )}
      />
      <PageState error={contact.error}>
        {contact.isLoading ? <Loading /> : null}
        {contact.data ? (
          <>
            {!contact.data.updated_at ? (
              <Alert kind="info" title={t("القيمة الافتراضية", "Default contact")}>
                {t("لم يُحفظ مسؤول بعد؛ هذه البيانات الافتراضية.", "No contact saved yet; these are the defaults.")}
              </Alert>
            ) : null}
            <ContactForm key={contact.data.updated_at ?? "default"} contact={contact.data} />
          </>
        ) : null}
      </PageState>
    </>
  );
}
