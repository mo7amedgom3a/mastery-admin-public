import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { labsQueries, type ChangeRequest } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Alert, Badge, Button, Card, type BadgeDef } from "@/components/ui/kit";
import { HtmlEditor } from "@/features/emails/components/html-editor";

import { SURFACE_SETTINGS, codeUnits, lineDiff, type CodeStatus, type CodeUnit, type DiffLine } from "../ai-model";
import { LabPreviewCard } from "./lab-preview-card";

const STATUS: Record<CodeStatus, BadgeDef> = {
  added: { label: { ar: "كود جديد", en: "New code" }, tone: "warning" },
  changed: { label: { ar: "كود معدَّل", en: "Changed code" }, tone: "warning" },
  same: { label: { ar: "لم يتغيّر", en: "Unchanged" }, tone: "neutral" },
  removed: { label: { ar: "حُذف", en: "Removed" }, tone: "neutral" },
};

const CONTEXT = 3;
const MARK: Record<DiffLine["kind"], string> = { same: " ", added: "+", removed: "−" };

type Row = { line: DiffLine } | { hidden: number };

/** Changed lines with a few lines around each; long unchanged runs fold into one row. */
function foldRows(lines: DiffLine[]): Row[] {
  const keep = new Uint8Array(lines.length);
  lines.forEach((line, index) => {
    if (line.kind === "same") return;
    for (let i = Math.max(0, index - CONTEXT); i <= Math.min(lines.length - 1, index + CONTEXT); i += 1) keep[i] = 1;
  });
  const rows: Row[] = [];
  let hidden = 0;
  lines.forEach((line, index) => {
    if (keep[index]) {
      if (hidden) rows.push({ hidden });
      hidden = 0;
      rows.push({ line });
    } else {
      hidden += 1;
    }
  });
  if (hidden) rows.push({ hidden });
  return rows;
}

function CodeDiff({ before, after }: { before: string; after: string }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const lines = useMemo(() => lineDiff(before, after), [before, after]);
  const rows = useMemo<Row[]>(() => (all ? lines.map((line) => ({ line })) : foldRows(lines)), [all, lines]);
  const added = lines.filter((line) => line.kind === "added").length;
  const removed = lines.filter((line) => line.kind === "removed").length;
  return (
    <div>
      <div className="ma-cell-flex" style={{ justifyContent: "space-between", flexWrap: "wrap", marginBlockEnd: 6 }}>
        <span className="ma-help ma-num">
          {t(`${added} سطر مضاف · ${removed} سطر محذوف`, `${added} line(s) added · ${removed} removed`)}
        </span>
        <Button sm kind="ghost" label={all ? t("إظهار التغييرات فقط", "Show changes only") : t("إظهار كل الأسطر", "Show every line")} onClick={() => setAll((value) => !value)} />
      </div>
      <div className="ma-code-diff" dir="ltr" role="table" aria-label={t("الفرق سطرًا بسطر", "Line-by-line diff")}>
        {rows.map((row, index) =>
          "hidden" in row ? (
            <div key={`gap-${index}`} className="ma-code-diff__gap" role="row" dir="auto">
              {t(`${row.hidden} سطر لم يتغيّر`, `${row.hidden} unchanged line(s)`)}
            </div>
          ) : (
            <div key={`${row.line.kind}-${row.line.before ?? ""}-${row.line.after ?? ""}`} className={`ma-code-diff__row is-${row.line.kind}`} role="row">
              <span className="ma-code-diff__no" role="cell">{row.line.before ?? ""}</span>
              <span className="ma-code-diff__no" role="cell">{row.line.after ?? ""}</span>
              <span className="ma-code-diff__mark" role="cell" aria-label={row.line.kind}>{MARK[row.line.kind]}</span>
              <span className="ma-code-diff__text" role="cell">{row.line.text || " "}</span>
            </div>
          ),
        )}
      </div>
    </div>
  );
}

type View = "diff" | "after" | "before";

