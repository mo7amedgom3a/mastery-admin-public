import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Search } from "lucide-react";

import { AgentBot } from "@/components/ai/agent-bot";
import { ChatThread, SummaryMarker, UserBubble, type ChatTurn } from "@/components/ai/chat-thread";
import { Composer } from "@/components/ai/composer";
import { Suggestions } from "@/components/ai/suggestions";
import { IconButton } from "@/components/ui/kit";
import { Icon } from "@/components/ui/icon";
import { toast } from "@/components/ui/toast";
import { apiDate } from "@/lib/dates";
import type { AgentEvent, AgentThreadDetail, AgentTurn } from "@/lib/api/agents/agents";
import {
  activeExecutiveTurns,
  archiveExecutiveThread,
  cancelExecutiveTurn,
  executiveKeys,
  executiveQueries,
  executiveTurn,
  followExecutiveTurn,
  streamExecutiveTurn,
  type OrgChart,
} from "@/lib/api/agents/executive";
import { runDurableTurn, savedTurn, saveTurn, type TurnFrame } from "@/lib/api/agents/turn-stream";
import { ApiError } from "@/lib/api/client";
import { cn } from "@/lib/cn";
import { useLang, useT } from "@/lib/i18n";
import { agentStyle } from "@/features/agents/agent-theme";
import { AgentReply } from "@/features/agents/components/copilot-panel";
import { toTurns } from "@/features/agents/store";
import { useExecutiveChat } from "../store";

/** This browser's running CEO turn (found again after a reload or a closed browser). */
const CEO_TURN_KEY = "mastery.executive.active-turn";

const STARTERS: [string, string][] = [
  ["كيف أداء الشركة هذا الشهر؟", "How is the company doing this month?"],
  ["لماذا تغيّر صافي الإيرادات في آخر 30 يومًا؟", "Why did net revenue change over the last 30 days?"],
  ["ما أكبر ثلاث مخاطر الآن وما خطتك لها؟", "What are the three biggest risks right now, and your plan for them?"],
  ["اقترح أهدافًا للربع القادم بناءً على الأرقام الحالية.", "Propose objectives for next quarter from the current numbers."],
];

const FOLLOW_UPS: [string, string][] = [
  ["أي إدارة تحتاج تدخلي الآن؟", "Which department needs my attention now?"],
  ["لخّص هذا في ثلاث نقاط للإدارة.", "Summarise this in three points for the board."],
  ["ما الأرقام التي تدعم هذا الاستنتاج؟", "Which numbers back this conclusion?"],
];

type Thread = { thread_id: string; title: string | null; updated_at: string };
type Group = { key: string; label: string; items: Thread[] };

/** Today / yesterday / this week / older, newest first. */
function groupThreads(threads: Thread[], now: number, t: ReturnType<typeof useT>): Group[] {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const today = startOfToday.getTime();
  const day = 86_400_000;
  const buckets: Group[] = [
    { key: "today", label: t("اليوم", "Today"), items: [] },
    { key: "yesterday", label: t("أمس", "Yesterday"), items: [] },
    { key: "week", label: t("آخر 7 أيام", "Last 7 days"), items: [] },
    { key: "older", label: t("أقدم", "Older"), items: [] },
  ];
  for (const thread of threads) {
    const at = apiDate(thread.updated_at).getTime();
    const bucket = at >= today ? 0 : at >= today - day ? 1 : at >= today - 6 * day ? 2 : 3;
    buckets[bucket].items.push(thread);
  }
  return buckets.filter((bucket) => bucket.items.length);
}

/**
 * Conversation with the CEO agent: a history sidebar (search, grouped by day, archive) beside the
 * chat. The CEO reads and proposes; decisions happen on the strategy board.
 */
