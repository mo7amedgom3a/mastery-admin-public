import { useState, type ReactNode } from "react";
import { FileText, ImageIcon } from "lucide-react";

import { Button, Card, Field } from "@/components/ui/kit";
import { IntroVideoField } from "@/features/learning/components/intro-video-field";
import { InstructorsCard, ListEditor, useCatalogOptions } from "@/features/learning/product-form";
import { AssetPickerDialog } from "@/features/learning/studio/panels/asset-library";
import type { CohortVersion } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { videoFileUrl, youtubeId } from "@/lib/youtube";

type Marketing = Record<string, unknown>;
type Patch = (next: Partial<CohortVersion>) => void;

const text = (value: unknown): string => (typeof value === "string" ? value : typeof value === "number" ? String(value) : "");

/** A link field with a button that uploads, or picks, a file from the product's library. */
function FileField({
  id, label, hint, kind, productRef, value, onChange, preview,
}: {
  id: string;
  label: string;
  hint?: string;
  kind: "image" | "file";
  productRef: string;
  value: string;
  onChange: (url: string) => void;
  preview?: ReactNode;
}) {
  const t = useT();
  const [picking, setPicking] = useState(false);
  return (
    <div className="ma-stack" style={{ gap: 6 }}>
      <Field id={id} dir="ltr" label={label} hint={hint} value={value} onChange={onChange} />
      <span className="ma-cell-flex" style={{ gap: 6, flexWrap: "wrap" }}>
        <Button sm iconNode={kind === "image" ? <ImageIcon size={14} aria-hidden /> : <FileText size={14} aria-hidden />} label={t("رفع أو اختيار", "Upload or choose")} onClick={() => setPicking(true)} />
        {value ? <Button sm label={t("إزالة", "Remove")} onClick={() => onChange("")} /> : null}
        {value && kind === "file" ? <Button sm href={value} target="_blank" rel="noopener noreferrer" label={t("فتح", "Open")} /> : null}
      </span>
      {preview}
      {picking ? (
        <AssetPickerDialog
          productRef={productRef}
          kind={kind}
          onClose={(asset) => {
            setPicking(false);
            if (asset) onChange(asset.url);
          }}
        />
      ) : null}
    </div>
  );
}

