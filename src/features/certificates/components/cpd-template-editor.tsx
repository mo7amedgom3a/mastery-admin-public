import { useId, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  certificateKeys,
  certificateQueries,
  openPdfBlob,
  renderCpdPreviewPdf,
  saveCpdTemplate,
  type CpdPreviewInput,
  type CpdTemplate,
  type CpdTemplateInput,
} from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { toast } from "@/components/ui/toast";
import { Button, Card, ErrorAlert, Field, FormActions, Loading } from "@/components/ui/kit";
import { CpdPreviewFrame } from "@/features/certificates/components/certificate-preview-frame";
import { ToggleField } from "@/features/learning/product-form";

type SignatoryDraft = { name: string; lines: string; signature: string | null };
type Draft = Omit<CpdTemplateInput, "signatories" | "updated_at"> & { signatories: SignatoryDraft[] };
type TextKey = Exclude<
  { [K in keyof Draft]-?: NonNullable<Draft[K]> extends string ? K : never }[keyof Draft],
  "hero_image" | "provider_logo" | "accredited_badge" | undefined
>;

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

function toDraft(t: CpdTemplate): Draft {
  const { signatories, updated_at: _updatedAt, ...rest } = t;
  return {
    ...rest,
    result_label: rest.result_label ?? "",
    show_verification: rest.show_verification ?? true,
    hero_image: rest.hero_image ?? null,
    provider_logo: rest.provider_logo ?? null,
    accredited_badge: rest.accredited_badge ?? null,
    signatories: signatories.map((s) => ({ name: s.name, lines: (s.lines ?? []).join("\n"), signature: s.signature ?? null })),
  };
}

function toInput(d: Draft): CpdTemplateInput {
  return {
    ...d,
    signatories: d.signatories
      .filter((s) => s.name.trim())
      .map((s) => ({
        name: s.name.trim(),
        lines: s.lines
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)
          .slice(0, 3),
        signature: s.signature,
      })),
  };
}

/**
 * The official CPD certificate: the second page of every certificate whose customer bought the CPD add-on. Every
 * printed text is editable (defaults are the accredited sample), plus the accent colour and the images. The
 * recipient, the course title, the CPD hours and the date come from each certificate.
 */
export function CpdTemplateEditor() {
  const query = useQuery(certificateQueries.cpdTemplate());
  if (query.isLoading) return <Loading />;
  if (query.error || !query.data) return <ErrorAlert error={query.error} />;
  return <Editor key={query.data.updated_at ?? "default"} template={query.data} />;
}

