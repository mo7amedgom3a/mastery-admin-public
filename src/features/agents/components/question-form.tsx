import { useId, useState } from "react";

import { Icon } from "@/components/ui/icon";
import type { AgentFormField } from "@/lib/api/agents/agents";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n";

import { OptionCarousel } from "./option-carousel";

/** An answer is one message, and a message holds 4,000 characters (`runs.message`, `lab_build_jobs.answer`). */
const MAX_REPLY = 3900;
const SHORT_QUESTION = 60;

type Reply = { picked: string[]; text: string };

function defaults(field: AgentFormField): string[] {
  return field.suggestions?.length ? field.suggestions : field.suggested ? [field.suggested] : [];
}

/** The agent's own defaults, filled in: as picked options when they are, else as text. */
function firstReply(field: AgentFormField): Reply {
  const given = defaults(field);
  return { picked: given.filter((item) => field.options.includes(item)), text: given.filter((item) => !field.options.includes(item)).join("، ") };
}

function replyText(reply: Reply): string {
  return [...reply.picked, reply.text.trim()].filter(Boolean).join("، ");
}

/**
 * Several questions from the agent, answered at once (`ask_form`). Each question takes a ready option,
 * the person's own words, or both when several answers are allowed. The answers go back as one plain
 * message, a question and its answer per line. Options with a picture come as a carousel of cards. Without `onAnswer` the questions are only shown.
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
  const write = (questionLength: number) =>
    fields
      .map((field, index) => {
        const answer = replyText(replies[index]) || t("كما تقترح", "As you suggest");
        const question = field.question.length > questionLength ? `${field.question.slice(0, questionLength)}…` : field.question;
        return `${index + 1}. ${question}\n${answer}`;
      })
      .join("\n");
  // The agent knows its own questions, so a long form gives up their wording before any answer.
  const full = write(300);
  const message = full.length <= MAX_REPLY ? full : write(SHORT_QUESTION);
  const tooLong = message.length > MAX_REPLY;

  return (
    <form
      className="grid min-w-0 gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!missing && !tooLong && !busy) onAnswer(message);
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
        const heading = field.section && field.section !== fields[index - 1]?.section ? field.section : null;
        return (
          <div key={field.question} className={cn("grid min-w-0 gap-3", heading && index ? "border-t border-line pt-4" : null)}>
          {heading ? <h3 dir="auto" className="m-0 text-[12.5px] font-bold text-fg-muted">{heading}</h3> : null}
          <div role="group" aria-labelledby={label} className="grid min-w-0 gap-2">
            <span id={label} dir="auto" className="text-[14px] font-bold leading-6 text-fg">
              {index + 1}. {field.question}
              {field.multiple ? <span className="ms-1.5 text-[12px] font-normal text-fg-muted">{t("(يمكن اختيار أكثر من إجابة)", "(pick any that fit)")}</span> : null}
              {field.required ? null : <span className="ms-1.5 text-[12px] font-normal text-fg-muted">{t("(اختياري)", "(optional)")}</span>}
            </span>
            {field.cards?.length ? (
              <OptionCarousel cards={field.cards} picked={reply.picked} suggested={defaults(field)} onPick={pick} busy={busy} labelledBy={label} />
            ) : field.options.length ? (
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
                      {defaults(field).includes(option) ? <span className="text-[11px] font-normal text-fg-muted">{t("مقترح", "suggested")}</span> : null}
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
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="ma-btn ma-btn--primary ma-btn--sm" disabled={busy || missing > 0 || tooLong}>
          {t("أرسل الإجابات", "Send answers")}
        </button>
        <span className="text-[12px] text-fg-muted" aria-live="polite">
          {missing
            ? t(`بقي ${missing} من الأسئلة المطلوبة`, `${missing} required left`)
            : tooLong
            ? t("الإجابات طويلة؛ اختصر بعضها", "The answers are too long; shorten some")
            : t("راجع الإجابات المقترحة ثم أرسل", "Check the suggested answers, then send")}
        </span>
      </div>
    </form>
  );
}
