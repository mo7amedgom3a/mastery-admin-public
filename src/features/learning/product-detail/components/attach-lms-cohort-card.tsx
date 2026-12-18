import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Card, ErrorAlert, Field } from "@/components/ui/kit";
import { toast } from "@/components/ui/toast";
import { useT } from "@/lib/i18n";
import {
  attachLmsCohort,
  listProducts,
  liveDiplomaKeys,
  productKeys,
  type AttachLmsCohortResult,
} from "@/lib/api";

/** Numbered B2C slugs carry the LMS course id: `diploma-401` → `401`. */
const lmsIdOfSlug = (slug: string | null | undefined): string | null => /^(?:course|diploma)-(\d+)$/.exec(slug ?? "")?.[1] ?? null;

/**
 * Fold an LMS live cohort into this live diploma. The LMS lists each live cohort as its own course, and the
 * import turned each into a recorded diploma (`diploma-N`). Attaching links or creates the matching cohort,
 * archives that product and redirects its URL here. Preview first; nothing changes until "Attach".
 */
export function AttachLmsCohortCard({ slug }: { slug: string }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [lmsId, setLmsId] = useState("");
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [preview, setPreview] = useState<AttachLmsCohortResult | null>(null);

  // Diplomas the type review flags as live cohorts: the likely candidates.
  const candidates = useQuery({
    queryKey: [...productKeys.all, "live-cohort-candidates"],
    queryFn: () => listProducts({ product_type: "diploma", source: "b2c", type_review: true, limit: 100 }),
  });
  const flagged = (candidates.data?.items ?? []).filter((item) => item.type_review === "live_cohort" && lmsIdOfSlug(item.slug));

  const run = useMutation({
    mutationFn: (dryRun: boolean) =>
      attachLmsCohort(slug, { lms_course_id: lmsId.trim(), source_product_id: sourceId, dry_run: dryRun }),
    onSuccess: (result) => {
      if (!result.applied) {
        setPreview(result);
        return;
      }
      setPreview(null);
      setLmsId("");
      setSourceId(null);
      queryClient.invalidateQueries({ queryKey: liveDiplomaKeys.cohorts(slug) });
      queryClient.invalidateQueries({ queryKey: productKeys.all });
      toast.success(
        t(`أُضيفت الدفعة ${result.cohort_number ?? ""}`, `Cohort ${result.cohort_number ?? ""} attached`),
      );
    },
  });

  const actionLabel = (action: string) =>
    ({
      created: t("ستُنشأ دفعة جديدة", "A new cohort will be created"),
      linked: t("ستُربط بدفعة موجودة بنفس التاريخ", "It will link to an existing cohort with the same dates"),
      already: t("مرتبطة بالفعل", "Already attached"),
      no_dates: t("لا تواريخ في LMS: يُؤرشف المنتج ويُحوَّل فقط", "No LMS dates: the product is only archived and redirected"),
    })[action] ?? action;

  return (
    <Card title={t("ضم دفعة من LMS", "Attach an LMS cohort")} className="ma-section-gap">
      <p className="ma-cell-sub">
        {t(
          "كل دفعة مباشرة في LMS مسجلة كدورة مستقلة، فاستُوردت كدبلوم مسجل. ضمّها هنا لتصبح دفعة لهذا الدبلوم، ويُؤرشف الدبلوم القديم ويُحوَّل رابطه.",
          "The LMS lists each live cohort as its own course, so it was imported as a recorded diploma. Attach it here to make it a cohort of this diploma; the old diploma is archived and its URL redirects here.",
        )}
      </p>
      <ErrorAlert error={run.error} title={t("تعذّر ضم الدفعة", "Couldn't attach the cohort")} />
      {flagged.length ? (
        <div className="ma-cell-flex" style={{ flexWrap: "wrap", gap: 6, marginBlockEnd: 8 }} data-testid="attach-lms-candidates">
          {flagged.map((item) => (
            <Button
              key={item.product_id ?? item.slug}
              sm
              kind={sourceId === item.product_id ? "secondary" : "soft"}
              label={`${item.title ?? item.slug} (${lmsIdOfSlug(item.slug)})`}
              onClick={() => {
                setLmsId(lmsIdOfSlug(item.slug) ?? "");
                setSourceId(item.product_id ?? null);
                setPreview(null);
              }}
            />
          ))}
        </div>
      ) : null}
      <div className="ma-grid-2">
        <Field
          id="attach-lms-id"
          label={t("رقم الدورة في LMS", "LMS course id")}
          value={lmsId}
          onChange={(value) => {
            setLmsId(value);
            setSourceId(null);
            setPreview(null);
          }}
        />
      </div>
      {preview ? (
        <div className="ma-stack" data-testid="attach-lms-preview" style={{ marginBlock: 8 }}>
          <strong>
            {preview.lms_title ?? preview.lms_reference_id}
            {preview.cohort_number != null ? ` → #${preview.cohort_number}` : ""}
            {preview.cohort_status ? ` (${preview.cohort_status})` : ""}
          </strong>
          <span className="ma-cell-sub">
            {actionLabel(preview.action)}
            {preview.source_slug
              ? ` · ${t(`يُؤرشف ${preview.source_slug} ويُحوَّل هنا`, `${preview.source_slug} is archived and redirects here`)}`
              : ""}
          </span>
          {preview.warnings?.length ? (
            <ul className="ma-cell-sub" style={{ paddingInlineStart: "1.25rem" }}>
              {preview.warnings.map((warning: string) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      <div className="ma-cell-flex" style={{ gap: 6 }}>
        <Button
          sm
          kind="soft"
          label={t("معاينة", "Preview")}
          disabled={!lmsId.trim() || run.isPending}
          onClick={() => run.mutate(true)}
          data-testid="attach-lms-preview-button"
        />
        <Button
          sm
          kind="primary"
          label={t("ضم الدفعة", "Attach")}
          disabled={!preview || preview.action === "already" || run.isPending}
          onClick={() => run.mutate(false)}
          data-testid="attach-lms-apply"
        />
      </div>
    </Card>
  );
}
