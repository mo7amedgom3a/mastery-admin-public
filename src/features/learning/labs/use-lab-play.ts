import { useCallback, useEffect, useRef } from "react";

import { playLabDocument, tryLabAiTurn } from "@/lib/api";
import type { PreviewRequestHandler } from "@/features/learning/studio/preview/use-preview-channel";

const MAX_ACTIONS = 200;
const MAX_WAITING = 20;
const MAX_MESSAGE = 2000;

type RenderMessage = { blocks?: { scenario?: { key?: string; content?: Record<string, unknown> } } } | null;

/**
 * The storefront preview of a draft has no session. It asks this page to play the learner's actions
 * (`{ type: "play", id, actions }`), and this answers with the run after them: the draft goes
 * through the same engine a learner's run uses (`document/play`), so formulas, metrics, payload
 * checks and the page the server picks all show in the preview. Nothing is saved.
 *
 * A draft with live characters also asks for their replies (`{ type: "talk", id, persona, text,
 * actions }`): the real model answers for the draft (`document/ai/turn`), nobody is charged, and the
 * preview adds the turn to the run it replays.
 *
 * `message` is the render message the preview was given: the played document is the one on screen.
 */
export function useLabPlay(labId: string | null | undefined, message: Record<string, unknown> | null): PreviewRequestHandler {
  const latest = useRef({ labId, message });
  useEffect(() => {
    latest.current = { labId, message };
  }, [labId, message]);
  // One at a time and in order; custom code that floods requests gets `null` instead of a queue.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const waiting = useRef(0);

  return useCallback((data, post) => {
    if ((data.type !== "play" && data.type !== "talk") || typeof data.id !== "number") return;
    const current = latest.current;
    const scenario = (current.message as RenderMessage)?.blocks?.scenario;
    const actions = Array.isArray(data.actions)
      ? data.actions.filter((action): action is Record<string, unknown> => !!action && typeof action === "object" && !Array.isArray(action))
      : [];
    if (data.type === "talk") {
      const answer = (result: unknown) => post({ type: "talked", id: data.id, result });
      const persona = typeof data.persona === "string" ? data.persona : "";
      const text = typeof data.text === "string" ? data.text.slice(0, MAX_MESSAGE) : "";
      if (!current.labId || !scenario?.content || !persona || !text.trim() || actions.length > MAX_ACTIONS || waiting.current >= MAX_WAITING) {
        answer(null);
        return;
      }
      const lab = current.labId;
      waiting.current += 1;
      queue.current = queue.current
        .then(() => tryLabAiTurn(lab, { persona, message: text, actions, scenario_key: scenario.key ?? null, content: scenario.content }))
        .then(
          (tried) => answer({ mode: tried.mode, reply: tried.reply, note: tried.note ?? null, signals_asked: tried.signals_asked ?? [] }),
          // Why it failed is shown in the chat (the character is not available yet, its turns are used up…).
          (error: unknown) => answer({ mode: "unavailable", reply: null, note: error instanceof Error ? error.message : null }),
        )
        .finally(() => {
          waiting.current -= 1;
        });
      return;
    }
    const reply = (result: unknown) => post({ type: "played", id: data.id, result });
    if (!current.labId || !scenario?.content || actions.length > MAX_ACTIONS || waiting.current >= MAX_WAITING) {
      reply(null);
      return;
    }
    const lab = current.labId;
    waiting.current += 1;
    queue.current = queue.current
      .then(() => playLabDocument(lab, { actions, scenario_key: scenario.key ?? null, content: scenario.content }))
      .then(
        // The page needs the state and each step's outcome, and the result a learner would get at
        // the end (the preview's result screen is the real one).
        (played) => reply({ page: played.page, state: played.state, steps: played.steps, scorecard: played.scorecard ?? null, result: played.result ?? null }),
        () => reply(null),
      )
      .finally(() => {
        waiting.current -= 1;
      });
  }, []);
}
