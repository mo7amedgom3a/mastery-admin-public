import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiDate } from "@/lib/dates";
import {
  certificateKeys,
  certificateQueries,
  openPdfBlob,
  type ProductQuiz,
  renderCertificatePreviewPdf,
  saveCertificateSettings,
  type CertificatePreviewInput,
  type CertificateSettings,
  type CertificateSettingsInput,
  type CertificateSignatory,
} from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { toast } from "@/components/ui/toast";
import { AppLink } from "@/components/ui/app-link";
import { Checkbox } from "@/components/ui/checkbox";
import { Button, Card, ErrorAlert, Field, FormActions, Loading } from "@/components/ui/kit";
import { CertificatePreviewFrame } from "@/features/certificates/components/certificate-preview-frame";
import { CertificateRecipients } from "@/features/certificates/components/certificate-recipients";
import { useCertificateIssuer } from "@/features/certificates/hooks/use-certificate-issuer";
import { ToggleField } from "@/features/learning/product-form";

type Draft = {
  enabled: boolean;
  titleOverride: string;
  trainingHours: string;
  signatories: { name: string; lines: string }[];
  autoIssue: boolean;
  threshold: string;
  requireAllQuizzes: boolean;
  requiredQuizIds: number[];
  minQuizScore: string;
  requireActiveAccess: boolean;
  cpdEnabled: boolean;
  cpdHours: string;
  cpdRef: string;
  physicalEnabled: boolean;
  cpdPrice: string;
  physicalPrice: string;
};


/** A CPD price of exactly 0 means the certificate comes free with the product. */
const cpdFree = (price: string) => price.trim() !== "" && Number(price) === 0;
function toDraft(s: CertificateSettings): Draft {
  return {
    enabled: s.enabled ?? true,
    titleOverride: s.title_override ?? "",
    trainingHours: s.training_hours != null ? String(s.training_hours) : "",
    signatories: s.signatories.map((sig) => ({ name: sig.name, lines: (sig.lines ?? []).join("\n") })),
    autoIssue: s.auto_issue ?? false,
    threshold: String(s.completion_threshold_pct ?? 100),
    requireAllQuizzes: s.require_all_quizzes ?? false,
    requiredQuizIds: [...(s.required_quiz_ids ?? [])].sort((a, b) => a - b),
    minQuizScore: s.min_quiz_score_pct != null ? String(s.min_quiz_score_pct) : "",
    requireActiveAccess: s.require_active_access ?? true,
    cpdEnabled: s.cpd_enabled ?? false,
    cpdHours: s.cpd_hours != null ? String(s.cpd_hours) : "",
    cpdRef: s.cpd_provider_ref ?? "",
    physicalEnabled: s.physical_enabled ?? false,
    cpdPrice: s.cpd_price_minor != null ? String(s.cpd_price_minor / 100) : "",
    physicalPrice: s.physical_price_minor != null ? String(s.physical_price_minor / 100) : "",
  };
}

const intOrNull = (value: string): number | null => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
};

const minorOrNull = (value: string): number | null => {
  const parsed = Number(value.trim());
  return value.trim() !== "" && Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) : null;
};

const clampPctOrNull = (value: string): number | null => {
  const parsed = intOrNull(value);
  return parsed == null || parsed === 0 ? null : Math.min(100, parsed);
};

function toInput(d: Draft, currency: string | null | undefined): CertificateSettingsInput {
  const signatories: CertificateSignatory[] = d.signatories
    .filter((s) => s.name.trim())
    .map((s) => ({
      name: s.name.trim(),
      lines: s.lines
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 4),
    }));
  return {
    enabled: d.enabled,
    title_override: d.titleOverride.trim() || null,
    training_hours: intOrNull(d.trainingHours),
    signatories,
    auto_issue: d.autoIssue,
    completion_threshold_pct: Math.min(100, Math.max(0, intOrNull(d.threshold) ?? 100)),
    require_all_quizzes: d.requireAllQuizzes,
    required_quiz_ids: d.requiredQuizIds,
    min_quiz_score_pct: d.requiredQuizIds.length ? clampPctOrNull(d.minQuizScore) : null,
    require_active_access: d.requireActiveAccess,
    cpd_enabled: d.cpdEnabled,
    cpd_hours: intOrNull(d.cpdHours),
    cpd_provider_ref: d.cpdRef.trim() || null,
    physical_enabled: d.physicalEnabled,
    cpd_price_minor: minorOrNull(d.cpdPrice),
    physical_price_minor: minorOrNull(d.physicalPrice),
    currency: currency ?? null,
  };
}