function Editor({ template }: { template: CpdTemplate }) {
  const t = useT();
  const queryClient = useQueryClient();
  const canWrite = useCan("certificates.write");
  const [draft, setDraft] = useState<Draft>(() => toDraft(template));
  const [sampleName, setSampleName] = useState("");
  const [sampleTitle, setSampleTitle] = useState("");
  const [sampleHours, setSampleHours] = useState("50");
  const patch = (next: Partial<Draft>) => setDraft((prev) => ({ ...prev, ...next }));

  const input = useMemo(() => toInput(draft), [draft]);
  const previewInput: CpdPreviewInput = useMemo(
    () => ({
      template: input,
      sample_name: sampleName.trim() || null,
      title: sampleTitle.trim() || null,
      credit_hours: Number.isFinite(Number.parseInt(sampleHours, 10)) ? Number.parseInt(sampleHours, 10) : null,
    }),
    [input, sampleName, sampleTitle, sampleHours],
  );
  const dirty = JSON.stringify(input) !== JSON.stringify(toInput(toDraft(template)));
  const invalid = input.signatories.length === 0 || !/^#[0-9A-Fa-f]{6}$/.test(draft.accent_color);

  const save = useMutation({
    mutationFn: () => saveCpdTemplate(input),
    onSuccess: (saved) => {
      toast.success(t("تم حفظ قالب شهادة CPD", "CPD certificate template saved"));
      queryClient.setQueryData(certificateKeys.cpdTemplate(), saved);
    },
  });
  const samplePdf = useMutation({
    mutationFn: () => renderCpdPreviewPdf(previewInput),
    onSuccess: (blob) => openPdfBlob(blob, "cpd-certificate-sample.pdf"),
  });

  const text = (key: TextKey, label: string, max: number, extra: Record<string, unknown> = {}) => (
    <Field
      id={`cpd-${key}`}
      dir="ltr"
      label={label}
      value={(draft[key] as string | undefined) ?? ""}
      maxLength={max}
      disabled={!canWrite}
      onChange={(value) => patch({ [key]: value } as Partial<Draft>)}
      {...extra}
    />
  );
  const setSignatory = (index: number, next: Partial<SignatoryDraft>) =>
    patch({ signatories: draft.signatories.map((s, i) => (i === index ? { ...s, ...next } : s)) });

  return (
    <div
      className="ma-cert-editor"
      style={{ display: "grid", gap: 16, gridTemplateColumns: "minmax(0, 5fr) minmax(0, 6fr)", alignItems: "start" }}
    >
      <form
        className="ma-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!invalid && canWrite) save.mutate();
        }}
      >
        <p className="ma-help" style={{ margin: 0 }}>
          {t(
            "تُصدر هذه الشهادة صفحةً ثانية في ملف الشهادة لكل عميل اشترى إضافة CPD. الاسم وعنوان الدورة وساعات CPD والتاريخ تأتي من كل شهادة؛ وساعات CPD تُضبط من تبويب «الشهادة» في صفحة المنتج. التعديل يسري على الشهادات التي تُصدر أو يُعاد إصدارها بعد الحفظ.",
            "This certificate is the second page of the certificate PDF for every customer who bought the CPD add-on. The name, course title, CPD hours and date come from each certificate; CPD hours are set on the product's Certificate tab. Changes apply to certificates issued or reissued after saving.",
          )}
        </p>

        <Card title={t("الترويسة", "Header")}>
          <div className="ma-form">
            {text("heading_line1", t("السطر الأول", "First line"), 60)}
            {text("heading_line2", t("السطر الثاني", "Second line"), 60)}
            <ImageField
              label={t("صورة الترويسة", "Header artwork")}
              hint={t("PNG أو JPEG أو WebP بنسبة 538×318 تقريبًا.", "PNG, JPEG or WebP, about 538×318.")}
              value={draft.hero_image ?? null}
              disabled={!canWrite}
              onChange={(hero_image) => patch({ hero_image })}
            />
            <ImageField
              label={t("شعار المزوّد (أعلى اليسار)", "Provider logo (top left)")}
              value={draft.provider_logo ?? null}
              disabled={!canWrite}
              onChange={(provider_logo) => patch({ provider_logo })}
            />
            <ColourField value={draft.accent_color} disabled={!canWrite} onChange={(accent_color) => patch({ accent_color })} />
          </div>
        </Card>

        <Card title={t("نص الشهادة", "Certificate text")}>
          <div className="ma-form">
            {text("statement", t("العبارة قبل اسم الدورة", "Statement before the course"), 200)}
            {text("delivered_by_label", t("عنوان «قُدّمت من»", "“Delivered by” label"), 60)}
            {text("delivered_by", t("الجهة المقدّمة", "Delivered by"), 120)}
            {text("footer_text", t("نص الشريط السفلي", "Footer band text"), 400, { type: "textarea", rows: 3 })}
          </div>
        </Card>

        <Card title={t("الموقّعون", "Signatories")}>
          <div className="ma-form">
            {draft.signatories.map((sig, index) => (
              <div key={index} className="ma-form" style={{ gap: 8 }}>
                <Field
                  id={`cpd-sig-${index}`}
                  dir="ltr"
                  label={t(`الموقّع ${index + 1}`, `Signatory ${index + 1}`)}
                  value={sig.name}
                  maxLength={120}
                  disabled={!canWrite}
                  onChange={(name) => setSignatory(index, { name })}
                />
                <Field
                  id={`cpd-sig-lines-${index}`}
                  type="textarea"
                  rows={2}
                  dir="ltr"
                  label={t("المسمّى (سطر لكل مسمّى، حتى 3)", "Titles (one per line, up to 3)")}
                  value={sig.lines}
                  disabled={!canWrite}
                  onChange={(lines) => setSignatory(index, { lines })}
                />
                <ImageField
                  label={t("صورة التوقيع", "Signature image")}
                  hint={t("PNG بخلفية شفافة.", "A PNG with a transparent background.")}
                  value={sig.signature}
                  disabled={!canWrite}
                  onChange={(signature) => setSignatory(index, { signature })}
                />
                {draft.signatories.length > 1 && canWrite ? (
                  <Button
                    sm
                    kind="ghost"
                    icon="trash"
                    label={t("إزالة الموقّع", "Remove signatory")}
                    onClick={() => patch({ signatories: draft.signatories.filter((_, i) => i !== index) })}
                  />
                ) : null}
              </div>
            ))}
            {draft.signatories.length < 2 && canWrite ? (
              <Button
                sm
                kind="soft"
                icon="plus"
                label={t("إضافة موقّع", "Add signatory")}
                onClick={() => patch({ signatories: [...draft.signatories, { name: "", lines: "", signature: null }] })}
              />
            ) : null}
          </div>
        </Card>

        <Card title={t("الاعتماد والبيانات", "Accreditation and details")}>
          <div className="ma-form">
            {text("result_label", t("النتيجة (فوق الشعار)", "Result (above the badge)"), 40, {
              hint: t("اتركه فارغًا لإخفائه.", "Leave empty to hide it."),
            })}
            <ImageField
              label={t("شعار الاعتماد", "Accreditation badge")}
              value={draft.accredited_badge ?? null}
              disabled={!canWrite}
              onChange={(accredited_badge) => patch({ accredited_badge })}
            />
            {text("accreditor_name", t("جهة الاعتماد", "Accrediting body"), 120)}
            {text("provider_line", t("رقم المزوّد", "Provider number line"), 120)}
            {text("provider_years", t("سنوات الاعتماد", "Accreditation years"), 40)}
            {text("accreditor_url", t("موقع جهة الاعتماد", "Accrediting body website"), 120)}
            {text("credit_label", t("عنوان الساعات", "Credit label"), 40)}
            {text("credit_unit", t("وحدة الساعات", "Credit unit"), 40)}
            {text("date_label", t("عنوان التاريخ", "Date label"), 40)}
            <ToggleField
              id="cpd-show-verification"
              label={t("سطر التحقق (رقم الشهادة ورابط التحقق)", "Verification line (certificate number and link)")}
              checked={draft.show_verification ?? true}
              onChange={(show_verification) => patch({ show_verification })}
            />
          </div>
        </Card>

        <ErrorAlert error={save.error} title={t("تعذّر حفظ القالب", "Couldn't save the template")} />
        <FormActions>
          {dirty ? <Button kind="ghost" label={t("تراجع", "Discard")} onClick={() => setDraft(toDraft(template))} /> : null}
          <Button
            type="submit"
            kind="primary"
            icon="check"
            label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ قالب CPD", "Save CPD template")}
            disabled={!canWrite || save.isPending || invalid || !dirty}
          />
        </FormActions>
      </form>

      <div style={{ position: "sticky", top: 72 }}>
        <Card
          title={t("معاينة مباشرة", "Live preview")}
          actions={
            <Button
              sm
              kind="soft"
              icon="download"
              label={samplePdf.isPending ? t("جارٍ الإنشاء…", "Rendering…") : t("PDF تجريبي", "Sample PDF")}
              disabled={samplePdf.isPending || invalid}
              onClick={() => samplePdf.mutate()}
            />
          }
        >
          <div style={{ display: "grid", gap: 12, gridTemplateColumns: "2fr 2fr 1fr", marginBottom: 12 }}>
            <Field id="cpd-sample-name" dir="ltr" label={t("اسم تجريبي", "Sample name")} placeholder="Student Name" value={sampleName} onChange={setSampleName} />
            <Field id="cpd-sample-title" dir="ltr" label={t("دورة تجريبية", "Sample course")} placeholder="Course title" value={sampleTitle} onChange={setSampleTitle} />
            <Field id="cpd-sample-hours" type="number" min={0} dir="ltr" label={t("ساعات", "Hours")} value={sampleHours} onChange={setSampleHours} />
          </div>
          {invalid ? (
            <p className="ma-help">{t("أكمل الموقّعين واللون لعرض المعاينة.", "Complete the signatories and colour to preview.")}</p>
          ) : (
            <CpdPreviewFrame input={previewInput} />
          )}
          <ErrorAlert error={samplePdf.error} />
        </Card>
      </div>
    </div>
  );
}

