import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { Eye, EyeOff, Monitor, Smartphone } from "lucide-react";

import {
  getCohort,
  liveDiplomaKeys,
  liveDiplomaQueries,
  productQueries,
  saveCohortVersion,
  studioKeys,
  updateCohort,
  type Cohort,
  type CohortVersion,
  type CohortVersionView,
  type LiveDiploma,
  type RecordingPage,
} from "@/lib/api";
import { Alert, Badge, Button, Card, ErrorAlert, Loading } from "@/components/ui/kit";
import { toast } from "@/components/ui/toast";
import { emptyMeta, toDocument } from "@/features/learning/studio/model/document";
import { ReadmePanel } from "@/features/learning/studio/panels/readme-panel";
import { PreviewFrame, type PreviewDevice } from "@/features/learning/studio/preview/preview-frame";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n";
import { productTabHref, refParam } from "@/lib/refs";

import { CohortRecordingCard, type RecordingEdits } from "./components/cohort-recording-card";
import { CohortStatusBadge, EnrollmentActions } from "./components/cohort-enrollment";
import { CohortStudioForm } from "./components/cohort-studio-form";
import { LmsCourseField } from "./components/lms-course-field";
import { isLmsId } from "./components/lms-id";

/** `/learning/catalog/:productId/cohorts/:cohortId/studio`: one live cohort's own page, price and files. */
export default function CohortStudioPage() {
  const t = useT();
  const params = useParams();
  const productRef = refParam(params.productId);
  const cohortId = params.cohortId ?? "";
  const product = useQuery(productQueries.detail(productRef));
  const slug = product.data?.product.slug ?? "";
  const diploma = useQuery({ ...liveDiplomaQueries.detail(slug), enabled: Boolean(slug) });
  const version = useQuery({ ...liveDiplomaQueries.cohortVersion(slug, cohortId), enabled: Boolean(slug) });

  const error = product.error ?? diploma.error ?? version.error;
  if (error) return <ErrorAlert error={error} title={t("تعذّر فتح الدفعة", "Couldn't open the cohort")} />;
  if (!diploma.data || !version.data) return <Loading />;
  const cohort = (diploma.data.cohorts ?? []).find((item) => item.cohort_id === cohortId);
  if (!cohort) return <Alert kind="warning" title={t("الدفعة غير موجودة.", "Cohort not found.")} />;
  return <Workspace key={cohortId} productRef={productRef} diploma={diploma.data} cohort={cohort} saved={version.data} />;
}

/** The fields the server stores, without what it only reports. */
function editable(view: CohortVersionView): CohortVersion {
  const { cohort_id: _id, on_page: _page, own: _own, updated_at: _at, generated_readme: _readme, ...version } = view;
  return version;
}

/** Changes only the cohort's LMS course: the rest is sent back as the server has it now, not as this page read it. */
async function linkLmsCourse(slug: string, cohortId: string, lms: string): Promise<Cohort> {
  const now = await getCohort(slug, cohortId);
  return updateCohort(slug, cohortId, {
    cohort_number: now.cohort_number,
    title: now.title,
    status: now.status,
    starts_at: now.starts_at,
    ends_at: now.ends_at,
    enrollment_opens_at: now.enrollment_opens_at,
    enrollment_closes_at: now.enrollment_closes_at,
    timezone_name: now.timezone_name,
    weeks_count: now.weeks_count,
    seat_capacity: now.seat_capacity,
    lms_reference_id: lms || null,
  });
}

/** The cohort is over: what is sold from now on is its recording, so that is the page to show. */
const isRecorded = (cohort: Cohort) =>
  Boolean(cohort.recording) || !cohort.recording_blocker || cohort.recording_blocker === "no_lms_course";

