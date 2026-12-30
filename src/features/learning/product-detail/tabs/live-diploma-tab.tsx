import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  createCohort,
  createCohortSession,
  deleteCohort,
  deleteCohortSession,
  liveDiplomaKeys,
  liveDiplomaQueries,
  notifyWaitlist,
  updateCohort,
  updateLiveDiploma,
  updateWaitlistEntry,
  type Cohort,
  type CohortStudent,
  type CohortWrite,
  type LiveDiplomaWrite,
  type SessionWrite,
  type WaitlistEntry as WaitlistRow,
} from "@/lib/api";
import { useT } from "@/lib/i18n";
import { formatDateTime } from "@/lib/format";
import { IntroVideoField } from "@/features/learning/components/intro-video-field";
import { videoFileUrl, youtubeId } from "@/lib/youtube";
import { Badge, Button, Card, Dl, Empty, ErrorAlert, Field, Loading, Alert } from "@/components/ui/kit";
import { CohortMessageButton } from "@/features/whatsapp/components/cohort-message";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { DataTable, type Column } from "@/components/ui/data-table";
import { ToggleField } from "@/features/learning/product-form/fields";
import { LiveListingsCard } from "@/features/learning/product-form/live-listings";
import { can } from "@/lib/permissions";
import { cohortStudioHref } from "@/lib/refs";
import { AttachLmsCohortCard } from "../components/attach-lms-cohort-card";
import { deviceZone, toIso, toLocalInput } from "../components/cohort-dates";
import { LmsCourseField } from "../components/lms-course-field";
import { isLmsId } from "../components/lms-id";
import { CohortStatusBadge, EnrollmentActions, EnrollmentDates } from "../components/cohort-enrollment";

/** Seats field text → capacity; an empty field means no seat limit (null). */
const toCapacity = (text: string): number | null => (text.trim() === "" ? null : Number(text));

/**
 * A live diploma: its storefront fields, cohorts and — per cohort — sessions, students and the waitlist.
 * Everything is served by `/admin/catalog/live-diplomas/{slug}/...`.
 */