export function CeoChat({ chart }: { chart: OrgChart }) {
  const t = useT();
  const lang = useLang();
  const queryClient = useQueryClient();
  const { threadId, items, busy, reset, load, start, apply, fail } = useExecutiveChat();
  const threads = useQuery(executiveQueries.threads());
  const [draft, setDraft] = useState("");
  const [ghost, setGhost] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sidebar, setSidebar] = useState(false);
  const [now] = useState(() => Date.now());
  const abortRef = useRef<AbortController | null>(null);
  // The running turn's server id (Stop cancels it there) and whether the admin pressed Stop.
  const runRef = useRef<string | null>(null);
  const stopRef = useRef(false);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const titles = new Map<string, string>([
    [chart.ceo.key, chart.ceo.title],
    ...chart.departments.map((d) => [d.key, d.title] as [string, string]),
  ]);
  const title = (key: string) => titles.get(key) ?? key;

  useEffect(() => () => abortRef.current?.abort(), []);

  const list = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const all = (threads.data ?? []) as Thread[];
    return needle ? all.filter((thread) => (thread.title ?? "").toLowerCase().includes(needle)) : all;
  }, [threads.data, query]);
  const groups = groupThreads(list, now, t);

  async function openThread(id: string) {
    if (busy) return;
    try {
      const detail = await queryClient.fetchQuery(executiveQueries.thread(id));
      load(detail as unknown as AgentThreadDetail);
      setSidebar(false);
    } catch {
      toast.error(t("تعذر فتح المحادثة.", "Could not open the conversation."));
      return;
    }
    // The CEO may still be answering in this conversation (another tab, or before a reload): follow it.
    const [running] = await activeExecutiveTurns(id).catch(() => [] as AgentTurn[]);
    if (running && !useExecutiveChat.getState().busy && useExecutiveChat.getState().threadId === id) {
      await drive(start(running.message), { runId: running.run_id, message: running.message });
    }
  }

  /** Show a CEO turn still running on the server: its conversation, the message, the reply so far. */
  async function attach(turn: AgentTurn) {
    if (turn.thread_id) {
      try {
        load((await queryClient.fetchQuery(executiveQueries.thread(turn.thread_id))) as unknown as AgentThreadDetail);
      } catch {
        reset();
      }
    } else {
      reset();
    }
    await drive(start(turn.message), { runId: turn.run_id, message: turn.message });
  }

  /** Stop: cancel the turn on the server; before it has an id, drop the request. */
  function stop() {
    stopRef.current = true;
    const runId = runRef.current;
    if (runId) void cancelExecutiveTurn(runId).catch(() => abortRef.current?.abort());
    else abortRef.current?.abort();
  }

  async function archive(id: string) {
    try {
      await archiveExecutiveThread(id);
      if (id === threadId) reset();
      void queryClient.invalidateQueries({ queryKey: executiveKeys.threads() });
    } catch {
      toast.error(t("تعذرت الأرشفة.", "Could not archive."));
    }
  }

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setDraft("");
    setGhost(null);
    await drive(start(message), {
      start: (onFrame, signal) =>
        streamExecutiveTurn({ message, thread_id: useExecutiveChat.getState().threadId, locale: lang }, onFrame, signal),
      message,
    });
  }

  /** Run or attach to a durable CEO turn (it lives on the server: reconnects, survives a closed browser). */
  async function drive(
    agentId: string,
    how: {
      start?: (onFrame: (frame: TurnFrame<AgentEvent>) => void, signal: AbortSignal) => Promise<void>;
      runId?: string;
      message: string;
    },
  ) {
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    stopRef.current = false;
    runRef.current = how.runId ?? null;
    try {
      const outcome = await runDurableTurn<AgentEvent>({
        start: how.start,
        runId: how.runId,
        follow: followExecutiveTurn,
        signal: controller.signal,
        onRunId: (runId) => {
          runRef.current = runId;
          saveTurn(CEO_TURN_KEY, { runId, threadId: useExecutiveChat.getState().threadId, message: how.message, at: Date.now() });
        },
        onEvent: (event) => {
          if (event.type === "final" || event.type === "error") saveTurn(CEO_TURN_KEY, null);
          apply(agentId, event);
        },
      });
      if (!outcome.ended && useExecutiveChat.getState().busy && !controller.signal.aborted) fail(agentId, "interrupted");
    } catch (error) {
      if (controller.signal.aborted) {
        if (stopRef.current) fail(agentId, "stopped");
      } else if (error instanceof ApiError && error.status === 429) fail(agentId, "rate_limited");
      else fail(agentId, "failed");
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      runRef.current = null;
      // A turn may have drafted a strategy and asked for approval.
      void queryClient.invalidateQueries({ queryKey: executiveKeys.threads() });
      void queryClient.invalidateQueries({ queryKey: executiveKeys.strategies() });
      void queryClient.invalidateQueries({ queryKey: executiveKeys.messages() });
    }
  }

  // Coming back to the room (a reload, a browser closed while the CEO worked): attach to the turn this
  // browser sent, or open its conversation if it finished meanwhile.
  useEffect(() => {
    const saved = savedTurn(CEO_TURN_KEY);
    if (!saved || useExecutiveChat.getState().busy) return;
    void (async () => {
      const turn = await executiveTurn(saved.runId).catch(() => null);
      if (turn && (turn.status === "queued" || turn.status === "running")) {
        await attach(turn);
        return;
      }
      saveTurn(CEO_TURN_KEY, null);
      if (turn?.thread_id && useExecutiveChat.getState().items.length === 0) await openThread(turn.thread_id);
    })();
    // Once, when the room opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const starters = STARTERS.map(([ar, en]) => t(ar, en));
  const followUps = FOLLOW_UPS.map(([ar, en]) => t(ar, en));
  const turns = toTurns(items);
  const chatTurns: ChatTurn[] = turns.map((turn, index) => {
    const isLast = index === turns.length - 1;
    const previous = turn.user;
    return {
      id: turn.id,
      user: turn.user ? (
        <>
          {turn.summarised ? (
            <SummaryMarker
              label={lang === "ar" ? "تم تلخيص المحادثة السابقة" : "Earlier messages were summarised"}
              hint={
                lang === "ar"
                  ? "يقرأ الرئيس التنفيذي ملخصًا للرسائل الأقدم، ويقرأ ما بعد هذا الخط كما هو"
                  : "The CEO reads a summary of older messages and everything after this line word for word"
              }
            />
          ) : null}
          <UserBubble text={turn.user} fresh={isLast && busy} />
        </>
      ) : null,
      reply: turn.agent ? (
        <AgentReply
          item={turn.agent}
          title={title}
          latest={isLast}
          onRetry={isLast && !busy && previous ? () => void send(previous) : undefined}
          onAnswer={isLast && !busy ? (text) => void send(text) : undefined}
          after={
            isLast && !busy && turn.agent.status !== "running" && !turn.agent.question ? (
              <Suggestions followUp items={followUps} onPick={(text) => void send(text)} onHover={setGhost} label={t("اقتراحات للمتابعة", "Follow-up suggestions")} />
            ) : null
          }
        />
      ) : null,
    };
  });
  const current = (threads.data ?? []).find((thread) => thread.thread_id === threadId);

  return (
    <section className="ma-exec-ceo" style={agentStyle("ceo")} aria-label={t("الرئيس التنفيذي (وكيل)", "CEO agent")}>
      {/* History sidebar */}
      <aside className={cn("ma-exec-ceo__side", sidebar && "is-open")} aria-label={t("المحادثات السابقة", "Past conversations")}>
        <div className="flex items-center gap-2 p-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              reset();
              setSidebar(false);
              inputRef.current?.focus();
            }}
            className="flex h-10 flex-1 cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-control)] border border-line-strong bg-surface text-[13px] font-bold text-fg hover:bg-[var(--fill-soft)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Icon name="plus" className="size-4" />
            {t("محادثة جديدة", "New conversation")}
          </button>
        </div>
        <label className="relative mx-3 mb-2 block">
          <Search aria-hidden className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-fg-muted" />
          <input
            type="search"
            dir="auto"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("ابحث في المحادثات", "Search conversations")}
            aria-label={t("ابحث في المحادثات", "Search conversations")}
            className="h-9 w-full rounded-full border border-line bg-surface ps-9 pe-3 text-[13px] text-fg outline-none focus-visible:border-[var(--agent)]"
          />
        </label>
        <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {threads.isLoading ? <p className="m-0 p-3 text-[13px] text-fg-muted">{t("جارٍ التحميل…", "Loading…")}</p> : null}
          {!threads.isLoading && !list.length ? (
            <p className="m-0 p-3 text-[13px] text-fg-muted">
              {query ? t("لا نتائج.", "No matches.") : t("لا توجد محادثات بعد.", "No conversations yet.")}
            </p>
          ) : null}
          {groups.map((group) => (
            <div key={group.key} className="mb-2">
              <p className="m-0 px-2 pt-2 pb-1 text-[11.5px] font-bold text-fg-muted">{group.label}</p>
              <ul className="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-0.5 p-0">
                <AnimatePresence initial={false}>
                  {group.items.map((thread) => {
                    const active = thread.thread_id === threadId;
                    return (
                      <motion.li
                        key={thread.thread_id}
                        layout
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, height: 0 }}
                        className={cn("group relative flex min-w-0 items-center rounded-[var(--radius-control)]", active ? "bg-[color-mix(in_oklab,var(--agent)_16%,var(--surface))]" : "hover:bg-[var(--fill-soft)]")}
                      >
                        {active ? <span aria-hidden className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-[var(--agent)]" /> : null}
                        <button
                          type="button"
                          aria-current={active ? "true" : undefined}
                          onClick={() => void openThread(thread.thread_id)}
                          className="min-w-0 flex-1 cursor-pointer border-0 bg-transparent px-3 py-2 text-start text-fg"
                        >
                          <span dir="auto" className="block truncate text-[13px] leading-5 font-bold">{thread.title ?? t("بدون عنوان", "Untitled")}</span>
                          <span className="block text-[11.5px] leading-4 text-fg-muted" dir="auto">
                            {apiDate(thread.updated_at).toLocaleString(lang === "ar" ? "ar-EG-u-nu-latn" : "en-US", { dateStyle: "medium", timeStyle: "short" })}
                          </span>
                        </button>
                        <span className="opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                          <IconButton icon="trash" label={t("أرشفة المحادثة", "Archive conversation")} onClick={() => void archive(thread.thread_id)} />
                        </span>
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            </div>
          ))}
        </nav>
      </aside>

      {/* Chat */}
      <div className="ma-exec-ceo__main">
        <header className="flex items-center gap-3 border-b border-line px-4 py-3">
          <span className="ma-exec-ceo__toggle">
            <IconButton icon="history" label={t("المحادثات السابقة", "Past conversations")} aria-pressed={sidebar} onClick={() => setSidebar((value) => !value)} />
          </span>
          <span className="grid size-11 shrink-0 place-items-center rounded-full ma-bot-disc p-1 ring-2 ring-[var(--agent)]">
            <AgentBot mood={busy ? "thinking" : "idle"} className="size-full" />
          </span>
          <div className="min-w-0 flex-1">
            <strong className="block truncate text-[15px]">{chart.ceo.title}</strong>
            <span dir="auto" className="block truncate text-[12px] text-fg-muted">
              {current?.title ??
                t("يقرأ أرقام الشركة ويقترح؛ لا يُعتمد شيء إلا من لوحة الاستراتيجية.", "Reads the numbers and proposes; nothing takes effect until you approve it on the strategy board.")}
            </span>
          </div>
          {busy ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[color-mix(in_oklab,var(--agent)_18%,var(--surface))] px-2.5 py-1 text-[12px] font-bold">
              <span className="size-1.5 animate-pulse rounded-full bg-[var(--agent)]" />
              {t("يفكّر", "Thinking")}
            </span>
          ) : null}
        </header>

        <ChatThread
          live={busy}
          turns={chatTurns}
          labels={{ jump: t("إلى آخر الرسائل", "Jump to latest"), newReply: t("رد جديد", "New reply") }}
          empty={
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mx-auto flex max-w-xl flex-col items-center gap-4 pt-6 text-center">
              <AgentBot variant="full" className="size-36" />
              <div className="grid gap-1">
                <strong className="text-[18px]">{t("مرحبًا، أنا الرئيس التنفيذي", "Hi, I'm the CEO")}</strong>
                <p className="m-0 text-[13px] leading-relaxed text-fg-muted">
                  {t(
                    "اسأل عن أداء الشركة أو شارك رؤيتك. أقرأ مؤشرات كل الإدارات وأقترح الأهداف والخطط، ولا يُعتمد شيء إلا بموافقتك.",
                    "Ask how the company is doing or share your vision. I read every department's KPIs and propose objectives and plans; nothing takes effect without your approval.",
                  )}
                </p>
              </div>
              <Suggestions className="justify-center" items={starters} onPick={(text) => void send(text)} onHover={setGhost} label={t("اقتراحات", "Suggestions")} />
            </motion.div>
          }
        />

        <Composer
          value={draft}
          onChange={setDraft}
          onSend={(text) => void send(text)}
          onStop={stop}
          responding={busy}
          ghost={ghost}
          onPick={(index) => {
            const pool = items.length ? followUps : starters;
            if (pool[index]) void send(pool[index]);
          }}
          rtl={lang === "ar"}
          inputRef={inputRef}
          placeholder={t("اكتب للرئيس التنفيذي…", "Message the CEO…")}
          labels={{ message: t("رسالتك", "Your message"), send: t("إرسال", "Send"), stop: t("إيقاف", "Stop"), hint: t("↵ إرسال", "↵ send") }}
        />
      </div>
      {sidebar ? <button type="button" aria-label={t("إغلاق", "Close")} className="ma-exec-ceo__scrim" onClick={() => setSidebar(false)} /> : null}
    </section>
  );
}