function CodeUnitView({ unit, showScenario }: { unit: CodeUnit; showScenario: boolean }) {
  const t = useT();
  const [view, setView] = useState<View>(unit.status === "changed" ? "diff" : unit.status === "removed" ? "before" : "after");
  const [open, setOpen] = useState(unit.status === "added" || unit.status === "changed");
  const code = unit.after ?? unit.before ?? "";
  const views: [View, string][] = [];
  if (unit.status === "changed") views.push(["diff", t("الفرق", "Diff")]);
  if (unit.after != null) views.push(["after", unit.status === "changed" ? t("الكود الجديد كاملًا", "Full new code") : t("الكود كاملًا", "Full code")]);
  if (unit.before != null && unit.status !== "same") views.push(["before", t("الكود السابق", "Previous code")]);
  const shown = view === "before" ? unit.before ?? "" : unit.after ?? "";
  const settings = unit.file === SURFACE_SETTINGS;
  const name = unit.file ? `${unit.blockId} / ${settings ? t("الإعدادات", "settings") : unit.file}` : unit.blockId;
  return (
    <section className="ma-code-unit" aria-label={name}>
      <div className="ma-cell-flex" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <span className="ma-cell-flex" style={{ gap: 8, flexWrap: "wrap" }}>
          <Badge def={STATUS[unit.status]} />
          <strong><bdi dir="ltr">{name}</bdi></strong>
          <span className="ma-help">
            {t("القسم", "Section")}: <bdi>{unit.pageTitle}</bdi>
            {showScenario ? <> · {t("السيناريو", "Scenario")}: <bdi dir="ltr">{unit.scenario}</bdi></> : null}
            {" · "}
            <span className="ma-num">{t(`${code.length.toLocaleString("en")} حرف · ${code.split("\n").length} سطر`, `${code.length.toLocaleString("en")} chars · ${code.split("\n").length} lines`)}</span>
          </span>
        </span>
        <Button sm kind="ghost" label={open ? t("إخفاء الكود", "Hide code") : t("عرض الكود", "Show code")} onClick={() => setOpen((value) => !value)} />
      </div>
      {unit.status !== "removed" && (!unit.file || unit.file === "index.html") ? (
        <p className="ma-help" style={{ marginBlock: 6 }}>
          {t("الأحداث التي يقبلها الخادم من هذا الكود", "Events the server accepts from this code")}:{" "}
          <bdi dir="ltr">{unit.events.length ? unit.events.join(", ") : "—"}</bdi>
          {" · "}
          {t("المتغيّرات التي يقرؤها", "Variables it can read")}: <bdi dir="ltr">{unit.expose.length ? unit.expose.join(", ") : "—"}</bdi>
          {unit.file ? (
            <>
              {" · "}
              {t("المكتبات المعتمدة التي يحمّلها", "Approved libraries it loads")}: <bdi dir="ltr">{unit.libs.length ? unit.libs.join(", ") : "—"}</bdi>
            </>
          ) : null}
        </p>
      ) : null}
      {open ? (
        <>
          {views.length > 1 ? (
            <div className="ma-cell-flex" style={{ gap: 6, flexWrap: "wrap", marginBlockEnd: 8 }}>
              {views.map(([key, label]) => (
                <Button key={key} sm kind={view === key ? "soft" : "ghost"} label={label} onClick={() => setView(key)} />
              ))}
            </div>
          ) : null}
          {view === "diff" && unit.before != null && unit.after != null ? (
            <CodeDiff before={unit.before} after={unit.after} />
          ) : (
            <HtmlEditor value={shown} onChange={() => undefined} readOnly height="420px" label={`${name} — ${t("الكود", "code")}`} />
          )}
        </>
      ) : null}
    </section>
  );
}

/** `check_report.code_review`: the AI review the server ran when the request was opened. */
type AiFinding = { severity: "block" | "warn" | "info"; category: string; block_id: string; file?: string; quote?: string; quote_found?: boolean; explanation: string };
type AiReview = {
  status: "reviewed" | "unavailable" | "too_large" | "off" | "none";
  verdict: "pass" | "warn" | "block" | null;
  summary?: string;
  findings?: AiFinding[];
  model?: string | null;
};

const AI_VERDICT: Record<string, BadgeDef> = {
  pass: { label: { ar: "المراجعة الآلية: لا ملاحظات", en: "AI review: nothing found" }, tone: "success" },
  warn: { label: { ar: "المراجعة الآلية: ملاحظات تحتاج نظرك", en: "AI review: points to look at" }, tone: "warning" },
  block: { label: { ar: "المراجعة الآلية: مشكلة مانعة", en: "AI review: blocking problem" }, tone: "danger" },
  none: { label: { ar: "لم تُجرَ مراجعة آلية", en: "No AI review ran" }, tone: "warning" },
};