export function LiveDiplomaTab({ slug, productRef }: { slug: string; productRef: string }) {
  const t = useT();
  const queryClient = useQueryClient();
  const enabled = Boolean(slug);

  const detail = useQuery({ ...liveDiplomaQueries.detail(slug), enabled });
  const cohorts = useQuery({ ...liveDiplomaQueries.cohorts(slug), enabled });
  const waitlist = useQuery({ ...liveDiplomaQueries.waitlist(slug), enabled });

  const [selected, setSelected] = useState<string | null>(null);

  const diploma = detail.data;

  const [fields, setFields] = useState<LiveDiplomaWrite | null>(null);
  // Saving replaces the whole record, so everything this form doesn't edit is sent back as it was:
  // trainers, categories, skills, schedule, page copy (`marketing`), SEO and access.
  const current: LiveDiplomaWrite = fields ?? {
    slug,
    source_url: diploma?.source_url ?? null,
    schedule: diploma?.schedule ?? [],
    skill_ids: diploma?.skill_ids ?? [],
    category_ids: diploma?.category_ids ?? [],
    instructor_ids: diploma?.instructor_ids ?? [],
    access_duration_days: diploma?.access_duration_days ?? null,
    duration_hours: diploma?.duration_hours ?? null,
    seo_meta: diploma?.seo_meta ?? {},
    marketing: diploma?.marketing ?? {},
    title: diploma?.title ?? "",
    price_usd: diploma ? Number(diploma.price_usd) : 0,
    status: (diploma?.status ?? "draft") as LiveDiplomaWrite["status"],
    seat_capacity: diploma?.seat_capacity ?? 0,
    short_description: diploma?.short_description ?? null,
    description: diploma?.description ?? null,
    timezone_name: diploma?.timezone_name ?? "Asia/Riyadh",
    session_count: diploma?.session_count ?? null,
    starts_at: diploma?.starts_at ?? null,
    brochure_url: diploma?.brochure_url ?? null,
    image_url: diploma?.image_url ?? null,
    tags: diploma?.tags ?? [],
    learning_outcomes: diploma?.learning_outcomes ?? [],
    show_in_live: diploma?.show_in_live ?? true,
    show_in_diplomas: diploma?.show_in_diplomas ?? true,
  };

  const patch = (next: Partial<LiveDiplomaWrite>) => setFields({ ...current, ...next });

  const savedVideo = current.marketing?.intro_video_youtube_id;
  const [videoText, setVideoText] = useState<string | null>(null);
  const savedFile = current.marketing?.intro_video_url;
  const video = videoText ?? (typeof savedFile === "string" && savedFile ? savedFile : typeof savedVideo === "string" && savedVideo ? `https://www.youtube.com/watch?v=${savedVideo}` : "");
  const videoInvalid = video.trim() !== "" && !youtubeId(video) && !videoFileUrl(video);
  const setVideo = (value: string) => {
    setVideoText(value);
    patch({ marketing: { ...current.marketing, intro_video_youtube_id: youtubeId(value), intro_video_url: videoFileUrl(value) } });
  };

  const unlisted = !current.show_in_live && !current.show_in_diplomas;
  const slugInvalid = !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(current.slug);
  /** Storefront page design: the standard live page, or the cinematic masterclass layout. */
  const layout = current.marketing?.layout === "masterclass" ? "masterclass" : "standard";

  const saveDiploma = useMutation({
    mutationFn: () => updateLiveDiploma(slug, current),
    onSuccess: (result) => {
      setFields(null);
      setVideoText(null);
      if (result.slug !== slug) {
        // Renamed: the product (and this tab's slug) is read again; the old URL redirects on the storefront.
        void queryClient.invalidateQueries();
        return;
      }
      queryClient.setQueryData(liveDiplomaKeys.detail(slug), result);
      queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.all });
    },
  });

  if (!enabled) return <Empty text={t("لا يوجد رابط للدبلوم المباشر.", "This product has no live-diploma slug.")} />;
  if (detail.isLoading) return <Loading />;
  if (detail.error) return <ErrorAlert error={detail.error} />;
  if (!diploma) return <Empty text={t("لم يتم العثور على الدبلوم المباشر.", "Live diploma not found.")} />;

  const cohortList = cohorts.data ?? [];
  const shown = cohortList.find((cohort) => cohort.on_page);

  return (
    <div className="ma-stack" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Card
        title={t("الدبلوم المباشر", "Live diploma")}
        actions={<Button kind="primary" label={t("حفظ", "Save")} disabled={saveDiploma.isPending || videoInvalid || unlisted || slugInvalid} onClick={() => saveDiploma.mutate()} />}
      >
        <ErrorAlert error={saveDiploma.error} title={t("تعذّر الحفظ", "Couldn't save")} />
        {shown ? <p className="ma-cell-sub">{t(`العنوان والسعر والصورة والبروشور والفيديو هنا تخص الدفعة ${shown.cohort_number} المعروضة في الصفحة. لتعديل دفعة أخرى افتح «صفحة الدفعة».`, `The title, price, image, brochure and video here belong to cohort ${shown.cohort_number}, the one on the page. To edit another cohort, open its “Cohort page”.`)}</p> : null}
        <div className="ma-grid-2">
          <Field id="ld-title" label={t("العنوان", "Title")} value={current.title} onChange={(value) => patch({ title: value })} />
          <Field
            id="ld-slug"
            dir="ltr"
            label={t("رابط الصفحة (slug)", "Page slug")}
            value={current.slug}
            onChange={(value) => patch({ slug: value.trim().toLowerCase() })}
            error={slugInvalid ? t("أحرف إنجليزية صغيرة وأرقام وشرطات فقط.", "Lowercase letters, digits and hyphens only.") : undefined}
            hint={current.slug !== slug ? t("الرابط القديم سيُحوَّل إلى الجديد.", "The old link will redirect to the new one.") : undefined}
          />
          <Field
            id="ld-layout"
            label={t("تصميم الصفحة", "Page layout")}
            value={layout}
            onChange={(value) => patch({ marketing: { ...current.marketing, layout: value } })}
            options={[
              ["standard", t("قياسي", "Standard")],
              ["masterclass", t("ماستر كلاس (سينمائي)", "Masterclass (cinematic)")],
            ]}
          />
          <Field id="ld-price" label={t("السعر (USD)", "Price (USD)")} value={String(current.price_usd ?? 0)} onChange={(value) => patch({ price_usd: value })} />
          <Field
            id="ld-status"
            label={t("الحالة", "Status")}
            value={current.status ?? "draft"}
            onChange={(value) => patch({ status: value as LiveDiplomaWrite["status"] })}
            options={[
              ["draft", t("مسودة", "Draft")],
              ["published", t("منشور", "Published")],
              ["unpublished", t("غير منشور", "Unpublished")],
              ["archived", t("مؤرشف", "Archived")],
            ]}
          />
          <Field id="ld-tz" label={t("المنطقة الزمنية", "Timezone")} value={current.timezone_name ?? ""} onChange={(value) => patch({ timezone_name: value })} />
          <Field id="ld-brochure" label={t("رابط البروشور", "Brochure URL")} value={current.brochure_url ?? ""} onChange={(value) => patch({ brochure_url: value || null })} />
          <Field id="ld-image" label={t("رابط الصورة", "Image URL")} value={current.image_url ?? ""} onChange={(value) => patch({ image_url: value || null })} />
          <IntroVideoField
            id="ld-video"
            label={t("الفيديو التعريفي", "Intro video")}
            placeholder="https://www.youtube.com/watch?v=…"
            hint={t("ارفع فيديو، أو ضع رابط يوتيوب، ثم احفظ.", "Upload a video or enter a YouTube link, then save.")}
            productRef={productRef}
            value={video}
            onChange={setVideo}
            error={videoInvalid ? t("أدخل رابط فيديو يوتيوب صحيحًا.", "Enter a valid YouTube video link.") : undefined}
          />
        </div>
        <LiveListingsCard
          value={{ show_in_live: current.show_in_live ?? true, show_in_diplomas: current.show_in_diplomas ?? true }}
          onChange={patch}
        />
        <Card title={t("معلومات", "Facts")} className="ma-section-gap">
          <Dl
            rows={[
              [t("المقاعد المتاحة", "Seats available"), diploma.seats_available == null ? t("بلا حد", "No limit") : String(diploma.seats_available)],
              [t("المقاعد المحجوزة", "Seats taken"), String(diploma.seats_taken)],
              [t("عدد الجلسات", "Sessions"), diploma.session_count != null ? String(diploma.session_count) : "—"],
            ]}
          />
        </Card>
      </Card>

      <CohortsCard
        slug={slug}
        productRef={productRef}
        cohorts={cohortList}
        published={diploma.status === "published"}
        waiting={(waitlist.data ?? []).filter((row) => row.status === "waiting" || row.status === "notified").length}
        selected={selected}
        onSelect={setSelected}
      />

      {can("catalog.update") ? <AttachLmsCohortCard slug={slug} /> : null}

      {selected ? <CohortDetail slug={slug} cohortId={selected} /> : null}

      <WaitlistCard slug={slug} rows={waitlist.data ?? []} cohorts={cohortList.filter((c) => c.status === "open")} loading={waitlist.isLoading} />
    </div>
  );
}