/** The recording's page with the price, title and access being typed in its card. */
function withEdits(page: RecordingPage, edits: RecordingEdits): RecordingPage {
  const price = Number(edits.price);
  const days = Number(edits.days);
  return {
    ...page,
    price: edits.price === undefined ? page.price : price > 0 ? { amount: price, compare_at_amount: null, currency_code: "USD" } : null,
    product: {
      ...page.product,
      title: edits.title?.trim() || page.product.title,
      access_duration_days: days > 0 ? days : page.product.access_duration_days,
    },
  };
}

function Workspace({ productRef, diploma, cohort, saved }: { productRef: string; diploma: LiveDiploma; cohort: Cohort; saved: CohortVersionView }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<CohortVersion>(() => editable(saved));
  const [pageDirty, setPageDirty] = useState(false);
  const savedLms = cohort.lms_reference_id ?? "";
  const [lmsDraft, setLmsDraft] = useState<string | null>(null);
  const lms = lmsDraft ?? savedLms;
  const lmsDirty = lms.trim() !== savedLms;
  const dirty = pageDirty || lmsDirty;
  const [tab, setTab] = useState<"details" | "readme">("details");
  const [device, setDevice] = useState<PreviewDevice>("desktop");
  const [showPreview, setShowPreview] = useState(true);
  const recorded = isRecorded(cohort);
  const [page, setPage] = useState<"recording" | "live">("recording");
  const showRecording = recorded && page === "recording";
  const [recordingEdits, setRecordingEdits] = useState<RecordingEdits>({});
  const recordingPage = useQuery({ ...liveDiplomaQueries.recordingPage(diploma.slug, cohort.cohort_id), enabled: recorded });
  const onPage = cohort.on_page ?? false;

  const patch = (next: Partial<CohortVersion>) => {
    setDraft((current) => ({ ...current, ...next }));
    setPageDirty(true);
  };

  const clean = (): CohortVersion => ({
    ...draft,
    title: draft.title.trim(),
    learning_outcomes: (draft.learning_outcomes ?? []).map((item) => item.trim()).filter(Boolean),
    marketing: {
      ...draft.marketing,
      ...(Array.isArray(draft.marketing?.highlights) ? { highlights: (draft.marketing.highlights as string[]).map((item) => item.trim()).filter(Boolean) } : {}),
    },
  });
  const save = useMutation({
    mutationFn: async () => {
      // The link first: it is the one the server may refuse (a course another cohort uses), before anything is public.
      if (lmsDirty) await linkLmsCourse(diploma.slug, cohort.cohort_id, lms.trim());
      return pageDirty ? saveCohortVersion(diploma.slug, cohort.cohort_id, clean()) : null;
    },
    // Also after a failure: the link may have been saved before the page was refused.
    onSettled: async (_result, error) => {
      queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.cohorts(diploma.slug) });
      queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.lmsCourses(diploma.slug) });
      queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.recordingPage(diploma.slug, cohort.cohort_id) });
      // Still "saving" until this page holds the saved link.
      await queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.detail(diploma.slug) });
      if (!error) setLmsDraft(null);
    },
    onSuccess: (result) => {
      if (!result) {
        toast.success(lms.trim() ? t("تم ربط دورة LMS", "LMS course linked") : t("أُزيل ربط دورة LMS", "LMS course unlinked"));
        return;
      }
      setDraft(editable(result));
      setPageDirty(false);
      queryClient.setQueryData(liveDiplomaKeys.version(diploma.slug, cohort.cohort_id), result);
      // The product's own studio shows this cohort's README while it is on the page.
      if (result.on_page) queryClient.invalidateQueries({ queryKey: studioKeys.readme(productRef) });
      toast.success(result.on_page ? t("تم الحفظ ونُشر على الصفحة", "Saved and live on the page") : t("تم حفظ الدفعة", "Cohort saved"));
    },
  });

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const readme = draft.readme ?? saved.generated_readme ?? "";
  // The storefront's real live page, built from this draft and this cohort's dates.
  const base = useMemo(
    () => ({ ...diploma, ...draft, trainers: draft.marketing?.trainer ? diploma.trainers : [], cohorts: [cohort], page_cohort_id: cohort.cohort_id }),
    [diploma, draft, cohort],
  );
  const recordingBase = useMemo(
    () => (recordingPage.data ? { recording_page: withEdits(recordingPage.data, recordingEdits) } : null),
    [recordingPage.data, recordingEdits],
  );
  const previewDocument = useMemo(() => toDocument(emptyMeta(), []), []);
  const priceInvalid = !(Number(draft.price_usd) > 0);
  const waitlist = useQuery(liveDiplomaQueries.waitlist(diploma.slug));
  const waiting = (waitlist.data ?? []).filter((row) => row.status === "waiting" || row.status === "notified").length;

  return (
    <>
      <header className="ma-studio-head">
        <Button kind="ghost" icon="chevronStart" iconDir sm href={productTabHref(productRef, "live_diploma")} label={t("الدفعات", "Cohorts")} />
        <div className="ma-studio-head__title">
          <h1>{t(`الدفعة ${cohort.cohort_number}`, `Cohort ${cohort.cohort_number}`)} · {draft.title}</h1>
          <div className="ma-studio-head__meta">
            <CohortStatusBadge cohort={cohort} />
            {onPage ? <Badge def={{ label: { ar: "معروضة في الصفحة", en: "On the page" }, tone: "info" }} /> : null}
            <span className={cn("ma-studio-save", save.isPending ? "is-saving" : dirty ? "is-dirty" : "is-saved")} role="status">
              {save.isPending ? t("جارٍ الحفظ…", "Saving…") : dirty ? t("تغييرات غير محفوظة", "Unsaved changes") : t("محفوظة", "Saved")}
            </span>
          </div>
        </div>
        <div className="ma-studio-head__actions">
          {recorded && showPreview ? (
            <div className="ma-seg ma-seg--text" role="group" aria-label={t("الصفحة المعروضة", "Page shown")}>
              <button type="button" aria-pressed={showRecording} onClick={() => setPage("recording")}>{t("صفحة التسجيل", "Recording page")}</button>
              <button type="button" aria-pressed={!showRecording} onClick={() => setPage("live")}>{t("صفحة البث", "Live page")}</button>
            </div>
          ) : null}
          <div className="ma-seg" role="group" aria-label={t("جهاز المعاينة", "Preview device")}>
            <button type="button" aria-pressed={device === "desktop"} onClick={() => setDevice("desktop")} title={t("سطح المكتب", "Desktop")}><Monitor size={16} aria-hidden /></button>
            <button type="button" aria-pressed={device === "mobile"} onClick={() => setDevice("mobile")} title={t("الجوال", "Mobile")}><Smartphone size={16} aria-hidden /></button>
          </div>
          <button type="button" className="ma-sblock__btn" aria-pressed={showPreview} onClick={() => setShowPreview((value) => !value)}>
            {showPreview ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
            {showPreview ? t("إخفاء المعاينة", "Hide preview") : t("إظهار المعاينة", "Show preview")}
          </button>
          <EnrollmentActions slug={diploma.slug} cohort={cohort} published={diploma.status === "published"} waiting={waiting} />
          <Button kind="primary" icon="check" label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ", "Save")} disabled={!dirty || save.isPending || !isLmsId(lms) || (pageDirty && (priceInvalid || !draft.title.trim()))} onClick={() => save.mutate()} />
        </div>
      </header>

      <ErrorAlert error={save.error} title={t("تعذّر الحفظ", "Couldn't save")} />
      <Alert
        kind={onPage ? "warning" : "info"}
        title={onPage
          ? t("هذه الدفعة هي المعروضة في صفحة الدبلوم: يظهر الحفظ للزوار فورًا.", "The diploma's page shows this cohort: visitors see a save at once.")
          : cohort.status === "draft"
            ? t("مسودة: لا يراها الزوار. تُعرض بياناتها في صفحة الدبلوم عند فتح التسجيل فيها، أو عند نشرها إن لم تكن هناك دفعة أخرى مفتوحة.", "Draft: hidden from visitors. The diploma's page switches to it when its registration opens, or when it is published and no other cohort is open.")
            : recorded
              ? cohort.recording
                ? t("انتهت هذه الدفعة. تعرض المعاينة صفحة تسجيلها كما يراها العملاء. لتعديل نصها وصورها: «فتح صفحة التسجيل».", "This cohort is over. The preview shows its recording's page as customers see it. To change its text and pictures, use “Open the recording's product”.")
                : t("انتهت هذه الدفعة. تعرض المعاينة صفحة تسجيلها كما سيراها العملاء بعد عرضه للبيع. تظهر تعديلات النص والصورة فيها بعد الحفظ.", "This cohort is over. The preview shows its recording's page as customers will see it once it is on sale. Text and picture changes show there after saving.")
            : t("تعرض صفحة الدبلوم دفعة أخرى الآن. لهذه الدفعة صفحتها وسعرها الخاصان.", "The diploma's page shows another cohort now. This one keeps its own page and price.")}
      />

      <div className="ma-pagetabs" role="tablist" aria-label={t("أقسام صفحة الدفعة", "Cohort page sections")} style={{ marginBlock: "var(--space-3)" }}>
        {([["details", "البيانات والملفات", "Details & files"], ["readme", "محتوى الصفحة", "Page content"]] as const).map(([id, ar, en]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={cn("ma-pagetab", tab === id && "is-active")} onClick={() => setTab(id)}>{t(ar, en)}</button>
        ))}
      </div>

      <div className={cn("ma-studio", "ma-studio--workspace", !showPreview && "is-no-preview")}>
        <section className="ma-studio__canvas" style={{ overflowY: "auto", maxHeight: "calc(100vh - 170px)", padding: "var(--space-2) var(--space-3)" }}>
          {tab === "details" ? (
            <div className="ma-stack" style={{ display: "grid", gap: 16 }}>
              <Card title={t("دورة LMS المرتبطة بالدفعة", "The cohort's LMS course")}>
                <LmsCourseField id="cs-lms" slug={diploma.slug} cohortId={cohort.cohort_id} startsAt={cohort.starts_at} value={lms} onChange={setLmsDraft} />
              </Card>
              <CohortRecordingCard slug={diploma.slug} cohort={cohort} onEdit={setRecordingEdits} />
              <CohortStudioForm productRef={productRef} version={draft} onChange={patch} />
            </div>
          ) : (
            <Card title={t("محتوى صفحة الدفعة (Markdown)", "Cohort page content (Markdown)")}>
              <ReadmePanel
                productRef={productRef} editable kind="live_diploma" value={readme} external
                onChange={(markdown) => patch({ readme: markdown })}
                notice={saved.generated_readme && draft.readme == null ? (
                  <Alert kind="info" title={t("محوَّل من أقسام الصفحة الحالية. عدّله ثم احفظ.", "Converted from the current page sections. Edit it, then save.")} />
                ) : null}
              />
            </Card>
          )}
        </section>
        {showPreview ? (
          <section className="ma-studio__preview" aria-label={t("المعاينة", "Preview")}>
            {!showRecording ? (
              <PreviewFrame productRef={productRef} base={base} document={previewDocument} kind="live_diploma" device={device} readme={draft.readme ?? null} />
            ) : recordingPage.error ? (
              <ErrorAlert error={recordingPage.error} title={t("تعذّر تحميل صفحة التسجيل", "Couldn't load the recording's page")} />
            ) : recordingBase ? (
              <PreviewFrame productRef={productRef} base={recordingBase} document={previewDocument} kind="diploma" device={device} />
            ) : (
              <Loading />
            )}
          </section>
        ) : null}
      </div>
    </>
  );
}