const AI_SEVERITY: Record<AiFinding["severity"], BadgeDef> = {
  block: { label: { ar: "مانع", en: "Blocking" }, tone: "danger" },
  warn: { label: { ar: "انظر", en: "Look" }, tone: "warning" },
  info: { label: { ar: "ملاحظة", en: "Note" }, tone: "neutral" },
};

const AI_CATEGORY: Record<string, { ar: string; en: string }> = {
  credentials_or_payment: { ar: "يطلب كلمة مرور أو بيانات دفع", en: "Asks for a password or payment data" },
  deceptive_ui: { ar: "واجهة مضلِّلة", en: "Misleading screen" },
  hidden_collection: { ar: "جمع بيانات غير ظاهر", en: "Hidden data collection" },
  leaves_the_lab: { ar: "يوجّه المتدرّب خارج المختبر", en: "Sends the learner outside the lab" },
  obfuscation: { ar: "كود مموَّه", en: "Obscured code" },
  offensive_content: { ar: "محتوى مسيء", en: "Offensive content" },
  fake_activity: { ar: "أحداث بلا فعل من المتدرّب", en: "Events the learner did not do" },
  reviewer_manipulation: { ar: "نص يخاطب المراجِع", en: "Text aimed at the reviewer" },
  other: { ar: "أخرى", en: "Other" },
};