const NEW_COHORT = { number: "", starts: "", ends: "", weeks: "", seats: "", opens: "", closes: "", lms: "", undated: false };

function CohortsCard({
  slug,
  productRef,
  cohorts,
  published,
  waiting,
  selected,
  onSelect,
}: {
  slug: string;
  productRef: string;
  cohorts: Cohort[];
  published: boolean;
  waiting: number;
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(NEW_COHORT);
  const [deleting, setDeleting] = useState<Cohort | null>(null);

  const create = useMutation({
    mutationFn: () => {
      const body: CohortWrite = {
        cohort_number: Number(draft.number || cohorts.length + 1),
        // With an opening time the cohort is listed as closed, so the page can show when it opens.
        status: draft.opens ? "closed" : "draft",
        starts_at: toIso(draft.starts),
        ends_at: toIso(draft.ends),
        dates_confirmed: !draft.undated,
        enrollment_opens_at: draft.opens ? toIso(draft.opens) : null,
        enrollment_closes_at: draft.closes ? toIso(draft.closes) : null,
        timezone_name: "Asia/Riyadh",
        weeks_count: Number(draft.weeks || 1),
        seat_capacity: toCapacity(draft.seats),
        lms_reference_id: draft.lms.trim() || null,
      };
      return createCohort(slug, body);
    },
    onSuccess: () => {
      setDraft(NEW_COHORT);
      queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.lmsCourses(slug) });
      queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.cohorts(slug) });
    },
  });

  const remove = useMutation({
    mutationFn: (cohortId: string) => deleteCohort(slug, cohortId),
    onSuccess: () => {
      // Deleting the cohort on the page changes the diploma's own title, price and files too.
      queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.cohorts(slug) });
      queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.detail(slug) });
    },
    onSettled: () => setDeleting(null),
  });

  return (
    <Card title={t("الدفعات (Cohorts)", "Cohorts")}>
      <p className="ma-cell-sub">{t("لكل دفعة عنوانها وغلافها وسعرها وبروشورها ومحتوى صفحتها، وتبدأ الدفعة الجديدة بنسخة من الصفحة الحالية. تعرض صفحة الدبلوم الدفعة المفتوحة، وإلا فأحدث دفعة منشورة.", "Each cohort has its own title, cover, price, brochure and page content; a new one starts as a copy of the current page. The diploma's page shows the open cohort, else the newest published one.")}</p>
      <p className="ma-cell-sub">{t("عند إغلاق دفعة، تنتقل العناصر المحفوظة والسلال إلى أحدث دفعة بها مقاعد، أو يتوقف الدفع حتى تتوفر دفعة جديدة.", "Closing a cohort moves saved items and carts to the newest cohort with seats, or blocks checkout until one is available.")}</p>
      <ErrorAlert error={create.error || remove.error} title={t("تعذّر تحديث الدفعات", "Couldn't update cohorts")} />
      {cohorts.length === 0 ? (
        <Empty text={t("لا دفعات.", "No cohorts yet.")} />
      ) : (
        <div className="ma-stack">
          {cohorts.map((cohort) => (
            <div key={cohort.cohort_id} className="ma-cell-flex" style={{ justifyContent: "space-between", flexWrap: "wrap", padding: "10px 0", borderBottom: "1px solid var(--line)" }}>
              <button type="button" className="ma-link ma-link--plain" onClick={() => onSelect(selected === cohort.cohort_id ? null : cohort.cohort_id)}>
                <span className="ma-cell-main">
                  #{cohort.cohort_number} {cohort.title ?? ""}
                </span>
                <span className="ma-cell-sub">
                  <CohortStatusBadge cohort={cohort} />
                  {cohort.on_page ? <> <Badge def={{ label: { ar: "معروضة في الصفحة", en: "On the page" }, tone: "info" }} /></> : null}
                  {" · "}
                  {cohort.price_usd != null ? <><bdi className="ma-num">${Number(cohort.price_usd)}</bdi>{" · "}</> : null}
                  {cohort.dates_confirmed ? null : `${t("متوقع", "expected")} `}
                  {formatDateTime(cohort.starts_at)} → {formatDateTime(cohort.ends_at)}
                  {" · "}
                  {t("مقاعد", "seats")} {cohort.seats_taken}/{cohort.seat_capacity ?? t("بلا حد", "no limit")}
                  {cohort.lms_reference_id ? ` · LMS ${cohort.lms_reference_id}` : ""}
                </span>
                <EnrollmentDates cohort={cohort} />
              </button>
              <span className="ma-cell-flex" style={{ gap: 6, flexWrap: "wrap", marginInlineStart: "auto" }}>
                {can("liveDiplomas.update") ? <Button sm href={cohortStudioHref(productRef, cohort.cohort_id)} label={t("صفحة الدفعة", "Cohort page")} /> : null}
                <EnrollmentActions
                  slug={slug}
                  cohort={cohort}
                  published={published}
                  waiting={waiting}
                  onEdit={() => onSelect(cohort.cohort_id)}
                />
                {/* The server deletes unused drafts only. */}
                {cohort.status === "draft" && cohort.seats_taken === 0 ? <Button sm kind="danger" label={t("حذف", "Delete")} onClick={() => setDeleting(cohort)} /> : null}
              </span>
            </div>
          ))}
        </div>
      )}

      <ConfirmModal
        open={deleting !== null}
        onOpenChange={(next) => !next && setDeleting(null)}
        title={t("حذف هذه الدفعة؟", "Delete this cohort?")}
        message={deleting ? `#${deleting.cohort_number} ${deleting.title ?? deleting.page_title ?? ""}` : ""}
        description={t("تُحذف مواعيدها وصفحتها وسعرها وملفاتها نهائيًا.", "Its dates, page, price and files are deleted for good.")}
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.cohort_id)}
      />

      <Card title={t("إضافة دفعة", "Add a cohort")} className="ma-section-gap">
        <div className="ma-grid-2">
          <Field id="c-num" label={t("الرقم", "Number")} value={draft.number} onChange={(v) => setDraft((d) => ({ ...d, number: v }))} />
          <Field id="c-weeks" label={t("عدد الأسابيع", "Weeks")} value={draft.weeks} onChange={(v) => setDraft((d) => ({ ...d, weeks: v }))} />
          <Field id="c-seats" type="number" label={t("المقاعد", "Seats")} hint={t("اتركه فارغًا لعدم تحديد عدد المقاعد.", "Leave empty for no seat limit.")} value={draft.seats} onChange={(v) => setDraft((d) => ({ ...d, seats: v }))} />
          <Field id="c-starts" type="datetime-local" label={draft.undated ? t("يبدأ (متوقع)", "Starts (expected)") : t("يبدأ", "Starts")} value={draft.starts} onChange={(v) => setDraft((d) => ({ ...d, starts: v }))} />
          <Field id="c-ends" type="datetime-local" label={draft.undated ? t("ينتهي (متوقع)", "Ends (expected)") : t("ينتهي", "Ends")} value={draft.ends} onChange={(v) => setDraft((d) => ({ ...d, ends: v }))} />
          <Field id="c-opens" type="datetime-local" label={t("يفتح التسجيل", "Registration opens")} hint={t("اختياري: يفتح التسجيل تلقائيًا ويصل بريد لقائمة الانتظار.", "Optional: opens by itself and e-mails the waitlist.")} value={draft.opens} onChange={(v) => setDraft((d) => ({ ...d, opens: v }))} />
          <Field id="c-closes" type="datetime-local" label={t("يغلق التسجيل", "Registration closes")} hint={`${t("اختياري. الأوقات بتوقيت جهازك", "Optional. Times are in your device's time zone")} (${deviceZone()})`} value={draft.closes} onChange={(v) => setDraft((d) => ({ ...d, closes: v }))} />
          <div>
            <ToggleField id="c-undated" label={t("المواعيد لم تُعتمد بعد", "Dates not approved yet")} checked={draft.undated} onChange={(v) => setDraft((d) => ({ ...d, undated: v }))} />
            <p className="ma-cell-sub">{t("لا يرى العملاء أي موعد. تعرض الصفحة أن المقاعد محدودة، مع حجز المقعد الآن (برقم واتساب) أو طلب تذكير قبل الدورة. اكتب مواعيد تقريبية للفريق فقط، ثم أوقف هذا الخيار عند اعتمادها.", "Customers see no dates. The page says seats are limited and offers to book now (with a WhatsApp number) or ask for a reminder. Enter expected dates for the team only, and turn this off once they are approved.")}</p>
          </div>
          <LmsCourseField id="c-lms" slug={slug} startsAt={draft.starts ? toIso(draft.starts) : undefined} value={draft.lms} onChange={(v) => setDraft((d) => ({ ...d, lms: v }))} />
        </div>
        <Button
          kind="primary"
          label={t("إضافة دفعة", "Add cohort")}
          disabled={create.isPending || !draft.starts || !draft.ends || !isLmsId(draft.lms)}
          onClick={() => create.mutate()}
        />
      </Card>
    </Card>
  );
}

