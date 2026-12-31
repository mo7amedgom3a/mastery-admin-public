import { useState } from "react";
import { useMutation } from "@tanstack/react-query";

import { simulateLabAi, tryLabAiTurn, type LabAiJudgement, type LabAiLine, type LabAiSimRun, type LabAiTried } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Alert, Button, ErrorAlert, Field } from "@/components/ui/kit";

type Turn = { text: string; tried: LabAiTried };

const LEVEL: Record<LabAiSimRun["level"], [string, string]> = {
  strong: ["متدرّب قوي", "Strong learner"],
  average: ["متدرّب متوسط", "Average learner"],
  weak: ["متدرّب ضعيف", "Weak learner"],
};

function Lines({ lines, learner, character }: { lines: LabAiLine[]; learner: string; character: string }) {
  return (
    <div style={{ display: "grid", gap: "var(--space-2)" }}>
      {lines.map((line, index) => (
        <p key={index} style={{ margin: 0, whiteSpace: "pre-wrap" }}>
          <strong>{line.who === "learner" ? learner : character}: </strong>
          {line.text}
        </p>
      ))}
    </div>
  );
}

/** One AI-graded answer: each criterion, whether it counted, and the learner's words quoted as proof. */
export function JudgementList({ judgements }: { judgements: LabAiJudgement[] }) {
  const t = useT();
  if (!judgements.length) return null;
  return (
    <div style={{ display: "grid", gap: "var(--space-3)" }}>
      {judgements.map((judgement) => (
        <div key={judgement.id}>
          <div className="ma-cell-flex" style={{ justifyContent: "space-between" }}>
            <strong>{judgement.label || judgement.id}</strong>
            {judgement.failed ? (
              <span className="ma-help">
                {judgement.reason === "no_ai"
                  ? t("لم تُقيَّم: المحاولة بدون ذكاء اصطناعي", "Not graded: the run had no AI")
                  : t(`لم تُقيَّم (${judgement.reason ?? "—"})`, `Not graded (${judgement.reason ?? "—"})`)}
              </span>
            ) : (
              <span className="ma-num">
                {judgement.points ?? 0} / {judgement.max ?? 0}
              </span>
            )}
          </div>
          {judgement.source ? (
            <span className="ma-help">
              <bdi>{judgement.source}</bdi>
            </span>
          ) : null}
          {!judgement.failed && judgement.criteria?.length ? (
            <ul style={{ margin: "var(--space-1) 0 0", paddingInlineStart: "1.2em" }}>
              {judgement.criteria.map((criterion) => (
                <li key={criterion.id}>
                  {criterion.met ? "✓" : "✗"} {criterion.text}{" "}
                  <span className="ma-num">({criterion.met ? `+${criterion.points}` : 0})</span>
                  {criterion.met && criterion.evidence ? (
                    <q className="ma-help" style={{ display: "block" }}>
                      {criterion.evidence}
                    </q>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/**
 * Try the draft's live AI before anyone plays it: write to a character and see what it answers and
 * which of its signals the engine accepts, or let a model play a strong, an average and a weak
 * learner and compare their scores. The real model answers; nothing is saved and nobody is charged.
 */
export function AiLivePanel({
  labId,
  scenarioKey,
  content,
  personas,
}: {
  labId: string;
  scenarioKey: string;
  /** The document on screen, saved or not. */
  content: Record<string, unknown>;
  /** The live characters' ids (`ai.personas[].persona`). */
  personas: string[];
}) {
  const t = useT();
  const [persona, setPersona] = useState(personas[0] ?? "");
  const [message, setMessage] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const active = personas.includes(persona) ? persona : personas[0] ?? "";

  // Earlier turns are the conversation so far: the character answers in context, and its signals add up.
  const actions = turns
    .filter((turn) => turn.tried.persona === active && turn.tried.reply)
    .map((turn) => ({ type: "ai.turn", persona: active, text: turn.text, reply: turn.tried.reply, signals: turn.tried.signals_asked ?? [] }));

  const tryTurn = useMutation({
    mutationFn: (text: string) => tryLabAiTurn(labId, { persona: active, message: text, actions, scenario_key: scenarioKey, content }),
    onSuccess: (tried, text) => {
      setTurns((current) => [...current, { text, tried }]);
      setMessage("");
    },
  });
  const simulate = useMutation({
    mutationFn: () => simulateLabAi(labId, { scenario_key: scenarioKey, content, turns: 4 }),
  });

  const shown = turns.filter((turn) => turn.tried.persona === active);
  const last = shown.at(-1)?.tried;
  const busy = tryTurn.isPending || simulate.isPending;

  return (
    <div style={{ display: "grid", gap: "var(--space-4)" }}>
      {personas.length ? (
        <section style={{ display: "grid", gap: "var(--space-3)" }}>
          <strong>{t("جرّب شخصية", "Try a character")}</strong>
          {personas.length > 1 ? (
            <Field
              id="ai-try-persona"
              label={t("الشخصية", "Character")}
              value={active}
              options={personas.map((id) => [id, id])}
              onChange={(value) => setPersona(value)}
            />
          ) : null}
          {shown.length ? (
            <div style={{ display: "grid", gap: "var(--space-3)" }}>
              {shown.map((turn, index) => (
                <div key={index} style={{ display: "grid", gap: "var(--space-1)" }}>
                  <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>
                    <strong>{t("أنت", "You")}: </strong>
                    {turn.text}
                  </p>
                  <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>
                    <strong>
                      <bdi>{active}</bdi>:{" "}
                    </strong>
                    {turn.tried.reply ?? t("(لا رد)", "(no reply)")}
                  </p>
                  <span className="ma-help">
                    {turn.tried.mode === "live" ? t("رد من النموذج", "Model reply") : turn.tried.mode === "scripted" ? t("رد مكتوب مسبقًا (fallback)", "Scripted fallback reply") : t("غير متاح", "Unavailable")}
                    {turn.tried.signals_fired?.length ? ` · ${t("إشارات نُفّذت", "signals fired")}: ${turn.tried.signals_fired.join(", ")}` : ` · ${t("بلا إشارات", "no signals")}`}
                    {turn.tried.signals_dropped?.length ? ` · ${t("إشارات رُفضت", "signals dropped")}: ${turn.tried.signals_dropped.join(", ")}` : ""}
                  </span>
                  {turn.tried.note ? <span className="ma-help">{turn.tried.note}</span> : null}
                </div>
              ))}
              {last?.vars ? (
                <p className="ma-help" dir="ltr" style={{ margin: 0, textAlign: "start" }}>
                  vars: {JSON.stringify(last.vars)} {last.page ? `· page: ${last.page}` : ""} {last.turns != null ? `· ${last.turns}/${last.max_turns}` : ""}
                  {last.ended ? " · ended" : ""}
                </p>
              ) : null}
            </div>
          ) : null}
          <Field
            id="ai-try-message"
            label={t("رسالتك كمتدرّب", "Your message as the learner")}
            type="textarea"
            rows={2}
            value={message}
            onChange={setMessage}
            maxLength={2000}
          />
          <div className="ma-cell-flex" style={{ gap: "var(--space-2)", flexWrap: "wrap" }}>
            <Button
              sm
              kind="primary"
              icon="send"
              label={tryTurn.isPending ? t("يكتب…", "Writing…") : t("أرسل", "Send")}
              disabled={busy || !message.trim() || !active}
              onClick={() => tryTurn.mutate(message.trim())}
            />
            {shown.length ? (
              <Button sm kind="ghost" label={t("ابدأ المحادثة من جديد", "Start the conversation over")} disabled={busy} onClick={() => setTurns((current) => current.filter((turn) => turn.tried.persona !== active))} />
            ) : null}
          </div>
          {tryTurn.error ? <ErrorAlert error={tryTurn.error} /> : null}
        </section>
      ) : null}

      <section style={{ display: "grid", gap: "var(--space-3)" }}>
        <strong>{t("محاكاة: نموذج يلعب دور المتدرّب", "Simulation: a model plays the learner")}</strong>
        <p className="ma-help" style={{ margin: 0 }}>
          {t(
            "يلعب النموذج متدرّبًا قويًا ومتوسطًا وضعيفًا، ثم يقيّمهم المعمل. المطلوب أن يفرّق المعمل بينهم: القوي أعلى من الضعيف بفارق واضح. تستغرق نحو دقيقة.",
            "A model plays a strong, an average and a weak learner, then the lab scores them. The lab should tell them apart: the strong one clearly above the weak one. Takes about a minute.",
          )}
        </p>
        <div>
          <Button sm kind="soft" icon="play" label={simulate.isPending ? t("جارٍ المحاكاة…", "Simulating…") : t("شغّل المحاكاة", "Run the simulation")} disabled={busy} onClick={() => simulate.mutate()} />
        </div>
        {simulate.error ? <ErrorAlert error={simulate.error} /> : null}
        {simulate.data ? (
          <div style={{ display: "grid", gap: "var(--space-3)" }}>
            {simulate.data.findings.length ? (
              simulate.data.findings.map((finding, index) => (
                <Alert key={index} kind={finding.level === "error" ? "danger" : "warning"} title={finding.message} />
              ))
            ) : (
              <Alert kind="success" title={t("لا ملاحظات: المعمل يفرّق بين المستويات.", "No findings: the lab tells the levels apart.")} />
            )}
            {simulate.data.runs.map((run) => (
              <details key={run.level} className="ma-card" style={{ padding: "var(--space-3)" }}>
                <summary style={{ cursor: "pointer" }}>
                  <strong>{t(LEVEL[run.level][0], LEVEL[run.level][1])}</strong>
                  {run.error ? ` · ${run.error}` : ` · ${t("النتيجة", "Score")} ${run.overall ?? "—"}`}
                  {run.dimensions ? (
                    <span className="ma-help">
                      {" "}
                      (
                      {Object.entries(run.dimensions)
                        .map(([key, score]) => `${key}: ${score}`)
                        .join(" · ")}
                      )
                    </span>
                  ) : null}
                </summary>
                <div style={{ display: "grid", gap: "var(--space-3)", marginBlockStart: "var(--space-3)" }}>
                  {Object.entries(run.transcripts ?? {}).map(([id, lines]) => (
                    <div key={id}>
                      <span className="ma-help">
                        <bdi>{id}</bdi>
                      </span>
                      <Lines lines={lines} learner={t("المتدرّب", "Learner")} character={id} />
                    </div>
                  ))}
                  {Object.entries(run.hand_ins ?? {}).map(([key, text]) => (
                    <div key={key}>
                      <span className="ma-help">
                        {t("إجابة مكتوبة", "Hand-in")}: <bdi>{key}</bdi>
                      </span>
                      <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{text}</p>
                    </div>
                  ))}
                  <JudgementList judgements={run.judgements ?? []} />
                  {run.problems?.length ? <p className="ma-help">{run.problems.join(" · ")}</p> : null}
                </div>
              </details>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}
