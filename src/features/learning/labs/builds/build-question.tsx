import type { LabBuild } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { AgentMarkdown } from "@/features/agents/components/agent-markdown";
import { QuestionForm } from "@/features/agents/components/question-form";
import { agentStyle } from "@/features/agents/agent-theme";
import { AppLink } from "@/components/ui/app-link";
import { Alert, Button } from "@/components/ui/kit";

import { issueMessage, issuePlace, questionKind, questionText } from "./model";

const SHOWN_ERRORS = 6;

/**
 * The open question of a lab build. A question the build asks itself (errors left after the check, no
 * draft, no review request) is worded here in the reader's language, with the errors as a list and a
 * one-click "carry on" answer. A question the agent wrote is shown as it wrote it, with its Markdown;
 * several at once are a form.
 */
export function BuildQuestion({ build, canAnswer, busy, onAnswer }: { build: LabBuild; canAnswer: boolean; busy: boolean; onAnswer: (text: string) => void }) {
  const t = useT();
  const kind = questionKind(build);
  const errors = kind === "check_errors" ? build.last_check?.errors ?? [] : [];
  const form = kind === "agent" ? build.question_form : null;
  const carryOn = kind === "check_errors" ? t("أكمل الإصلاح", "Keep fixing") : t("حاول مرة أخرى", "Try again");

  return (
    <Alert kind="warning" title={t("الوكيل يحتاج إجابتك ليكمل", "The agent needs your answer to continue")}>
      <div style={{ display: "grid", gap: "var(--space-3)" }}>
        {kind === "agent" ? (
          <div dir="auto"><AgentMarkdown text={(form ? form.intro : build.question) ?? ""} /></div>
        ) : (
          <p style={{ margin: 0 }}>{questionText(build, t)}</p>
        )}

        {form ? (
          <div className="rounded-2xl border border-line bg-surface p-4 text-fg" style={agentStyle("labs")}>
            <QuestionForm key={build.rounds} fields={form.fields} onAnswer={canAnswer ? onAnswer : undefined} busy={busy} />
          </div>
        ) : null}

        {errors.length ? (
          <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: "var(--space-2)" }}>
            {errors.slice(0, SHOWN_ERRORS).map((issue, index) => {
              const message = issueMessage(issue.message, t);
              return (
                <li
                  key={`${issue.path}-${index}`}
                  style={{ display: "grid", gap: 2, padding: "var(--space-2) var(--space-3)", borderRadius: "var(--radius-md, 10px)", background: "rgba(0, 0, 0, 0.08)" }}
                >
                  <strong style={{ fontSize: "0.9em" }}>{index + 1}. <bdi>{issuePlace(issue.path, t)}</bdi></strong>
                  <span dir={message.translated ? undefined : "ltr"} style={message.translated ? undefined : { textAlign: "start", unicodeBidi: "plaintext" }}>{message.text}</span>
                </li>
              );
            })}
          </ol>
        ) : null}
        {errors.length > SHOWN_ERRORS ? (
          <p style={{ margin: 0, fontSize: "0.9em" }}>
            {t(`و${errors.length - SHOWN_ERRORS} أخرى في مسودة المختبر.`, `And ${errors.length - SHOWN_ERRORS} more in the lab draft.`)}
          </p>
        ) : null}

        {kind !== "agent" ? (
          <p style={{ margin: 0 }}>
            {kind === "check_errors"
              ? t("اختر «أكمل الإصلاح» ليواصل الوكيل، أو اكتب في الأسفل ما تريد تغييره.", "Choose “Keep fixing” to let the agent carry on, or write below what to change.")
              : t("اختر «حاول مرة أخرى»، أو اكتب في الأسفل ما تريد تغييره.", "Choose “Try again”, or write below what to change.")}
          </p>
        ) : null}
        {kind !== "agent" ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: "var(--space-2)", alignItems: "center" }}>
            {canAnswer ? <Button kind="primary" sm label={carryOn} disabled={busy} onClick={() => onAnswer(t("أكمل", "continue"))} /> : null}
            {build.lab_id ? <AppLink className="ma-link" to={`/learning/labs/${build.lab_id}`}>{t("فتح مسودة المختبر", "Open the lab draft")}</AppLink> : null}
          </div>
        ) : null}
      </div>
    </Alert>
  );
}
