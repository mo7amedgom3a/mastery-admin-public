import { apiRaw } from "@/lib/api/client";

/**
 * Durable agent turns (copilot and Executive room) over SSE.
 *
 * A turn runs on the server's worker, not in the request: closing the tab or losing the connection does not
 * stop it. `POST …/turns` answers with its events (the first is `accepted`, with the turn's `run_id`); every
 * frame carries an SSE `id`. `GET …/turns/{run_id}/events?after=<id>` resumes after that id, and without
 * `after` replays the whole turn (a reopened panel rebuilds the reply).
 */

export type TurnFrame<E> = { id: string | null; event: E };

/** Read an SSE body: one callback per `data:` frame, with the frame's `id:` (null when it has none). */
export async function readSse<E>(response: Response, onFrame: (frame: TurnFrame<E>) => void): Promise<void> {
  const reader = response.body?.getReader();
  if (!reader) return;
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let boundary = buffer.indexOf("\n\n");
    while (boundary !== -1) {
      const chunk = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      const lines = chunk.split("\n");
      // Comment lines (": keep-alive") carry no data and are skipped.
      const data = lines
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n");
      const idLine = lines.find((line) => line.startsWith("id:"));
      if (data) {
        try {
          onFrame({ id: idLine ? idLine.slice(3).trim() : null, event: JSON.parse(data) as E });
        } catch {
          // A malformed frame is skipped; the final event still settles the turn.
        }
      }
      boundary = buffer.indexOf("\n\n");
    }
  }
}

type BaseEvent = { type: string; run_id?: string; thread_id?: string | null; code?: string };

export type DurableTurnOptions<E extends BaseEvent> = {
  /** POST the message; resolves when that stream ends. */
  start?: (onFrame: (frame: TurnFrame<E>) => void, signal: AbortSignal) => Promise<void>;
  /** Attach to a turn already running (after a reload, or when the browser was closed). */
  runId?: string;
  /** Follow `…/turns/{runId}/events` after an id (null: from the start). */
  follow: (runId: string, after: string | null, onFrame: (frame: TurnFrame<E>) => void, signal: AbortSignal) => Promise<void>;
  onEvent: (event: E) => void;
  /** The turn got its id (save it to find the turn again). */
  onRunId?: (runId: string) => void;
  signal: AbortSignal;
  /** Attempts to reconnect after a dropped stream before giving up (the turn keeps running server-side). */
  maxReconnects?: number;
};

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = window.setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      window.clearTimeout(timer);
      resolve();
    });
  });

/**
 * Run (or attach to) a durable turn until its `final` or `error` event, reconnecting when the stream drops.
 * Resolves `{ ended: true }` once the turn ended, `{ ended: false }` when the caller aborted or reconnects
 * were used up (the turn may still be running: attach again later with its run id).
 */
export async function runDurableTurn<E extends BaseEvent>(
  options: DurableTurnOptions<E>,
): Promise<{ ended: boolean; runId: string | null }> {
  const { signal } = options;
  let runId = options.runId ?? null;
  let lastId: string | null = null;
  let ended = false;
  const onFrame = ({ id, event }: TurnFrame<E>) => {
    if (id) lastId = id;
    if (event.type === "accepted" && event.run_id && event.run_id !== runId) {
      runId = event.run_id;
      options.onRunId?.(runId);
    }
    if (event.type === "final" || event.type === "error") ended = true;
    options.onEvent(event);
  };
  if (options.start && !runId) {
    // Errors before the turn exists (rate limit, validation) are the caller's to show.
    try {
      await options.start(onFrame, signal);
    } catch (error) {
      if (!runId || signal.aborted) throw error;
    }
  } else if (runId) {
    try {
      await options.follow(runId, null, onFrame, signal);
    } catch (error) {
      if (signal.aborted) throw error;
    }
  }
  let attempt = 0;
  const limit = options.maxReconnects ?? 8;
  while (!ended && runId && !signal.aborted && attempt < limit) {
    attempt += 1;
    await sleep(Math.min(10_000, 500 * 2 ** (attempt - 1)), signal);
    if (signal.aborted) break;
    try {
      await options.follow(runId, lastId, onFrame, signal);
      attempt = 0;
    } catch {
      // Offline or a deploy in progress: wait and try again.
    }
  }
  return { ended, runId };
}

/** Follow helper for a base path (`admin/agents` or `admin/executive`). */
export function followTurnAt<E>(base: string) {
  return async (runId: string, after: string | null, onFrame: (frame: TurnFrame<E>) => void, signal: AbortSignal) => {
    const response = await apiRaw("GET", `${base}/turns/{run_id}/events`, {
      path: { run_id: runId },
      query: after ? { after } : undefined,
      signal,
      headers: { Accept: "text/event-stream" },
    });
    await readSse<E>(response, onFrame);
  };
}

/** Where a surface remembers its running turn across reloads and closed browsers. */
export type SavedTurn = { runId: string; threadId: string | null; specialist?: string | null; message: string; at: number };

export function savedTurn(key: string): SavedTurn | null {
  try {
    const raw = localStorage.getItem(key);
    const value = raw ? (JSON.parse(raw) as SavedTurn) : null;
    // A turn older than a day is long finished (or gone): forget it.
    return value && Date.now() - value.at < 24 * 3600_000 ? value : null;
  } catch {
    return null;
  }
}

export function saveTurn(key: string, value: SavedTurn | null): void {
  try {
    if (value) localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
  } catch {
    // Private mode / quota: the active-turns endpoint still finds the turn.
  }
}