function CohortDetail({ slug, cohortId }: { slug: string; cohortId: string }) {
  const t = useT();
  const queryClient = useQueryClient();
  const students = useQuery(liveDiplomaQueries.cohortStudents(slug, cohortId));
  const [session, setSession] = useState({ slot: "1", title: "", starts: "", ends: "", url: "" });

  const createSession = useMutation({
    mutationFn: () => {
      const body: SessionWrite = {
        slot_number: Number(session.slot || 1),
        title: session.title || t("جلسة", "Session"),
        starts_at: toIso(session.starts),
        ends_at: toIso(session.ends),
        meeting_url: session.url || null,
      };
      return createCohortSession(slug, cohortId, body);
    },
    onSuccess: () => {
      setSession({ slot: "1", title: "", starts: "", ends: "", url: "" });
      queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.cohorts(slug) });
    },
  });

  const removeSession = useMutation({
    mutationFn: (sessionId: string) => deleteCohortSession(slug, cohortId, sessionId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.cohorts(slug) }),
  });

  const columns: Column<CohortStudent>[] = [
    { key: "name", header: t("الطالب", "Student"), cell: (row) => row.full_name ?? row.email },
    { key: "email", header: t("البريد", "Email"), cell: (row) => row.email },
    { key: "whatsapp", header: t("واتساب", "WhatsApp"), cell: (row) => (row.whatsapp ? <a dir="ltr" href={`https://wa.me/${row.whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer">{row.whatsapp}</a> : "—") },
    { key: "qty", header: t("العدد", "Qty"), align: "end", cell: (row) => <span className="ma-num">{row.quantity}</span> },
    { key: "status", header: t("الحالة", "Status"), cell: (row) => row.order_status },
    { key: "date", header: t("التاريخ", "Date"), cell: (row) => formatDateTime(row.placed_at ?? null) },
  ];

  const cohort = useQuery({ ...liveDiplomaQueries.cohorts(slug), enabled: true }).data?.find((c) => c.cohort_id === cohortId);

  return (
    <Card title={t(`الدفعة #${cohort?.cohort_number ?? ""}`, `Cohort #${cohort?.cohort_number ?? ""}`)}>
      {cohort ? <CohortEditor key={`${cohort.cohort_id}:${cohort.starts_at}:${cohort.seat_capacity}:${cohort.status}:${cohort.enrollment_closes_at}:${cohort.lms_reference_id}:${cohort.dates_confirmed}`} slug={slug} cohort={cohort} /> : null}
      <ErrorAlert error={createSession.error || removeSession.error} title={t("تعذّر تحديث الجلسات", "Couldn't update sessions")} />

      <Card title={t("الجلسات", "Sessions")}>
        {(cohort?.sessions ?? []).length === 0 ? (
          <Empty text={t("لا جلسات.", "No sessions.")} />
        ) : (
          <div className="ma-stack">
            {(cohort?.sessions ?? []).map((item) => (
              <div key={item.session_id} className="ma-cell-flex" style={{ justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
                <span>
                  <span className="ma-cell-main">
                    #{item.slot_number} {item.title}
                  </span>
                  <span className="ma-cell-sub">
                    {formatDateTime(item.starts_at)} → {formatDateTime(item.ends_at)}
                  </span>
                </span>
                <Button sm kind="danger" label={t("حذف", "Delete")} onClick={() => removeSession.mutate(item.session_id)} />
              </div>
            ))}
          </div>
        )}
        <div className="ma-grid-2" style={{ marginTop: 12 }}>
          <Field id="s-slot" label={t("الرقم", "Slot")} value={session.slot} onChange={(v) => setSession((s) => ({ ...s, slot: v }))} />
          <Field id="s-title" label={t("العنوان", "Title")} value={session.title} onChange={(v) => setSession((s) => ({ ...s, title: v }))} />
          <Field id="s-starts" type="datetime-local" label={t("يبدأ", "Starts")} value={session.starts} onChange={(v) => setSession((s) => ({ ...s, starts: v }))} />
          <Field id="s-ends" type="datetime-local" label={t("ينتهي", "Ends")} value={session.ends} onChange={(v) => setSession((s) => ({ ...s, ends: v }))} />
          <Field id="s-url" label={t("رابط الاجتماع", "Meeting URL")} value={session.url} onChange={(v) => setSession((s) => ({ ...s, url: v }))} />
        </div>
        <Button kind="primary" label={t("إضافة جلسة", "Add session")} disabled={createSession.isPending || !session.starts || !session.ends} onClick={() => createSession.mutate()} />
      </Card>

      <Card title={t("الطلاب", "Students")} className="ma-section-gap" actions={<CohortMessageButton cohortId={cohortId} disabled={!students.data?.length} />}>
        {students.isLoading ? <Loading /> : <DataTable rows={students.data ?? []} columns={columns} empty={t("لا طلاب.", "No students.")} />}
      </Card>
    </Card>
  );
}

/** Edit a cohort's number, title, dates, enrollment deadline, seats and status. */
function CohortEditor({ slug, cohort }: { slug: string; cohort: Cohort }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    number: String(cohort.cohort_number),
    title: cohort.title ?? "",
    starts: toLocalInput(cohort.starts_at),
    ends: toLocalInput(cohort.ends_at),
    closes: toLocalInput(cohort.enrollment_closes_at),
    weeks: String(cohort.weeks_count),
    seats: cohort.seat_capacity == null ? "" : String(cohort.seat_capacity),
    lms: cohort.lms_reference_id ?? "",
    undated: !cohort.dates_confirmed,
    status: cohort.status as CohortWrite["status"],
  });
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const save = useMutation({
    mutationFn: () =>
      updateCohort(slug, cohort.cohort_id, {
        cohort_number: Number(form.number),
        title: form.title.trim() || null,
        status: form.status,
        starts_at: toIso(form.starts),
        ends_at: toIso(form.ends),
        dates_confirmed: !form.undated,
        enrollment_closes_at: form.closes ? toIso(form.closes) : null,
        timezone_name: cohort.timezone_name,
        weeks_count: Number(form.weeks || 1),
        seat_capacity: toCapacity(form.seats),
        lms_reference_id: form.lms.trim() || null,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.lmsCourses(slug) });
      queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.cohorts(slug) });
      queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.detail(slug) });
    },
  });

  return (
    <Card title={t("بيانات الدفعة", "Cohort details")}>
      <ErrorAlert error={save.error} title={t("تعذّر حفظ الدفعة", "Couldn't save the cohort")} />
      <div className="ma-grid-2">
        <Field id="e-num" type="number" label={t("رقم الدفعة", "Cohort number")} value={form.number} onChange={(v) => set({ number: v })} />
        <Field id="e-title" label={t("العنوان", "Title")} value={form.title} onChange={(v) => set({ title: v })} />
        <Field id="e-starts" type="datetime-local" label={form.undated ? t("يبدأ (متوقع)", "Starts (expected)") : t("يبدأ", "Starts")} value={form.starts} onChange={(v) => set({ starts: v })} />
        <Field id="e-ends" type="datetime-local" label={form.undated ? t("ينتهي (متوقع)", "Ends (expected)") : t("ينتهي", "Ends")} value={form.ends} onChange={(v) => set({ ends: v })} />
        <Field id="e-closes" type="datetime-local" label={t("يغلق التسجيل", "Enrollment closes")} hint={t("اختياري", "Optional")} value={form.closes} onChange={(v) => set({ closes: v })} />
        <Field id="e-weeks" type="number" label={t("عدد الأسابيع", "Weeks")} value={form.weeks} onChange={(v) => set({ weeks: v })} />
        <Field id="e-seats" type="number" label={t("المقاعد", "Seats")} hint={t("اتركه فارغًا لعدم تحديد عدد المقاعد.", "Leave empty for no seat limit.")} value={form.seats} onChange={(v) => set({ seats: v })} />
        <Field
          id="e-status"
          label={t("الحالة", "Status")}
          value={form.status}
          onChange={(v) => set({ status: v as CohortWrite["status"] })}
          options={[
            ["draft", t("مسودة", "Draft")],
            ["open", t("مفتوحة", "Open")],
            ["closed", t("مغلقة", "Closed")],
            ["ended", t("انتهت", "Ended")],
          ]}
        />
        <div>
          <ToggleField id="e-undated" label={t("المواعيد لم تُعتمد بعد", "Dates not approved yet")} checked={form.undated} onChange={(v) => set({ undated: v })} />
          <p className="ma-cell-sub">{t("لا يرى العملاء أي موعد. تعرض الصفحة أن المقاعد محدودة، مع حجز المقعد الآن (برقم واتساب) أو طلب تذكير قبل الدورة. اكتب مواعيد تقريبية للفريق فقط، ثم أوقف هذا الخيار عند اعتمادها.", "Customers see no dates. The page says seats are limited and offers to book now (with a WhatsApp number) or ask for a reminder. Enter expected dates for the team only, and turn this off once they are approved.")}</p>
        </div>
        <LmsCourseField id="e-lms" slug={slug} cohortId={cohort.cohort_id} startsAt={form.starts ? toIso(form.starts) : undefined} value={form.lms} onChange={(v) => set({ lms: v })} />
      </div>
      <Button kind="primary" label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ الدفعة", "Save cohort")} disabled={save.isPending || !form.starts || !form.ends || !form.number || !isLmsId(form.lms)} onClick={() => save.mutate()} />
      {save.isSuccess ? <Alert kind="success" title={t("تم حفظ الدفعة.", "Cohort saved.")} /> : null}
    </Card>
  );
}