/** The details of one cohort's page: everything but its README, dates and seats. */
export function CohortStudioForm({ productRef, version, onChange }: { productRef: string; version: CohortVersion; onChange: Patch }) {
  const t = useT();
  const options = useCatalogOptions();
  const marketing = (version.marketing ?? {}) as Marketing;
  const setMarketing = (next: Marketing) => onChange({ marketing: { ...marketing, ...next } });
  const trainer = (marketing.trainer ?? {}) as Marketing;

  // The riyal is pegged to the dollar, so the shown price follows the charged one; it can still be edited after.
  const setPrice = (value: string) =>
    onChange({
      price_usd: value,
      ...(Number(value) > 0 && marketing.price_sar != null ? { marketing: { ...marketing, price_sar: Math.round(Number(value) * 3.75) } } : {}),
    });

  const [videoText, setVideoText] = useState<string | null>(null);
  const video = videoText ?? (text(marketing.intro_video_url) || (marketing.intro_video_youtube_id ? `https://www.youtube.com/watch?v=${text(marketing.intro_video_youtube_id)}` : ""));
  const videoInvalid = video.trim() !== "" && !youtubeId(video) && !videoFileUrl(video);
  const cover = version.image_url ?? "";

  return (
    <>
      <Card title={t("البيانات والسعر", "Details & price")}>
        <div className="ma-form">
          <Field id="cs-title" required label={t("العنوان", "Title")} value={version.title} onChange={(value) => onChange({ title: value })} />
          <div className="ma-form-grid ma-form-grid--2">
            <Field id="cs-price" required type="number" min={0.01} step="0.01" dir="ltr" label={t("سعر المقعد (USD)", "Seat price (USD)")} hint={t("ما يدفعه من يحجز في هذه الدفعة.", "What a buyer of this cohort pays.")} value={String(version.price_usd ?? "")} onChange={setPrice} />
            <Field id="cs-sar" type="number" min={0} dir="ltr" label={t("السعر المعروض بالريال", "Price shown in SAR")} hint={t("للعرض فقط. يتغيّر مع السعر بالدولار ويمكن تعديله.", "Display only. It follows the USD price; you can change it.")} value={text(marketing.price_sar)} onChange={(value) => setMarketing({ price_sar: value === "" ? null : Number(value) })} />
            <Field id="cs-sessions" type="number" min={1} dir="ltr" label={t("عدد الأيام التدريبية", "Training days")} value={version.session_count ?? ""} onChange={(value) => onChange({ session_count: value === "" ? null : Number(value) })} />
            <Field id="cs-hours" type="number" min={0} step="0.5" dir="ltr" label={t("عدد الساعات", "Hours")} value={version.duration_hours == null ? "" : String(version.duration_hours)} onChange={(value) => onChange({ duration_hours: value === "" ? null : value })} />
          </div>
          <Field id="cs-subtitle" type="textarea" rows={2} label={t("العنوان الفرعي", "Subtitle")} value={text(marketing.subtitle)} onChange={(value) => setMarketing({ subtitle: value || null })} />
          <Field id="cs-summary" type="textarea" rows={3} label={t("الملخص", "Summary")} value={text(marketing.summary)} onChange={(value) => setMarketing({ summary: value || null })} />
          <Field id="cs-short" type="textarea" rows={2} label={t("وصف مختصر (البطاقات والبحث)", "Short description (cards and search)")} value={version.short_description ?? ""} onChange={(value) => onChange({ short_description: value || null })} />
          <Field id="cs-description" type="textarea" rows={4} label={t("الوصف", "Description")} value={version.description ?? ""} onChange={(value) => onChange({ description: value || null })} />
          <div className="ma-form-grid ma-form-grid--2">
            <Field id="cs-cert" label={t("الشهادة", "Certificate")} value={text(marketing.certificate)} onChange={(value) => setMarketing({ certificate: value || null })} />
            <Field id="cs-location" label={t("المكان", "Location")} value={text(marketing.location)} onChange={(value) => setMarketing({ location: value || null })} />
            <Field id="cs-whatsapp" dir="ltr" label={t("واتساب للاستفسار", "WhatsApp for questions")} value={text(marketing.whatsapp)} onChange={(value) => setMarketing({ whatsapp: value || null })} />
          </div>
        </div>
      </Card>

      <Card title={t("الغلاف والبروشور والفيديو", "Cover, brochure & video")}>
        <div className="ma-form">
          <FileField
            id="cs-cover" kind="image" productRef={productRef} label={t("صورة الغلاف", "Cover image")} value={cover}
            // The page can carry its own cover link, which would win over this one: keep both the same.
            onChange={(url) => onChange({ image_url: url || null, marketing: { ...marketing, cover_image: url || null } })}
            preview={cover ? <img src={cover} alt="" style={{ width: "100%", maxWidth: 320, borderRadius: "var(--radius-soft)", border: "1px solid var(--line)" }} /> : null}
          />
          <FileField
            id="cs-hero" kind="image" productRef={productRef} label={t("صورة أعلى الصفحة", "Top-of-page image")}
            hint={t("اختياري؛ بدونها تظهر صورة المدرب.", "Optional; without it the trainer's photo shows.")}
            value={text(marketing.hero_image)} onChange={(url) => setMarketing({ hero_image: url || null })}
          />
          <FileField
            id="cs-brochure" kind="file" productRef={productRef} label={t("البروشور", "Brochure")}
            value={version.brochure_url ?? ""} onChange={(url) => onChange({ brochure_url: url || null })}
          />
          <IntroVideoField
            id="cs-video" label={t("الفيديو التعريفي", "Intro video")} placeholder="https://www.youtube.com/watch?v=…"
            productRef={productRef} value={video}
            onChange={(value) => {
              setVideoText(value);
              setMarketing({ intro_video_youtube_id: youtubeId(value), intro_video_url: videoFileUrl(value) });
            }}
            error={videoInvalid ? t("أدخل رابط فيديو يوتيوب صحيحًا.", "Enter a valid YouTube video link.") : undefined}
          />
        </div>
      </Card>

      <Card title={t("المدرب كما يظهر في الصفحة", "Trainer as shown on the page")}>
        <div className="ma-form-grid ma-form-grid--2">
          <Field id="cs-trainer" label={t("الاسم", "Name")} hint={t("اتركه فارغًا لعرض المدربين المختارين أدناه.", "Leave empty to show the trainers picked below.")} value={text(trainer.name)} onChange={(value) => setMarketing({ trainer: value ? { ...trainer, name: value } : null })} />
          <Field id="cs-trainer-title" label={t("الصفة", "Title")} disabled={!trainer.name} value={text(trainer.title)} onChange={(value) => setMarketing({ trainer: { ...trainer, title: value || null } })} />
        </div>
      </Card>
      <InstructorsCard idPrefix="cs" options={options} required={false} instructorIds={version.instructor_ids ?? []} onChange={(ids) => onChange({ instructor_ids: ids })} />

      <Card title={t("النقاط البارزة ومخرجات التعلّم", "Highlights & outcomes")}>
        <div className="ma-form">
          <ListEditor label={t("النقاط البارزة", "Highlights")} items={(marketing.highlights as string[] | undefined) ?? []} onChange={(items) => setMarketing({ highlights: items })} />
          <ListEditor label={t("مخرجات التعلّم", "Learning outcomes")} items={version.learning_outcomes ?? []} onChange={(items) => onChange({ learning_outcomes: items })} />
        </div>
      </Card>
    </>
  );
}
