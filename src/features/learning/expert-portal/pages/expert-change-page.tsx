import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router-dom";

import { approveExpertChange, expertChangesKeys, expertChangesQueries, rejectExpertChange, type ExpertChangeDetail } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { studioHref } from "@/lib/refs";
import { AppLink } from "@/components/ui/app-link";
import { Alert, Badge, Button, Card, Dl, Empty, ErrorAlert, Field, Loading, PageHead } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";

import { structuralDiff } from "../../labs/ai-model";
import { DiffList } from "../../labs/pages/change-request-page";
import { ACTOR_BADGE, CHANGE_STATUS, PROFILE_FIELDS, SERVICE_FIELDS, TARGET_LABEL, blocksToLines, documentBlocks } from "../model";

type Json = Record<string, unknown>;

function show(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  return typeof value === "string" ? value : JSON.stringify(value);
}

function isImage(field: string) {
  return field === "avatar_url" || field === "cover_url";
}

/** Field by field: what is live now, what the expert proposes. Only changed fields (all of them for a new record). */
function FieldChanges({ base, payload, fields = PROFILE_FIELDS }: { base: Json; payload: Json; fields?: [string, { ar: string; en: string }][] }) {
  const t = useT();
  const rows = fields.filter(([field]) => field in payload && show(payload[field]) !== show(base[field]));
  if (!rows.length) return <Empty text={t("لا فروق عن الحالي.", "No differences from what is live.")} />;
  return (
    <div className="ma-table-wrap">
      <table className="ma-table">
        <thead>
          <tr>
            <th scope="col">{t("الحقل", "Field")}</th>
            <th scope="col">{t("الحالي على الموقع", "Live now")}</th>
            <th scope="col">{t("المقترح", "Proposed")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([field, label]) => (
            <tr key={field}>
              <th scope="row">{t(label.ar, label.en)}</th>
              {[base[field], payload[field]].map((value, index) => (
                <td key={index} style={{ whiteSpace: "pre-wrap", verticalAlign: "top" }}>
                  {isImage(field) && typeof value === "string" && value ? (
                    <img src={value} alt="" style={{ maxInlineSize: 160, maxBlockSize: 120, borderRadius: 8, objectFit: "cover" }} />
                  ) : (
                    <bdi>{show(value)}</bdi>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The proposed document as reading text, for page and blog drafts. */
function ReadingText({ blocks }: { blocks: unknown[] }) {
  const t = useT();
  const lines = blocksToLines(blocks);
  if (!lines.length) return <Empty text={t("المستند فارغ.", "The document is empty.")} />;
  return (
    <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.9, maxBlockSize: "32rem", overflow: "auto" }}>
      {lines.map((line, index) => (
        <p key={index} style={{ margin: "0 0 .4em", fontWeight: line.startsWith("# ") ? 700 : undefined }}>
          <bdi>{line.replace(/^(\s*)# /, "$1")}</bdi>
        </p>
      ))}
    </div>
  );
}

function ContentCards({ request }: { request: ExpertChangeDetail }) {
  const t = useT();
  const payload = (request.payload ?? {}) as Json;
  const base = (request.base ?? {}) as Json;
  const diff = useMemo(() => structuralDiff(request.base ?? undefined, request.payload), [request.base, request.payload]);

  if (request.target_type === "profile") {
    return (
      <Card title={t("التعديلات المقترحة", "Proposed changes")}>
        <FieldChanges base={base} payload={payload} />
      </Card>
    );
  }
  if (request.target_type === "consultation_service") {
    return (
      <Card title={request.target_id ? t("التعديلات المقترحة على الاستشارة", "Proposed changes to the consultation") : t("استشارة جديدة مقترحة", "Proposed new consultation")}>
        <FieldChanges base={base} payload={payload} fields={SERVICE_FIELDS} />
        <p className="ma-help">
          {request.target_id
            ? t("عند الاعتماد يتغير المعروض للعملاء؛ السعر الجديد يسري على الحجوزات الجديدة فقط. حالة الإيقاف لا تتغير.", "Approving updates what customers see; a new price applies to new bookings only. Paused stays paused.")
            : t("عند الاعتماد تُنشأ الاستشارة وتصبح متاحة للحجز فورًا بمواعيد الخبير.", "Approving creates the consultation, bookable at once with the expert's slots.")}
        </p>
      </Card>
    );
  }
  if (request.target_type === "coupon") {
    const titles = (payload.product_titles ?? {}) as Record<string, string | null>;
    const productIds = Array.isArray(payload.product_ids) ? (payload.product_ids as string[]) : [];
    const value = String(payload.value ?? "");
    const day = (iso: unknown) => (typeof iso === "string" && iso ? formatDateTime(iso) : "—");
    return (
      <Card title={t("كوبون مطلوب", "Requested coupon")}>
        <Dl
          rows={[
            [t("الكود", "Code"), <bdi key="code" dir="ltr" style={{ fontFamily: "monospace", fontWeight: 700, letterSpacing: ".05em" }}>{show(payload.code)}</bdi>],
            [t("الخصم", "Discount"), payload.kind === "percent" ? `${value}%` : `$${value}`],
            [
              t("الدورات", "Courses"),
              <ul key="products" style={{ margin: 0, paddingInlineStart: "1.1em" }}>
                {productIds.map((id) => (
                  <li key={id}>
                    <AppLink to={studioHref(`b2c:${id}`)}>
                      <bdi>{titles[id] || id}</bdi>
                    </AppLink>
                  </li>
                ))}
              </ul>,
            ],
            [t("الاستخدامات الكلية", "Total uses"), payload.usage_limit ? String(payload.usage_limit) : t("بلا حد", "Unlimited")],
            [t("لكل عميل", "Per customer"), payload.per_customer_limit ? String(payload.per_customer_limit) : t("بلا حد", "Unlimited")],
            [t("يبدأ", "Starts"), day(payload.starts_at)],
            [t("ينتهي", "Ends"), day(payload.ends_at)],
            [t("ملاحظة الخبير", "Expert's note"), <bdi key="note">{show(payload.note)}</bdi>],
          ]}
        />
        <p className="ma-help">
          {t(
            "عند الاعتماد يُنشأ الكوبون فعّالًا على هذه الدورات فقط (المصدر: خبير)، ويظهر في الكوبونات. يمكن للخبير إيقافه، وتعديله يكون بطلب جديد.",
            "Approving creates the coupon, active on these courses only (source: expert), listed under Coupons. The expert can stop it; changes need a new request.",
          )}
        </p>
      </Card>
    );
  }
  const isBlog = request.target_type === "blog_post";
  const isProductPage = request.target_type === "product_page";
  const document = (isBlog || isProductPage ? payload.document : payload) as Json | undefined;
  const meta = (isBlog || isProductPage ? (document?.meta as Json | undefined) : undefined) ?? {};
  const cover = (meta.cover as { url?: string } | undefined)?.url;
  const banner = meta.banner as { url?: string; headline?: string } | null | undefined;
  return (
    <>
      {isProductPage ? (
        <Card
          title={t("بيانات صفحة الاستشارة", "Consultation page details")}
          actions={request.target_id ? <Button sm kind="ghost" icon="link" href={studioHref(`b2c:${request.target_id}`)} label={t("الصفحة في الاستوديو", "Open in Studio")} /> : undefined}
        >
          {cover ? <img src={cover} alt="" style={{ maxInlineSize: "100%", maxBlockSize: 220, borderRadius: 12, objectFit: "cover", marginBlockEnd: 12 }} /> : null}
          <Dl
            rows={[
              [t("العنوان", "Title"), <bdi key="title">{show(meta.title)}</bdi>],
              [t("الملخص", "Summary"), <bdi key="summary">{show(meta.summary)}</bdi>],
              [t("البانر", "Banner"), banner?.url ? <span key="banner"><img src={banner.url} alt="" style={{ maxInlineSize: 200, maxBlockSize: 90, borderRadius: 8, objectFit: "cover", display: "block" }} /><bdi>{show(banner.headline)}</bdi></span> : "—"],
              [t("فيديو تعريفي", "Intro video"), <bdi key="video">{show(meta.intro_video_id)}</bdi>],
            ]}
          />
          <p className="ma-help">{t("عند الاعتماد تُحفظ الصفحة وتُنشر على المتجر كما لو نشرتها من الاستوديو.", "Approving saves and publishes this page on the storefront, as publishing from the Studio would.")}</p>
        </Card>
      ) : null}
      {isBlog ? (
        <Card title={t("بيانات المقال", "Post details")}>
          {cover ? <img src={cover} alt="" style={{ maxInlineSize: "100%", maxBlockSize: 220, borderRadius: 12, objectFit: "cover", marginBlockEnd: 12 }} /> : null}
          <Dl
            rows={[
              [t("العنوان", "Title"), <bdi key="title">{show(meta.title)}</bdi>],
              [t("الملخص", "Summary"), <bdi key="summary">{show(meta.summary)}</bdi>],
              [t("الوسوم", "Tags"), show(Array.isArray(meta.tags) && meta.tags.length ? (meta.tags as string[]).join("، ") : null)],
              [t("عنوان SEO", "SEO title"), <bdi key="seo-title">{show(payload.seo_title)}</bdi>],
              [t("وصف SEO", "SEO description"), <bdi key="seo-desc">{show(payload.seo_description)}</bdi>],
              [t("التصنيفات", "Categories"), <span key="cats" className="ma-num">{Array.isArray(payload.category_ids) ? payload.category_ids.length : 0}</span>],
            ]}
          />
        </Card>
      ) : null}
      <Card title={t("النص المقترح", "Proposed text")}>
        <ReadingText blocks={documentBlocks(document)} />
      </Card>
      {request.target_id ? (
        <Card title={t("الفروق التقنية عن نقطة البداية", "Structural changes since the starting point")}>
          {diff.length ? <DiffList title={t(`${diff.length} تغيير`, `${diff.length} change(s)`)} entries={diff} /> : <Empty text={t("لا فروق.", "No differences.")} />}
        </Card>
      ) : null}
    </>
  );
}

/** Trainers → Expert drafts → one draft: read it, then approve (applies it) or send it back. */
export function ExpertChangePage() {
  const t = useT();
  const { changeRequestId = "" } = useParams();
  const queryClient = useQueryClient();
  const canReview = can("experts.review");
  const query = useQuery(expertChangesQueries.detail(changeRequestId));
  const [approving, setApproving] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");

  const refresh = () => void queryClient.invalidateQueries({ queryKey: expertChangesKeys.all });
  const approve = useMutation({
    mutationFn: () => approveExpertChange(changeRequestId, note.trim() || null),
    onSuccess: () => {
      setApproving(false);
      setNote("");
      toast.success(t("اعتُمد وطُبّق على الموقع؛ أُبلغ الخبير", "Approved and applied; the expert was told"));
      refresh();
    },
    onError: () => refresh(),
  });
  const reject = useMutation({
    mutationFn: () => rejectExpertChange(changeRequestId, note.trim()),
    onSuccess: () => {
      setRejecting(false);
      setNote("");
      toast.success(t("أُعيد للخبير مع ملاحظتك", "Sent back with your note"));
      refresh();
    },
  });

  if (query.isLoading) return <Loading />;
  if (query.error || !query.data) return <ErrorAlert error={query.error ?? { message: "Not found" }} />;
  const request = query.data;
  const pending = request.status === "submitted";
  const target = TARGET_LABEL[request.target_type];
  const targetText = target ? t(target.ar, target.en) : request.target_type;

  return (
    <>
      <PageHead
        back={{ href: "/learning/expert-changes", label: t("مسودات الخبراء", "Expert drafts") }}
        title={<bdi>{request.title}</bdi>}
        status={<Badge def={CHANGE_STATUS[request.status]} />}
        sub={`${targetText} · ${request.expert_name}`}
        actions={
          pending && canReview ? (
            <span className="ma-cell-flex" style={{ gap: 6, flexWrap: "wrap" }}>
              <Button sm kind="ghost" label={t("إعادة للخبير", "Send back")} onClick={() => setRejecting(true)} />
              <Button sm kind="primary" icon="check" label={t("اعتماد وتطبيق", "Approve & apply")} disabled={request.live_changed} onClick={() => setApproving(true)} />
            </span>
          ) : null
        }
      />

      {pending && request.live_changed ? (
        <Alert kind="warning" title={t("تغيّر المحتوى الحالي منذ أن بدأ الخبير", "The live content changed since the expert started")}>
          {t(
            "الاعتماد الآن سيكتب فوق تعديل أحدث، لذلك لا يمكن تطبيقه. أعِده للخبير ليبدأ من النسخة الحالية.",
            "Approving now would overwrite a newer edit, so it cannot be applied. Send it back so the expert starts from the current version.",
          )}
        </Alert>
      ) : null}
      {request.status === "stale" ? (
        <Alert kind="warning" title={t("الطلب قديم", "This request is stale")}>
          {t("تغيّر الأصل قبل الاعتماد. على الخبير بدء مسودة جديدة.", "The live content changed before approval. The expert must start a new draft.")}
        </Alert>
      ) : null}
      {approve.error ? <ErrorAlert error={approve.error} /> : null}

      <Card title={t("الطلب", "Request")}>
        {request.summary ? <p style={{ whiteSpace: "pre-wrap", marginBlockStart: 0 }}>{request.summary}</p> : null}
        <Dl
          rows={[
            [t("الخبير", "Expert"), <AppLink key="expert" className="ma-link" to={`/learning/instructors/${request.instructor_id}`}><bdi>{request.expert_name}</bdi></AppLink>],
            [t("النوع", "Type"), `${targetText}${request.target_id ? "" : ` · ${t("جديد", "new")}`}`],
            [t("كتبها", "Written by"), <Badge key="by" def={ACTOR_BADGE[request.actor_type]} />],
            [t("أُرسل", "Submitted"), request.submitted_at ? formatDateTime(request.submitted_at) : "—"],
            [t("المراجعة", "Revision"), <span key="rev" className="ma-num">{request.revision}</span>],
            ...(request.decided_at
              ? [[t("القرار", "Decision"), (
                  <span key="decision">
                    {formatDateTime(request.decided_at)}
                    {request.decision_note ? <div className="ma-help" style={{ whiteSpace: "pre-wrap" }}>{request.decision_note}</div> : null}
                  </span>
                )] as [string, ReactNode]]
              : []),
          ]}
        />
      </Card>

      <ContentCards request={request} />

      <Modal
        open={approving}
        onOpenChange={setApproving}
        title={t("اعتماد وتطبيق", "Approve & apply")}
        description={t(
          "يُطبَّق المحتوى المعروض هنا كما هو على الموقع باسمك (المقالات تُنشر فورًا)، ويصل الخبير بريد بالقرار.",
          "Applies exactly what is shown here to the site as you (posts are published at once), and emails the expert.",
        )}
        footer={
          <>
            <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={() => setApproving(false)} />
            <Button kind="primary" label={approve.isPending ? t("جارٍ التطبيق…", "Applying…") : t("اعتماد وتطبيق", "Approve & apply")} disabled={approve.isPending} onClick={() => approve.mutate()} />
          </>
        }
      >
        <Field id="approve-note" type="textarea" rows={3} label={t("ملاحظة للخبير (اختياري)", "Note to the expert (optional)")} value={note} onChange={setNote} />
        {approve.error ? <ErrorAlert error={approve.error} /> : null}
      </Modal>

      <Modal
        open={rejecting}
        onOpenChange={setRejecting}
        title={t("إعادة للخبير", "Send back")}
        description={t(
          "اكتب ما يجب تغييره. يقرأ الخبير ومساعده الذكي هذه الملاحظة قبل التعديل وإعادة الإرسال.",
          "Say what must change. The expert and their AI helper read this note before revising and sending again.",
        )}
        footer={
          <>
            <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={() => setRejecting(false)} />
            <Button kind="primary" label={reject.isPending ? t("جارٍ الإرسال…", "Sending…") : t("إعادة للخبير", "Send back")} disabled={reject.isPending || !note.trim()} onClick={() => reject.mutate()} />
          </>
        }
      >
        <Field id="reject-note" type="textarea" rows={4} required label={t("ما الذي يجب تغييره؟", "What must change?")} value={note} onChange={setNote} />
        {reject.error ? <ErrorAlert error={reject.error} /> : null}
      </Modal>
    </>
  );
}

export default ExpertChangePage;