/** What the AI review said. It is advice for the person approving: a clean review approves nothing. */
function AiReviewNote({ review }: { review: AiReview | null }) {
  const t = useT();
  if (!review) {
    return <p className="ma-help">{t("هذا الطلب أُنشئ قبل تفعيل المراجعة الآلية للكود: اقرأ كل ملف.", "This request predates the AI code review: read every file.")}</p>;
  }
  const findings = review.findings ?? [];
  const reviewed = review.status === "reviewed";
  return (
    <section className="ma-code-unit" aria-label={t("المراجعة الآلية للكود", "AI code review")}>
      <div className="ma-cell-flex" style={{ gap: 8, flexWrap: "wrap" }}>
        <Badge def={AI_VERDICT[reviewed ? review.verdict ?? "pass" : "none"]} />
        {review.model ? <span className="ma-help"><bdi dir="ltr">{review.model}</bdi></span> : null}
      </div>
      {review.summary ? <p className="ma-help" style={{ marginBlock: 6 }}><bdi dir="auto">{review.summary}</bdi></p> : null}
      {reviewed ? (
        <p className="ma-help" style={{ marginBlock: 6 }}>
          {t(
            "المراجعة الآلية تساعدك ولا تغني عن قراءتك: قد تفوتها مشكلة، وقد تُخطئ في ملاحظة.",
            "The AI review helps you and does not replace your reading: it can miss a problem and it can be wrong about one.",
          )}
        </p>
      ) : null}
      {findings.length ? (
        <ul style={{ margin: 0, paddingInlineStart: 18, display: "grid", gap: 8 }}>
          {findings.map((finding, index) => (
            <li key={`${finding.block_id}-${index}`}>
              <span className="ma-cell-flex" style={{ gap: 6, flexWrap: "wrap" }}>
                <Badge def={AI_SEVERITY[finding.severity] ?? AI_SEVERITY.info} />
                <strong>{t((AI_CATEGORY[finding.category] ?? AI_CATEGORY.other).ar, (AI_CATEGORY[finding.category] ?? AI_CATEGORY.other).en)}</strong>
                <span className="ma-help"><bdi dir="ltr">{finding.block_id}{finding.file ? ` / ${finding.file}` : ""}</bdi></span>
              </span>
              <div><bdi dir="auto">{finding.explanation}</bdi></div>
              {finding.quote ? (
                <code dir="ltr" style={{ display: "block", whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 12.5 }}>{finding.quote}</code>
              ) : null}
              {finding.quote && finding.quote_found === false ? (
                <span className="ma-help">{t("هذا السطر غير موجود في الكود حرفيًّا: تحقّق بنفسك.", "This line is not in the code as quoted: check for yourself.")}</span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

export type CodeReviewState = {
  /** Still reading the draft: nobody can say yet whether the request carries code. */
  loading: boolean;
  /** New or changed custom code that a person has to try before approving. */
  pending: number;
  /** The reviewer opened the preview on this page. */
  previewed: boolean;
};

/**
 * Custom code in a lab publish request: the whole code, a line diff against the version the request
 * builds on, and the draft running in the storefront preview. Approval waits for the preview when
 * the request adds or changes code (`onState`).
 */
export function CodeReview({ request, onState }: { request: ChangeRequest; onState: (state: CodeReviewState) => void }) {
  const t = useT();
  const base = request.base_version_no;
  const draft = useQuery(labsQueries.detail(request.target_id));
  const published = useQuery({ ...labsQueries.version(request.target_id, base ?? 0), enabled: !!base });
  const [previewed, setPreviewed] = useState(false);

  const units = useMemo(() => {
    if (!draft.data) return [];
    const baseScenarios = (published.data?.scenarios ?? []) as { key: string; content?: unknown }[];
    const active = draft.data.scenarios.filter((scenario) => scenario.status === "active");
    const out = active.flatMap((scenario) => codeUnits(scenario.key, baseScenarios.find((item) => item.key === scenario.key)?.content, scenario.content));
    for (const removed of baseScenarios.filter((item) => !active.some((scenario) => scenario.key === item.key))) {
      out.push(...codeUnits(removed.key, removed.content, undefined));
    }
    return out;
  }, [draft.data, published.data]);

  const loading = draft.isLoading || (!!base && published.isLoading);
  const pendingUnits = units.filter((unit) => unit.status === "added" || unit.status === "changed");
  const pending = pendingUnits.length;
  useEffect(() => {
    onState({ loading, pending, previewed });
  }, [loading, pending, previewed, onState]);

  if (!draft.data) return null;
  const aiReview = ((request.check_report as { code_review?: AiReview } | null | undefined)?.code_review ?? null) as AiReview | null;
  const first = pendingUnits[0] ?? units.find((unit) => unit.status !== "removed");
  const manyScenarios = new Set(units.map((unit) => unit.scenario)).size > 1;
  const mustOpen = pending > 0 && request.status === "open";

  return (
    <>
      {units.length ? (
        <Card title={t(`كود مخصّص (${units.length})`, `Custom code (${units.length})`)}>
          {pending ? (
            <Alert kind="warning" title={t("هذا الطلب يضيف أو يغيّر كودًا يعمل أمام المتدرّب", "This request adds or changes code that runs in front of learners")}>
              {t(
                "اقرأ كل ملف كاملًا ثم جرّبه في المعاينة أدناه. الكود يعمل في نطاق معزول بلا شبكة ولا ملفات تعريف، ولا يحمّل إلا المكتبات المعتمدة المذكورة، والخادم يقبل الأحداث المعلنة فقط؛ لكن العزل لا يمنع واجهة مضلِّلة أو طلب بيانات حسّاسة من المتدرّب. هذا ما تبحث عنه.",
                "Read every file, then try it in the preview below. The code runs on an isolated host with no network or cookies, loads only the approved libraries listed, and the server accepts declared events only. Isolation does not stop a misleading screen or a request for a learner's sensitive data: that is what to look for.",
              )}
            </Alert>
          ) : (
            <p className="ma-help">{t("الكود المخصّص في هذا المختبر لم يتغيّر منذ الإصدار المنشور.", "The custom code in this lab has not changed since the published version.")}</p>
          )}
          <AiReviewNote review={aiReview} />
          {units.map((unit) => <CodeUnitView key={unit.key} unit={unit} showScenario={manyScenarios} />)}
        </Card>
      ) : null}

      {mustOpen && !previewed ? (
        <Card title={t("معاينة المسودة", "Draft preview")}>
          <p className="ma-help" style={{ marginBlockStart: 0 }}>
            {t(
              "افتح المعاينة وجرّب الكود المخصّص قبل الاعتماد. زر «اعتماد ونشر» يبقى معطّلًا حتى تفتحها.",
              "Open the preview and try the custom code before you approve. “Approve & publish” stays off until you do.",
            )}
          </p>
          <Button kind="primary" icon="eye" label={t("فتح المعاينة هنا", "Open the preview here")} onClick={() => setPreviewed(true)} />
        </Card>
      ) : (
        <LabPreviewCard detail={draft.data} start={first ? { scenario: first.scenario, page: first.pageId } : undefined} />
      )}
    </>
  );
}
