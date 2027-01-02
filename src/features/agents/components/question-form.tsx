import { useId, useState } from "react";

import { Icon } from "@/components/ui/icon";
import type { AgentFormField } from "@/lib/api/agents/agents";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n";

type Reply = { picked: string[]; text: string };

/** The agent's own default, filled in: as a picked option when it is one, else as text. */
function firstReply(field: AgentFormField): Reply {
  if (!field.suggested) return { picked: [], text: "" };
  return field.options.includes(field.suggested) ? { picked: [field.suggested], text: "" } : { picked: [], text: field.suggested };
}

function replyText(reply: Reply): string {
  return [...reply.picked, reply.text.trim()].filter(Boolean).join("، ");
}

/**
 * Several questions from the agent, answered at once (`ask_form`). Each question takes a ready option,
 * the person's own words, or both when several answers are allowed. The answers go back as one plain
 * message, a question and its answer per line. Without `onAnswer` the questions are only shown.
 */
export function QuestionForm({ fields, onAnswer, busy = false }: { fields: AgentFormField[]; onAnswer?: (text: string) => void; busy?: boolean }) {
  const t = useT();
  const id = useId();
  const [replies, setReplies] = useState<Reply[]>(() => fields.map(firstReply));
  const change = (index: number, next: Reply) => setReplies((current) => current.map((reply, at) => (at === index ? next : reply)));

  if (!onAnswer) {
    return (
      <ol className="m-0 grid list-decimal gap-1 ps-5 text-[13.5px] leading-6 text-fg-muted">
        {fields.map((field) => <li key={field.question} dir="auto">{field.question}</li>)}
      </ol>
    );
  }

  const missing = fields.filter((field, index) => field.required && !replyText(replies[index])).length;
  const send = () => {
    const lines = fields.map((field, index) => {
      const answer = replyText(replies[index]) || t("كما تقترح", "As you suggest");
      return `${index + 1}. ${field.question}\n${answer}`;
    });
    onAnswer(lines.join("\n"));
  };

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!missing && !busy) send();
      }}
    >
      {fields.map((field, index) => {
        const reply = replies[index];
        const label = `${id}-${index}`;
        const pick = (option: string) => {
          const on = reply.picked.includes(option);
          if (field.multiple) change(index, { ...reply, picked: on ? reply.picked.filter((item) => item !== option) : [...reply.picked, option] });
          else change(index, { picked: on ? [] : [option], text: "" });
        };
        return (
          <div key={field.question} role="group" aria-labelledby={label} className="grid gap-2">
            <span id={label} dir="auto" className="text-[14px] font-bold leading-6 text-fg">
              {index + 1}. {field.question}
              {field.required ? null : <span className="ms-1.5 text-[12px] font-normal text-fg-muted">{t("(اختياري)", "(optional)")}</span>}
            </span>
            {field.options.length ? (
              <div className="flex flex-wrap gap-2">
                {field.options.map((option) => {
                  const on = reply.picked.includes(option);
                  return (
                    <button
                      key={option}
                      type="button"
                      dir="auto"
                      aria-pressed={on}
                      disabled={busy}
                      onClick={() => pick(option)}
                      className={cn(
                        "inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-start text-[13px] text-fg transition-colors focus-visible:outline-2 focus-visible:outline-[var(--focus)] disabled:cursor-default disabled:opacity-60",
                        on
                          ? "border-[var(--agent)] bg-[color-mix(in_oklab,var(--agent)_24%,var(--surface))] font-bold"
                          : "border-line bg-surface hover:bg-[color-mix(in_oklab,var(--agent)_12%,var(--surface))]",
                      )}
                    >
                      {on ? <Icon name="check" className="size-3.5" /> : null}
                      {option}
                      {option === field.suggested ? <span className="text-[11px] font-normal text-fg-muted">{t("مقترح", "suggested")}</span> : null}
                    </button>
                  );
                })}
              </div>
            ) : null}
            <input
              type="text"
              dir="auto"
              aria-labelledby={label}
              value={reply.text}
              maxLength={300}
              disabled={busy}
              placeholder={field.options.length ? t("أو اكتب إجابتك", "Or write your own") : t("اكتب إجابتك", "Write your answer")}
              onChange={(event) => change(index, { picked: field.multiple || !event.target.value ? reply.picked : [], text: event.target.value })}
              className="min-h-10 w-full rounded-xl border border-line bg-surface px-3 py-2 text-[13.5px] text-fg placeholder:text-fg-muted focus-visible:outline-2 focus-visible:outline-[var(--focus)]"
            />
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="ma-btn ma-btn--primary ma-btn--sm" disabled={busy || missing > 0}>
          {t("أرسل الإجابات", "Send answers")}
        </button>
        <span className="text-[12px] text-fg-muted" aria-live="polite">
          {missing
            ? t(`بقي ${missing} من الأسئلة المطلوبة`, `${missing} required left`)
            : t("راجع الإجابات المقترحة ثم أرسل", "Check the suggested answers, then send")}
        </span>
      </div>
    </form>
  );
}