function ColourField({ value, disabled, onChange }: { value: string; disabled: boolean; onChange: (value: string) => void }) {
  const t = useT();
  const id = useId();
  return (
    <div className="ma-field">
      <label className="ma-label" htmlFor={id}>
        {t("اللون الرئيسي (العنوان والاسم والشريط السفلي)", "Accent colour (name, course and footer band)")}
      </label>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <input
          type="color"
          aria-label={t("اختيار اللون", "Pick a colour")}
          value={/^#[0-9A-Fa-f]{6}$/.test(value) ? value : "#00B0F0"}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value.toUpperCase())}
          style={{ width: 44, height: 36, padding: 0, border: 0, background: "none" }}
        />
        <input
          id={id}
          className="ma-input"
          dir="ltr"
          value={value}
          maxLength={7}
          disabled={disabled}
          aria-invalid={/^#[0-9A-Fa-f]{6}$/.test(value) ? undefined : true}
          onChange={(event) => onChange(event.target.value.trim())}
          style={{ maxWidth: 120 }}
        />
      </div>
    </div>
  );
}

/** An image of the template: the bundled artwork until the admin uploads one (kept as a data URI). */
function ImageField({
  label,
  hint,
  value,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string | null;
  disabled: boolean;
  onChange: (value: string | null) => void;
}) {
  const t = useT();
  const id = useId();
  const [error, setError] = useState<string | null>(null);

  const pick = (file: File | undefined) => {
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) {
      setError(t("اختر صورة PNG أو JPEG أو WebP.", "Choose a PNG, JPEG or WebP image."));
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError(t("الحد الأقصى لحجم الصورة 2 ميغابايت.", "Images can be up to 2 MB."));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setError(null);
      onChange(typeof reader.result === "string" ? reader.result : null);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="ma-field">
      <label className="ma-label" htmlFor={id}>
        {label}
      </label>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        {value ? (
          <img
            src={value}
            alt=""
            style={{ height: 40, maxWidth: 120, objectFit: "contain", border: "1px solid var(--line, #e5e5ea)", borderRadius: 6, background: "#fff" }}
          />
        ) : (
          <span className="ma-help" style={{ margin: 0 }}>
            {t("الصورة الافتراضية", "Default image")}
          </span>
        )}
        <input
          id={id}
          type="file"
          accept={IMAGE_TYPES.join(",")}
          disabled={disabled}
          onChange={(event) => {
            pick(event.target.files?.[0]);
            event.target.value = "";
          }}
          style={{ fontSize: 13 }}
        />
        {value && !disabled ? (
          <Button sm kind="ghost" label={t("استعادة الافتراضية", "Use default")} onClick={() => onChange(null)} />
        ) : null}
      </div>
      {hint ? <span className="ma-help">{hint}</span> : null}
      {error ? (
        <span role="alert" className="ma-help ma-help--error">
          {error}
        </span>
      ) : null}
    </div>
  );
}