/**
 * Certificate section of a course, diploma or live diploma: how the certificate looks (live preview of the
 * real template), when it is issued, the paid CPD / printed-copy add-ons, and who has received one.
 *
 * While the backend reports issuer `lms` (the default) the LMS issues the certificate in its own design, so the
 * design parts (printed title, signatories, live preview, CPD template link, auto-issue) are hidden, not removed;
 * the enabled switch, requirement rules, training hours and a read-only recipients list stay.
 */
export function CertificateTab({
  productRef,
  productId,
  productType,
}: {
  productRef: string;
  productId: string;
  productType: string;
}) {
  const t = useT();
  const settings = useQuery(certificateQueries.settings(productRef));
  const lmsMode = useCertificateIssuer() === "lms";

  if (settings.isLoading) return <Loading />;
  if (settings.error || !settings.data) return <ErrorAlert error={settings.error} />;

  return (
    <>
      <CertificateSettingsEditor
        key={settings.data.updated_at ?? "new"}
        productRef={productRef}
        settings={settings.data}
        lmsMode={lmsMode}
      />
      <CertificateRecipients productRef={productRef} productId={productId} isLiveDiploma={productType === "live_diploma"} />
      {!settings.data.configured ? (
        <p className="ma-help" style={{ marginTop: 8 }}>
          {t(
            "الإعدادات المعروضة افتراضية من بيانات المنتج؛ احفظها لتفعيل الشهادة بهذه القيم.",
            "These are defaults from the product; save them to use these values.",
          )}
        </p>
      ) : null}
    </>
  );
}