function WaitlistCard({
  slug,
  rows,
  cohorts,
  loading,
}: {
  slug: string;
  rows: WaitlistRow[];
  /** The open ones: only those can be announced. */
  cohorts: Cohort[];
  loading: boolean;
}) {
  const t = useT();
  const queryClient = useQueryClient();

  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "waiting" | "cancelled" }) => updateWaitlistEntry(slug, id, status),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.waitlist(slug) }),
  });

  const [notifyCohort, setNotifyCohort] = useState("");
  const notify = useMutation({
    mutationFn: () => notifyWaitlist(slug, notifyCohort),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.waitlist(slug) }),
  });

  const columns: Column<WaitlistRow>[] = useMemo(
    () => [
      { key: "name", header: t("الاسم", "Name"), cell: (row) => row.full_name ?? row.email ?? row.customer_id.slice(0, 8) },
      { key: "email", header: t("البريد", "Email"), cell: (row) => row.email ?? "—" },
      { key: "status", header: t("الحالة", "Status"), cell: (row) => <Badge def={{ label: { ar: row.status, en: row.status } }} /> },
      { key: "joined", header: t("التاريخ", "Joined"), cell: (row) => formatDateTime(row.joined_at) },
      {
        key: "actions",
        header: "",
        align: "end",
        cell: (row) => (
          <span className="ma-cell-flex" style={{ gap: 6 }}>
            {row.status !== "cancelled" ? (
              <Button sm label={t("إلغاء", "Cancel")} onClick={() => setStatus.mutate({ id: row.waitlist_id, status: "cancelled" })} />
            ) : (
              <Button sm label={t("إعادة", "Restore")} onClick={() => setStatus.mutate({ id: row.waitlist_id, status: "waiting" })} />
            )}
          </span>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, slug],
  );

  return (
    <Card title={t("قائمة الانتظار", "Waitlist")}>
      <ErrorAlert error={setStatus.error || notify.error} title={t("تعذّر تحديث قائمة الانتظار", "Couldn't update the waitlist")} />
      {loading ? <Loading /> : <DataTable rows={rows} columns={columns} empty={t("قائمة الانتظار فارغة.", "The waitlist is empty.")} />}

      {cohorts.length > 0 ? (
        <div style={{ marginTop: 12, display: "flex", gap: 8, alignItems: "flex-end" }}>
          <div style={{ minWidth: 220 }}>
            <Field
              id="w-notify"
              label={t("إشعار قائمة الانتظار لدفعة مفتوحة", "Notify the waitlist for an open cohort")}
              value={notifyCohort}
              onChange={setNotifyCohort}
              options={[["", t("اختر…", "Choose…")], ...cohorts.map((c): [string, string] => [c.cohort_id, `#${c.cohort_number} ${c.title ?? ""}`.trim()])] as [string, string][]}
            />
          </div>
          <Button label={t("إشعار", "Notify")} disabled={!notifyCohort || notify.isPending} onClick={() => notify.mutate()} />
        </div>
      ) : null}
      {notify.data ? (
        <Alert
          kind={notify.data.disabled ? "warning" : "success"}
          title={
            notify.data.disabled
              ? t("البريد متوقف على هذا الخادم، ولم يُرسل شيء.", "E-mail is off on this server; nothing was sent.")
              : notify.data.sent + notify.data.pending === 0
                ? t("كل من في القائمة وصلهم البريد من قبل.", "Everyone on the list was already e-mailed.")
                : t(`أُرسل: ${notify.data.sent} · في الانتظار: ${notify.data.pending}`, `Sent: ${notify.data.sent} · still sending: ${notify.data.pending}`)
          }
        />
      ) : null}
    </Card>
  );
}