function CertificateSettingsEditor({
  productRef,
  settings,
  lmsMode,
}: {
  productRef: string;
  settings: CertificateSettings;
  lmsMode: boolean;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const canWrite = useCan("certificates.write");
  const [draft, setDraft] = useState<Draft>(() => toDraft(settings));
  const [sampleName, setSampleName] = useState("");
  const [showCpd, setShowCpd] = useState(true);
  const [showQr, setShowQr] = useState(true);
  const patch = (next: Partial<Draft>) => setDraft((prev) => ({ ...prev, ...next }));

  const input = useMemo(() => toInput(draft, settings.currency), [draft, settings.currency]);
  const previewInput: CertificatePreviewInput = useMemo(
    () => ({ settings: input, sample_name: sampleName.trim() || null, show_cpd: showCpd, show_qr: showQr }),
    [input, sampleName, showCpd, showQr],
  );
  const dirty = JSON.stringify(input) !== JSON.stringify(toInput(toDraft(settings), settings.currency));
  // Signatories are part of the B2C design; while the LMS issues certificates they are hidden and not required.
  const invalid = !lmsMode && input.signatories.length === 0;

  const save = useMutation({
    mutationFn: () => saveCertificateSettings(productRef, input),
    onSuccess: (saved) => {
      toast.success(t("تم حفظ إعدادات الشهادة", "Certificate settings saved"));
      queryClient.setQueryData(certificateKeys.settings(productRef), saved);
    },
  });
  const samplePdf = useMutation({
    mutationFn: () => renderCertificatePreviewPdf(productRef, previewInput),
    onSuccess: (blob) => openPdfBlob(blob, "certificate-sample.pdf"),
  });

  const setSignatory = (index: number, next: Partial<Draft["signatories"][number]>) =>
    patch({ signatories: draft.signatories.map((s, i) => (i === index ? { ...s, ...next } : s)) });

  return (
    <div
      className="ma-cert-editor"
      style={{
        display: "grid",
        gap: 16,
        gridTemplateColumns: lmsMode ? "minmax(0, 1fr)" : "minmax(0, 5fr) minmax(0, 7fr)",
        alignItems: "start",
        maxWidth: lmsMode ? 760 : undefined,
      }}
    >
      <form
        className="ma-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!invalid && canWrite) save.mutate();
        }}
      >
        <Card title={lmsMode ? t("الشهادة", "Certificate") : t("محتوى الشهادة", "Certificate content")}>
          <div className="ma-form">
            {lmsMode ? (
              <p className="ma-help" style={{ margin: 0 }}>
                {t(
                  "تُصدر منصة LMS الشهادة بتصميمها. عندما يُنهي المتعلم الدورة (تقدّم 100% في دورة LMS مع الشروط هنا) تصله رسالة بالبريد ليؤكد اسمه بالإنجليزية، ثم تُضاف الشهادة في LMS وتظهر في لوحته.",
                  "The LMS issues the certificate in its design. When the learner finishes (LMS course at 100% plus the rules here) they get an email, confirm their English name, and the certificate is added to the LMS and appears in their dashboard.",
                )}
              </p>
            ) : null}
            <ToggleField
              id="cert-enabled"
              label={t("إصدار شهادة لهذا المنتج", "Issue a certificate for this product")}
              checked={draft.enabled}
              onChange={(enabled) => patch({ enabled })}
            />
            {!lmsMode ? (
              <Field
                id="cert-title"
                dir="ltr"
                label={t("العنوان المطبوع (بالإنجليزية)", "Printed title (English)")}
                hint={t("اتركه فارغًا لاستخدام عنوان المنتج.", "Leave empty to use the product title.")}
                value={draft.titleOverride}
                maxLength={300}
                onChange={(titleOverride) => patch({ titleOverride })}
              />
            ) : null}
            <Field
              id="cert-hours"
              type="number"
              min={0}
              dir="ltr"
              label={t("ساعات التدريب", "Training hours")}
              value={draft.trainingHours}
              onChange={(trainingHours) => patch({ trainingHours })}
            />
            {!lmsMode ? (
              <>
                {draft.signatories.map((sig, index) => (
                  <div key={index} className="ma-form" style={{ gap: 8 }}>
                    <Field
                      id={`cert-sig-${index}`}
                      dir="ltr"
                      label={t(`الموقّع ${index + 1}`, `Signatory ${index + 1}`)}
                      value={sig.name}
                      maxLength={120}
                      onChange={(name) => setSignatory(index, { name })}
                    />
                    <Field
                      id={`cert-sig-lines-${index}`}
                      type="textarea"
                      rows={2}
                      dir="ltr"
                      label={t("المسمّى (سطر لكل مسمّى)", "Titles (one per line)")}
                      value={sig.lines}
                      onChange={(lines) => setSignatory(index, { lines })}
                    />
                    {draft.signatories.length > 1 ? (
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
                {draft.signatories.length < 2 ? (
                  <Button
                    sm
                    kind="soft"
                    icon="plus"
                    label={t("إضافة موقّع", "Add signatory")}
                    onClick={() => patch({ signatories: [...draft.signatories, { name: "", lines: "" }] })}
                  />
                ) : null}
              </>
            ) : null}
          </div>
        </Card>

        <CertificateRequirementsCard
          productRef={productRef}
          draft={draft}
          patch={patch}
          autoIssueSince={settings.auto_issue_since ?? null}
          lmsMode={lmsMode}
        />

        <Card title={t("الإضافات المدفوعة عند الشراء", "Paid add-ons at checkout")}>
          <div className="ma-form">
            <ToggleField
              id="cert-cpd"
              label={t("شهادة CPD رقمية معتمدة", "Digital CPD-accredited certificate")}
              checked={draft.cpdEnabled}
              onChange={(cpdEnabled) => patch({ cpdEnabled })}
            />
            {draft.cpdEnabled ? (
              <>
                {!lmsMode ? (
                  <p className="ma-help" style={{ margin: 0 }}>
                    {t(
                      "من يشتري الإضافة يحصل على شهادة CPD الرسمية صفحةً ثانية في ملف شهادته. ",
                      "Buyers get the official CPD certificate as the second page of their certificate PDF. ",
                    )}
                    <AppLink to="/learning/certificates?tab=cpd">{t("تعديل قالب شهادة CPD", "Edit the CPD certificate template")}</AppLink>
                  </p>
                ) : null}
                <Field
                  id="cert-cpd-hours"
                  type="number"
                  min={0}
                  dir="ltr"
                  label={t("ساعات CPD", "CPD hours")}
                  value={draft.cpdHours}
                  onChange={(cpdHours) => patch({ cpdHours })}
                />
                <Field
                  id="cert-cpd-ref"
                  dir="ltr"
                  label={t("رقم اعتماد CPD", "CPD reference")}
                  value={draft.cpdRef}
                  maxLength={120}
                  onChange={(cpdRef) => patch({ cpdRef })}
                />
                <ToggleField
                  id="cert-cpd-free"
                  label={t("شهادة CPD مجانية مع هذا المنتج", "CPD certificate is free with this product")}
                  hint={t(
                    "يحصل كل من يشتري المنتج على شهادة CPD دون دفع إضافي.",
                    "Everyone who buys the product gets the CPD certificate at no extra cost.",
                  )}
                  checked={cpdFree(draft.cpdPrice)}
                  onChange={(free) => patch({ cpdPrice: free ? "0" : "" })}
                />
                {!cpdFree(draft.cpdPrice) ? (
                <Field
                  id="cert-cpd-price"
                  type="number"
                  min={0}
                  step="any"
                  dir="ltr"
                  label={t(`سعر CPD لهذا المنتج (${settings.currency ?? "USD"})`, `CPD price for this product (${settings.currency ?? "USD"})`)}
                  hint={t("اتركه فارغًا لاستخدام السعر العام للإضافة.", "Leave empty to use the global add-on price.")}
                  value={draft.cpdPrice}
                  onChange={(cpdPrice) => patch({ cpdPrice })}
                />
                ) : null}
              </>
            ) : null}
            <ToggleField
              id="cert-physical"
              label={t("نسخة مطبوعة تُشحن للعميل (داخل السعودية فقط)", "Printed copy shipped to the customer (Saudi Arabia only)")}
              checked={draft.physicalEnabled}
              onChange={(physicalEnabled) => patch({ physicalEnabled })}
            />
            {draft.physicalEnabled ? (
              <Field
                id="cert-physical-price"
                type="number"
                min={0}
                step="any"
                dir="ltr"
                label={t(`سعر النسخة المطبوعة (${settings.currency ?? "USD"})`, `Printed copy price (${settings.currency ?? "USD"})`)}
                hint={t("اتركه فارغًا لاستخدام السعر العام للإضافة.", "Leave empty to use the global add-on price.")}
                value={draft.physicalPrice}
                onChange={(physicalPrice) => patch({ physicalPrice })}
              />
            ) : null}
          </div>
        </Card>

        <ErrorAlert error={save.error} title={t("تعذّر حفظ الإعدادات", "Couldn't save the settings")} />
        <FormActions>
          {dirty ? (
            <Button kind="ghost" label={t("تراجع", "Discard")} onClick={() => setDraft(toDraft(settings))} />
          ) : null}
          <Button
            type="submit"
            kind="primary"
            icon="check"
            label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ إعدادات الشهادة", "Save certificate settings")}
            disabled={!canWrite || save.isPending || invalid || (!dirty && settings.configured)}
          />
        </FormActions>
      </form>

      {!lmsMode ? (
        <div style={{ position: "sticky", top: 72 }}>
          <Card
            title={t("معاينة مباشرة", "Live preview")}
            actions={
              <Button
                sm
                kind="soft"
                icon="download"
                label={samplePdf.isPending ? t("جارٍ الإنشاء…", "Rendering…") : t("PDF تجريبي", "Sample PDF")}
                disabled={samplePdf.isPending}
                onClick={() => samplePdf.mutate()}
              />
            }
          >
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "end", marginBottom: 12 }}>
              <div style={{ flex: "1 1 200px" }}>
                <Field
                  id="cert-sample-name"
                  dir="ltr"
                  label={t("اسم تجريبي", "Sample name")}
                  placeholder="Student Name"
                  value={sampleName}
                  onChange={setSampleName}
                />
              </div>
              <ToggleField
                id="cert-show-cpd"
                label={t("إظهار CPD (والصفحة الثانية في PDF التجريبي)", "Show CPD (and page 2 in the sample PDF)")}
                checked={showCpd}
                onChange={setShowCpd}
              />
              <ToggleField id="cert-show-qr" label={t("رمز التحقق QR", "Verification QR")} checked={showQr} onChange={setShowQr} />
            </div>
            <CertificatePreviewFrame productRef={productRef} input={previewInput} />
            <ErrorAlert error={samplePdf.error} />
          </Card>
        </div>
      ) : null}
    </div>
  );
}


/**
 * When a learner qualifies for the certificate: LMS progress, quizzes, still-active access. The same rules
 * decide the recipients' "requirements met" chips, "issue to all eligible" and automatic issuing.
 */
function CertificateRequirementsCard({
  productRef,
  draft,
  patch,
  autoIssueSince,
  lmsMode,
}: {
  productRef: string;
  draft: Draft;
  patch: (next: Partial<Draft>) => void;
  autoIssueSince: string | null;
  lmsMode: boolean;
}) {
  const t = useT();
  const quizzes = useQuery(certificateQueries.quizzes(productRef));
  const items: ProductQuiz[] = quizzes.data ?? [];
  const toggleQuiz = (id: number, on: boolean) =>
    patch({
      requiredQuizIds: on
        ? [...new Set([...draft.requiredQuizIds, id])].sort((a, b) => a - b)
        : draft.requiredQuizIds.filter((q) => q !== id),
    });
  const unknownIds = draft.requiredQuizIds.filter((id) => !items.some((quiz) => quiz.lms_quiz_id === id));

  return (
    <Card title={t("شروط إصدار الشهادة", "Certificate requirements")}>
      <div className="ma-form">
        <p className="ma-help" style={{ margin: 0 }}>
          {lmsMode ? t(
            "يجب أن يستوفي المتعلم كل الشروط المفعّلة أدناه، إضافة إلى شروط LMS (دورة مرتبطة بشهادة في LMS وتقدّم 100%)، قبل أن تصله رسالة تأكيد الاسم.",
            "A learner must meet every requirement below, plus the LMS's own rules (course mapped to an LMS certificate and 100% LMS progress), before they are emailed to confirm their name.",
          ) : t(
            "يجب أن يستوفي المتعلم كل الشروط المفعّلة أدناه. تُستخدم الشروط نفسها في «إصدار للجميع المؤهلين» وفي الإصدار التلقائي، وعند استيفائها تصل المتعلم رسالة ليؤكد اسمه ويُصدر شهادته بنفسه.",
            "A learner must meet every requirement below. The same rules drive \u201cIssue to all eligible\u201d and automatic issuing; once met, the learner is emailed to confirm their name and issue the certificate themselves.",
          )}
        </p>
        <Field
          id="cert-threshold"
          type="number"
          min={0}
          max={100}
          dir="ltr"
          label={t("نسبة التقدّم المطلوبة في LMS %", "Required LMS progress %")}
          hint={t("0 = بدون شرط تقدّم.", "0 = no progress requirement.")}
          value={draft.threshold}
          onChange={(threshold) => patch({ threshold })}
        />
        <ToggleField
          id="cert-all-quizzes"
          label={t("اجتياز كل الاختبارات الإلزامية", "Pass every mandatory quiz")}
          hint={t("الاختبارات الاختيارية في LMS لا تُحتسب", "optional LMS quizzes don't count")}
          checked={draft.requireAllQuizzes}
          onChange={(requireAllQuizzes) => patch({ requireAllQuizzes })}
        />

        <div className="ma-field">
          <span className="ma-label">{t("اختبارات محددة يجب اجتيازها", "Specific quizzes to pass")}</span>
          {quizzes.isLoading ? (
            <Loading />
          ) : quizzes.error ? (
            <ErrorAlert error={quizzes.error} />
          ) : items.length === 0 ? (
            <p className="ma-help" style={{ margin: 0 }}>
              {t("لا توجد اختبارات في LMS لدورات هذا المنتج.", "This product's LMS courses have no quizzes.")}
            </p>
          ) : (
            <div style={{ display: "grid", gap: 6, maxHeight: 240, overflowY: "auto" }}>
              {items.map((quiz) => (
                <label key={quiz.lms_quiz_id} className="ma-check">
                  <Checkbox
                    checked={draft.requiredQuizIds.includes(quiz.lms_quiz_id)}
                    onCheckedChange={(on) => toggleQuiz(quiz.lms_quiz_id, on === true)}
                  />
                  <span>
                    {quiz.title ?? t(`اختبار ${quiz.lms_quiz_id}`, `Quiz ${quiz.lms_quiz_id}`)}
                    <span className="ma-member__meta">
                      {" · "}
                      {t(`${quiz.questions} سؤال`, `${quiz.questions} questions`)}
                      {quiz.min_score != null ? t(` · درجة النجاح ${quiz.min_score}`, ` · pass mark ${quiz.min_score}`) : ""}
                      {quiz.optional ? t(" · اختياري", " · optional") : ""}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          )}
          {unknownIds.length && !quizzes.isLoading ? (
            <p className="ma-help" style={{ margin: 0 }}>
              {t(
                `اختبارات محفوظة لم تعد في الدورة: ${unknownIds.join("، ")}`,
                `Saved quizzes no longer in the course: ${unknownIds.join(", ")}`,
              )}{" "}
              <Button
                sm
                kind="ghost"
                label={t("إزالتها", "Remove them")}
                onClick={() => patch({ requiredQuizIds: draft.requiredQuizIds.filter((id) => !unknownIds.includes(id)) })}
              />
            </p>
          ) : null}
        </div>
        {draft.requiredQuizIds.length ? (
          <Field
            id="cert-min-quiz"
            type="number"
            min={1}
            max={100}
            dir="ltr"
            label={t("الحد الأدنى للدرجة في الاختبارات المحددة %", "Minimum score on the chosen quizzes %")}
            hint={t("اتركه فارغًا لاستخدام درجة النجاح في LMS.", "Leave empty to use the LMS pass mark.")}
            value={draft.minQuizScore}
            onChange={(minQuizScore) => patch({ minQuizScore })}
          />
        ) : null}
        <ToggleField
          id="cert-active-access"
          label={t("وصول نشط / مدفوع وقت الإصدار", "Active / paid access when issuing")}
          checked={draft.requireActiveAccess}
          onChange={(requireActiveAccess) => patch({ requireActiveAccess })}
        />

        {!lmsMode ? (
          <>
            <ToggleField
              id="cert-auto"
              label={t("إصدار تلقائي عند استيفاء الشروط", "Issue automatically when the requirements are met")}
              hint={t("لا ينطبق على الدبلومات المباشرة", "not for live diplomas")}
              checked={draft.autoIssue}
              onChange={(autoIssue) => patch({ autoIssue })}
            />
            <p className="ma-help" style={{ margin: 0 }}>
              {t(
                "يُصدر تلقائياً بعد كل مزامنة مع LMS للمتعلمين الذين يستوفون الشروط بعد تفعيل الإصدار التلقائي.",
                "Issued automatically after every LMS sync to learners who meet the requirements after auto-issue was turned on.",
              )}
              {draft.autoIssue && autoIssueSince ? (
                <>
                  {" "}
                  {t("مفعّل منذ ", "On since ")}
                  <bdi className="ma-num">{apiDate(autoIssueSince).toLocaleString()}</bdi>
                </>
              ) : null}
            </p>
          </>
        ) : null}
      </div>
    </Card>
  );
}
