import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";

import { AgentBot } from "@/components/ai/agent-bot";
import { ChatVisuals } from "@/components/ai/chat-visual";
import { ChatThread, ReplyActions, SummaryMarker, Thinking, type ChatTurn } from "@/components/ai/chat-thread";
import { Composer } from "@/components/ai/composer";
import { Sources } from "@/components/ai/sources";
import { Suggestions } from "@/components/ai/suggestions";
import { TextLoading } from "@/components/ai/text-loading";
import { ToolCalls } from "@/components/ai/tool-calls";
import { IconButton } from "@/components/ui/kit";
import { Icon } from "@/components/ui/icon";
import { toast } from "@/components/ui/toast";
import {
  agentKeys,
  agentQueries,
  activeAgentTurns,
  agentTurn,
  archiveAgentThread,
  cancelAgentTurn,
  followAgentTurn,
  streamAgentTurn,
  type AgentEvent,
  type AgentQuestion,
  type AgentTurn,
  type AgentSpecialist,
  type MentionPart,
} from "@/lib/api/agents/agents";
import { ApiError } from "@/lib/api/client";
import { runDurableTurn, savedTurn, saveTurn, type TurnFrame } from "@/lib/api/agents/turn-stream";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { agentStyle, specialistForRoute } from "../agent-theme";
import { COPILOT_CHANGED_EVENT, pageRef } from "../page-context";
import { toTurns, useCopilot, type AgentItem } from "../store";
import { AgentMarkdown } from "./agent-markdown";
import { AttachButton, AttachPanel, ComposeRunner, PendingAttachments, UserMessage } from "./copilot-attach";
import { markersFor, replySources } from "../attachments";
import {
  MAX_MENTIONS,
  activeMention,
  insertMention,
  kindsFor,
  liveMentions,
  mentionHref,
  mentionKey,
  mentionLabel,
  mentionMarker,
} from "../mentions";
import { MentionMenu, PageMentionChip, PendingMentions, type MentionMenuHandle } from "./copilot-mentions";
import { EffortFooter, EffortPicker } from "./copilot-effort";
import { FileCard } from "./file-card";
import { QuestionForm } from "./question-form";
import { ProposalCard } from "./proposal-card";
import { ReplyChanges } from "./reply-changes";
import { mergeSuggestions, pageStarters, replyRules, type CopilotSuggestion } from "../suggestions";
import type { CopilotMention } from "../mentions";

/**
 * The Mastery assistant: one side panel, on every page. The admin just writes and mentions records; which
 * specialist works on a message (from the page, the record and the request), and what the specialists ask of
 * each other, happens on the server and is never shown here. The Executive room is where agents have names.
 */

function useSpecialists() {
  const lang = useLang();
  const specialists = useQuery({ ...agentQueries.specialists(lang), staleTime: 30 * 60_000 });
  const byKey = useMemo(() => {
    const map = new Map<string, AgentSpecialist>();
    for (const item of specialists.data ?? []) map.set(item.key, item);
    return map;
  }, [specialists.data]);
  return { specialists, byKey };
}

export function CopilotPanel() {
  const t = useT();
  const lang = useLang();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { open, setOpen, threadId, items, busy, newThread, loadThread, start, apply, fail } = useCopilot();
  const [attachOpen, setAttachOpen] = useState(false);
  const { specialists, byKey } = useSpecialists();
  const [draft, setDraft] = useState("");
  const [ghost, setGhost] = useState<string | null>(null);
  const [view, setView] = useState<"chat" | "history">("chat");
  const [expanded, setExpanded] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  // The running turn's server id (Stop cancels it there) and whether the admin pressed Stop.
  const runRef = useRef<string | null>(null);
  const stopRef = useRef(false);
  const restoredRef = useRef(false);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const menuRef = useRef<MentionMenuHandle | null>(null);
  const mentions = useCopilot((state) => state.mentions);
  const effort = useCopilot((state) => state.effort);
  const setEffort = useCopilot((state) => state.setEffort);
  const [caret, setCaret] = useState(0);
  // The `@` whose menu the admin closed with Escape: it stays closed until another `@` is typed.
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  // The record the current page is about: the default target of "edit this" (removable, or narrowed to a part).
  const pageQuery = useQuery({
    ...agentQueries.pageMention(location.pathname, lang === "ar" ? "ar" : "en"),
    enabled: open,
  });
  const [pageChoice, setPageChoice] = useState<{ route: string; removed: boolean; part?: MentionPart | null }>({
    route: location.pathname,
    removed: false,
  });
  const choice = pageChoice.route === location.pathname ? pageChoice : { route: location.pathname, removed: false };
  const pageHit = pageQuery.data;
  const pageMention: CopilotMention | null =
    pageHit && !choice.removed
      ? (() => {
          const path = choice.part !== undefined ? (choice.part?.path ?? null) : (pageHit.path ?? null);
          const partLabel = choice.part !== undefined ? (choice.part?.label ?? null) : (pageHit.part_label ?? null);
          const kind = pageHit.kind as CopilotMention["kind"];
          return { kind, ref: pageHit.ref, title: pageHit.title, href: mentionHref(kind, pageHit.ref, path), path, partLabel, page: true };
        })()
      : null;
  const threads = useQuery({
    ...agentQueries.threads(null),
    enabled: open && view === "history",
  });

  // Used for what the page suggests (examples, record kinds) only; it is never named.
  const pageAgent = specialistForRoute(specialists.data ?? [], location.pathname);
  const mentionKinds = useMemo(
    () => kindsFor(specialists.data ?? [], pageAgent),
    [specialists.data, pageAgent],
  );
  // An `@title` already picked is not a search: the menu opens again only on a new `@`.
  const typed = activeMention(draft, caret);
  const token = typed && mentions.some((item) => typed.query.startsWith(mentionLabel(item))) ? null : typed;
  const mentionOpen =
    open && view === "chat" && !busy && token !== null && mentionKinds.length > 0 &&
    dismissedAt !== token.start && mentions.length < MAX_MENTIONS;

  useEffect(() => {
    if (open && view === "chat") inputRef.current?.focus();
  }, [open, view]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const send = async (text: string, extra: CopilotMention[] = []) => {
    const message = text.trim();
    const attached = useCopilot.getState().attachments;
    if (!message || busy) return;
    if (attached.some((item) => item.status === "loading")) {
      toast.error(t("انتظر حتى يجهز المرفق", "Wait for the attachment to finish"));
      return;
    }
    const ready = attached.filter((item) => item.sourceId);
    const typedMentions = liveMentions(message, useCopilot.getState().mentions);
    const picked = [
      ...typedMentions,
      ...extra.filter((item) => !typedMentions.some((m) => mentionKey(m) === mentionKey(item))),
    ];
    // The page's record goes too, unless the admin removed it or picked that same record.
    const mentioned =
      pageMention && !picked.some((m) => m.kind === pageMention.kind && m.ref === pageMention.ref)
        ? [...picked, pageMention]
        : picked;
    setDraft("");
    useCopilot.getState().setMentions(() => []);
    setGhost(null);
    setView("chat");
    setAttachOpen(false);
    useCopilot.getState().setAttachments(() => []);
    const markers = [...mentioned.map(mentionMarker), markersFor(ready)].filter(Boolean).join("\n");
    const shown = markers ? `${message}\n\n${markers}` : message;
    const hint = useCopilot.getState().hint;
    const agentId = start(shown);
    const input = {
      message,
      thread_id: useCopilot.getState().threadId,
      specialist: hint,
      route: location.pathname,
      entity_ref: pageRef(location.pathname),
      locale: lang,
      attachments: ready.map((item) => item.sourceId as string),
      mentions: mentioned.map(({ kind, ref, title, path, page }) => ({
        kind,
        ref,
        title,
        ...(path ? { path } : {}),
        page: Boolean(page),
      })),
      effort: useCopilot.getState().effort,
    };
    await drive(agentId, {
      start: (onFrame, signal) => streamAgentTurn(input, onFrame, signal),
      message: shown,
    });
  };

  /**
   * Run or attach to a durable turn and stream it into `agentId`'s reply. The turn lives on the server: a
   * dropped connection reconnects, and a closed panel or browser finds it again from its saved run id.
   */
  const drive = async (
    agentId: string,
    how: {
      start?: (onFrame: (frame: TurnFrame<AgentEvent>) => void, signal: AbortSignal) => Promise<void>;
      runId?: string;
      message: string;
    },
  ) => {
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    stopRef.current = false;
    runRef.current = how.runId ?? null;
    let changed = false;
    try {
      const outcome = await runDurableTurn<AgentEvent>({
        start: how.start,
        runId: how.runId,
        follow: followAgentTurn,
        signal: controller.signal,
        onRunId: (runId) => {
          runRef.current = runId;
          saveTurn(ACTIVE_TURN_KEY, {
            runId,
            threadId: useCopilot.getState().threadId,
            message: how.message,
            at: Date.now(),
          });
        },
        onEvent: (event) => {
          if (event.type === "tool_result" && event.changed) changed = true;
          if (event.type === "run_started" && runRef.current) {
            const saved = savedTurn(ACTIVE_TURN_KEY);
            if (saved?.runId === runRef.current) saveTurn(ACTIVE_TURN_KEY, { ...saved, threadId: event.thread_id });
          }
          if (event.type === "final" || event.type === "error") saveTurn(ACTIVE_TURN_KEY, null);
          apply(agentId, event);
        },
      });
      if (!outcome.ended && useCopilot.getState().busy && !controller.signal.aborted) fail(agentId, "interrupted");
    } catch (error) {
      if (controller.signal.aborted) {
        if (stopRef.current) fail(agentId, "stopped");
      } else if (error instanceof ApiError && error.status === 429) fail(agentId, "rate_limited");
      else fail(agentId, "failed");
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      runRef.current = null;
      void queryClient.invalidateQueries({ queryKey: agentKeys.threads() });
      void queryClient.invalidateQueries({ queryKey: agentKeys.actions() });
      if (changed) {
        // The copilot saved something: refetch what the open page shows, and let editors that keep
        // their own state (the Studio) reload if they have no unsaved edits. The Studio's page and
        // README, and the Blog Studio's post, are skipped: they reload themselves (COPILOT_CHANGED_EVENT),
        // and a blind refetch would move their autosave revision under the editor, so the next autosave
        // would overwrite what the copilot wrote.
        void queryClient.invalidateQueries({
          refetchType: "active",
          predicate: (query) => {
            const [area, feature, kind] = query.queryKey as unknown[];
            if (area === "learning" && feature === "studio" && (kind === "page" || kind === "readme")) return false;
            return !(area === "marketing" && feature === "blog" && kind === "post");
          },
        });
        window.dispatchEvent(new CustomEvent(COPILOT_CHANGED_EVENT));
      }
    }
  };

  /** Show a turn that is still running on the server (its conversation, the message, the reply so far). */
  const attach = async (turn: AgentTurn) => {
    if (turn.thread_id) {
      try {
        loadThread(await queryClient.fetchQuery(agentQueries.thread(turn.thread_id)));
      } catch {
        newThread();
      }
    } else {
      newThread();
    }
    setView("chat");
    const agentId = start(turn.message);
    await drive(agentId, { runId: turn.run_id, message: turn.message });
  };

  /** Stop: cancel the turn on the server (it ends with a `stopped` error); before it has an id, drop the request. */
  const stop = () => {
    stopRef.current = true;
    const runId = runRef.current;
    if (runId) void cancelAgentTurn(runId).catch(() => abortRef.current?.abort());
    else abortRef.current?.abort();
  };

  // A page prepared a message (the Studio's "write with AI"): fill it in, and send it when asked.
  const onCompose = (text: string, now: boolean) => {
    setView("chat");
    if (now) void send(text);
    else setDraft(text);
  };

  const openThread = async (id: string) => {
    try {
      loadThread(await queryClient.fetchQuery(agentQueries.thread(id)));
      setView("chat");
    } catch {
      toast.error(t("تعذر فتح المحادثة", "Could not open the conversation"));
      return;
    }
    // A reply still being written in this conversation (sent from another tab, or before a reload): follow it.
    const [running] = await activeAgentTurns(id).catch(() => [] as AgentTurn[]);
    if (running && !useCopilot.getState().busy && useCopilot.getState().threadId === id) {
      const agentId = start(running.message);
      await drive(agentId, { runId: running.run_id, message: running.message });
    }
  };

  // Opening the panel after a reload, or in a browser that was closed while the agent worked: attach to the
  // turn this browser sent (it kept running on the server), or show its conversation if it already finished.
  useEffect(() => {
    if (!open || restoredRef.current) return;
    restoredRef.current = true;
    const saved = savedTurn(ACTIVE_TURN_KEY);
    if (!saved || useCopilot.getState().busy) return;
    void (async () => {
      const turn = await agentTurn(saved.runId).catch(() => null);
      if (turn && (turn.status === "queued" || turn.status === "running")) {
        await attach(turn);
        return;
      }
      saveTurn(ACTIVE_TURN_KEY, null);
      if (turn?.thread_id && useCopilot.getState().items.length === 0) await openThread(turn.thread_id);
    })();
    // Runs when the panel opens; attach/openThread read the store directly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const archive = async (id: string) => {
    await archiveAgentThread(id).catch(() => undefined);
    if (id === threadId) newThread();
    void queryClient.invalidateQueries({ queryKey: agentKeys.threads() });
  };

  // Starters: what fits this page first, then one example of everything else the assistant can do.
  const examples = [
    ...(pageAgent ? byKey.get(pageAgent)?.examples.slice(0, 2) ?? [] : []),
    ...(specialists.data ?? []).filter((s) => s.key !== pageAgent && s.tools).flatMap((s) => s.examples.slice(0, 1)),
  ];
  const asked = items.filter((item) => item.kind === "user").map((item) => (item as { text: string }).text);
  const onPage = pageStarters(location.pathname, t);
  const starters = mergeSuggestions([onPage, examples], [], 4).map((item) => item.text);
  const turns = toTurns(items);
  const lastAgent = turns.at(-1)?.agent;
  // Under the last reply: the agent's own next steps, then what the reply did, then the page and examples.
  const followUpItems: CopilotSuggestion[] = lastAgent
    ? mergeSuggestions([lastAgent.suggestions ?? [], replyRules(lastAgent, t), onPage, examples], asked)
    : [];
  const followUps = followUpItems.map((item) => item.text);
  const sendSuggestion = (text: string) => {
    const mention = followUpItems.find((item) => item.text === text)?.mention;
    void send(text, mention ? [mention] : []);
  };

  const chatTurns: ChatTurn[] = turns.map((turn, index) => {
    const isLast = index === turns.length - 1;
    const previous = turn.user;
    return {
      id: turn.id,
      user: turn.user ? (
        <>
          {turn.summarised ? (
            <SummaryMarker
              label={t("تم تلخيص المحادثة السابقة", "Earlier messages were summarised")}
              hint={t(
                "يقرأ المساعد ملخصًا للرسائل الأقدم، ويقرأ ما بعد هذا الخط كما هو",
                "The assistant reads a summary of older messages and everything after this line word for word",
              )}
            />
          ) : null}
          <UserMessage text={turn.user} fresh={isLast && busy} />
        </>
      ) : null,
      reply: turn.agent ? (
        <AgentReply
          item={turn.agent}
          latest={isLast}
          onRetry={isLast && !busy && previous ? () => void send(previous) : undefined}
          onAnswer={isLast && !busy ? (text) => void send(text) : undefined}
          after={
            isLast && !busy && turn.agent.status !== "running" && !turn.agent.question && followUps.length ? (
              <Suggestions
                followUp
                items={followUps}
                onPick={sendSuggestion}
                onHover={setGhost}
                label={t("اقتراحات للمتابعة", "Follow-up suggestions")}
              />
            ) : null
          }
        />
      ) : null,
    };
  });

  const headerTitle = t("مساعد ماستري", "Mastery assistant");
  const headerText = t("يعرف الصفحة المفتوحة ويعمل بصلاحياتك.", "Knows the page you are on and works with your permissions.");

  if (!open) return null;

  return (
    <aside
      className={cn("ma-agent", expanded && "is-expanded")}
      style={agentStyle("concierge")}
      aria-label={headerTitle}
    >
      <header className="flex items-center gap-3 border-b border-line px-3 py-2.5">
        <span className="grid size-11 shrink-0 place-items-center rounded-full ma-bot-disc p-1 ring-2 ring-[var(--agent)]">
          <AgentBot mood={busy ? "thinking" : "idle"} className="size-full" />
        </span>
        <div className="min-w-0 flex-1">
          <strong className="block truncate text-[15px] leading-5">{headerTitle}</strong>
          <span className="block truncate text-[12px] text-fg-muted" title={headerText}>{headerText}</span>
        </div>
        <IconButton
          icon="history"
          label={t("المحادثات السابقة", "Past conversations")}
          aria-pressed={view === "history"}
          onClick={() => setView((value) => (value === "history" ? "chat" : "history"))}
        />
        <IconButton
          icon="plus"
          label={t("محادثة جديدة", "New conversation")}
          onClick={() => {
            // The running turn goes on and lands in its own conversation; this panel just lets go of it.
            abortRef.current?.abort();
            saveTurn(ACTIVE_TURN_KEY, null);
            newThread();
            setView("chat");
          }}
        />
        <IconButton
          icon="panel"
          aria-pressed={expanded}
          label={expanded ? t("تصغير اللوحة", "Narrow panel") : t("توسيع اللوحة", "Wide panel")}
          onClick={() => setExpanded((value) => !value)}
        />
        <IconButton icon="x" label={t("إغلاق", "Close")} onClick={() => setOpen(false)} />
      </header>

      {view === "history" ? (
        <History
          threads={threads.data ?? []}
          loading={threads.isLoading}
          currentId={threadId}
          onOpen={(id) => void openThread(id)}
          onArchive={(id) => void archive(id)}
        />
      ) : (
        <ChatThread
          live={busy}
          turns={chatTurns}
          labels={{ jump: t("إلى آخر الرسائل", "Jump to latest"), newReply: t("رد جديد", "New reply") }}
          empty={
            <Welcome
              unavailable={specialists.isError}
              starters={starters}
              onPick={(text) => void send(text)}
              onHover={setGhost}
            />
          }
        />
      )}

      <ComposeRunner onCompose={onCompose} />
      <AttachPanel open={attachOpen} onClose={() => setAttachOpen(false)} />
      <Composer
        value={draft}
        onChange={setDraft}
        onSend={(text) => void send(text)}
        onStop={stop}
        responding={busy}
        ghost={ghost}
        onPick={(index) => {
          const pool = items.length ? (lastAgent?.status === "running" ? [] : followUps) : starters;
          if (pool[index]) sendSuggestion(pool[index]);
        }}
        above={
          <>
            {pageMention ? (
              <PageMentionChip
                mention={pageMention}
                onRemove={() => setPageChoice({ route: location.pathname, removed: true })}
                onPart={(part) => setPageChoice({ route: location.pathname, removed: false, part })}
              />
            ) : null}
            <PendingMentions
              items={mentions}
              onRemove={(item) => {
                useCopilot.getState().setMentions((list) => list.filter((m) => mentionKey(m) !== mentionKey(item)));
                const label = mentionLabel(item);
                setDraft((text) => text.replace(`@${label} `, "").replace(`@${label}`, ""));
              }}
            />
            <PendingAttachments />
          </>
        }
        overlay={
          mentionOpen && token ? (
            <MentionMenu
              ref={menuRef}
              query={token.query}
              kinds={mentionKinds}
              picked={mentions}
              onClose={() => setDismissedAt(token.start)}
              onPick={(hit, part) => {
                const item: CopilotMention = {
                  kind: hit.kind,
                  ref: hit.ref,
                  title: hit.title,
                  href: part ? mentionHref(hit.kind, hit.ref, part.path) : hit.href || mentionHref(hit.kind, hit.ref),
                  path: part?.path ?? null,
                  partLabel: part?.label ?? null,
                };
                const next = insertMention(draft, token, mentionLabel(item));
                setDraft(next.text);
                setCaret(next.caret);
                useCopilot.getState().setMentions((list) =>
                  list.some((m) => mentionKey(m) === mentionKey(item)) ? list : [...list, item],
                );
                requestAnimationFrame(() => {
                  const el = inputRef.current;
                  if (!el) return;
                  el.focus();
                  el.setSelectionRange(next.caret, next.caret);
                });
              }}
            />
          ) : null
        }
        onCaret={(position) => {
          setCaret(position);
          if (dismissedAt !== null && activeMention(inputRef.current?.value ?? "", position)?.start !== dismissedAt) {
            setDismissedAt(null);
          }
        }}
        onKeyFirst={(event) => (mentionOpen ? (menuRef.current?.onKey(event) ?? false) : false)}
        start={
          <>
            <AttachButton open={attachOpen} onToggle={() => setAttachOpen((value) => !value)} disabled={busy} />
            <EffortPicker
              value={effort}
              max={specialists.data?.[0]?.max_effort ?? "high"}
              onChange={(value) => setEffort(value)}
              disabled={busy}
            />
          </>
        }
        rtl={lang === "ar"}
        inputRef={inputRef}
        placeholder={
          mentionKinds.length
            ? t("اكتب طلبك… أو @ لذكر سجل", "Ask something… or @ to mention a record")
            : t("اكتب طلبك…", "Ask something…")
        }
        labels={{
          message: t("رسالتك", "Your message"),
          send: t("إرسال", "Send"),
          stop: t("إيقاف", "Stop"),
          hint: t("↵ إرسال", "↵ send"),
        }}
      />
    </aside>
  );
}

function Welcome({
  unavailable,
  starters,
  onPick,
  onHover,
}: {
  unavailable: boolean;
  starters: string[];
  onPick: (text: string) => void;
  onHover: (text: string | null) => void;
}) {
  const t = useT();
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="flex flex-col items-center gap-4 pt-4 text-center"
    >
      <AgentBot variant="full" mood="idle" className="size-32" />
      <div className="grid gap-1">
        <strong className="text-[17px]">
          {t("كيف أساعدك اليوم؟", "How can I help today?")}
        </strong>
        <p className="m-0 text-[13px] leading-relaxed text-fg-muted">
          {t(
            "اطلب ما تريد من أي صفحة: الطلبات والعملاء والكتالوج والعروض والتسويق. اكتب @ لذكر سجل، وأعمل بصلاحياتك فقط.",
            "Ask for anything from any page: orders, customers, the catalog, offers, marketing. Type @ to mention a record. I act only with your permissions.",
          )}
        </p>
        <p className="m-0 text-[12px] text-fg-muted">
          {t("أي نشر أو إجراء مالي أو رسالة لعميل تنتظر موافقتك.", "Anything that publishes, moves money or messages a customer waits for your approval.")}
        </p>
      </div>
      {unavailable ? <p className="m-0 text-[13px] text-fg-muted">{t("المساعد غير متاح حاليًا.", "The copilot is not available right now.")}</p> : null}
      {starters.length ? (
        <Suggestions className="justify-center" items={starters} onPick={onPick} onHover={onHover} label={t("اقتراحات", "Suggestions")} />
      ) : null}
    </motion.div>
  );
}

function History({
  threads,
  loading,
  currentId,
  onOpen,
  onArchive,
}: {
  threads: { thread_id: string; title: string | null; updated_at: string }[];
  loading: boolean;
  currentId: string | null;
  onOpen: (id: string) => void;
  onArchive: (id: string) => void;
}) {
  const t = useT();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {loading ? <p className="m-0 p-3 text-[13px] text-fg-muted">{t("جارٍ التحميل…", "Loading…")}</p> : null}
        {!loading && threads.length === 0 ? (
          <p className="m-0 p-3 text-[13px] text-fg-muted">{t("لا توجد محادثات بعد.", "No conversations yet.")}</p>
        ) : null}
        <ul className="m-0 grid list-none gap-0.5 p-0">
          {threads.map((thread) => (
            <li
              key={thread.thread_id}
              className={cn(
                "group flex items-center gap-1 rounded-[var(--radius-control)] hover:bg-[var(--fill-soft)]",
                thread.thread_id === currentId && "bg-[var(--fill-soft)]",
              )}
            >
              <button
                type="button"
                onClick={() => onOpen(thread.thread_id)}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 border-0 bg-transparent px-2 py-2 text-start text-fg"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-full ma-bot-disc ring-1 ring-[var(--agent)]">
                  <AgentBot className="size-7" />
                </span>
                <span className="grid min-w-0">
                  <span dir="auto" className="truncate text-[13px] font-bold">{thread.title ?? t("بدون عنوان", "Untitled")}</span>
                  <span className="truncate text-[12px] text-fg-muted">
                    {formatDateTime(thread.updated_at)}
                  </span>
                </span>
              </button>
              <IconButton icon="trash" label={t("أرشفة", "Archive")} onClick={() => onArchive(thread.thread_id)} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** This browser's running copilot turn (found again after a reload or a closed browser). */
const ACTIVE_TURN_KEY = "mastery.copilot.active-turn";

const ERRORS: Record<string, [string, string]> = {
  unavailable: ["لا يوجد نموذج متاح الآن. حاول لاحقًا.", "No model is available right now. Try again later."],
  rate_limited: ["طلبات كثيرة. انتظر دقيقة ثم حاول.", "Too many requests. Wait a minute and try again."],
  stopped: ["أوقفت الطلب.", "You stopped this request."],
  interrupted: ["انقطع الاتصال قبل اكتمال الرد.", "The connection dropped before the answer finished."],
  no_answer: ["لم أصل إلى إجابة. أعد صياغة الطلب.", "I did not reach an answer. Try rephrasing."],
  not_found: ["المحادثة غير موجودة.", "Conversation not found."],
  forbidden: ["لم تعد لديك صلاحية استخدام المساعد.", "You no longer have access to the assistant."],
};

/**
 * One reply: the tools it used, its answer and any proposals. With `title` (the Executive room) it also shows
 * which agents worked on it, each in its colour; without it (the copilot) every reply is the one assistant's.
 */
export function AgentReply({
  item,
  title,
  latest = true,
  onRetry,
  onAnswer,
  after,
}: {
  item: AgentItem;
  title?: (key: string) => string;
  latest?: boolean;
  onRetry?: () => void;
  /** Sends a picked option as the admin's answer to the agent's question (latest reply only). */
  onAnswer?: (text: string) => void;
  after?: React.ReactNode;
}) {
  const t = useT();
  const lang = useLang();
  const running = item.status === "running";
  const error = item.error ? ERRORS[item.error] ?? ["تعذر إكمال الطلب.", "The request could not be completed."] : null;
  const path = !title ? [""] : item.handoffs.length ? [item.handoffs[0].from, ...item.handoffs.map((handoff) => handoff.to)] : [item.specialist];
  return (
    <div
      className="group/reply flex flex-col gap-2"
      style={agentStyle((title && item.specialist) || "concierge")}
      data-testid="agent-reply"
      data-status={item.status}
    >
      <div className="flex flex-wrap items-center gap-1.5 text-[12px] font-bold text-fg-muted">
        <span className="grid size-6 place-items-center rounded-full ma-bot-disc ring-1 ring-[var(--agent)]">
          <AgentBot mood={running ? "thinking" : "idle"} className="size-5" />
        </span>
        {path.map((key, index) => (
          <span
            key={`${key}-${index}`}
            style={agentStyle(key || "concierge")}
            title={index ? item.handoffs[index - 1].note ?? undefined : undefined}
            className="inline-flex items-center gap-1"
          >
            {index ? <Icon name="arrowForward" className="ma-icon-dir size-3" /> : null}
            <span className="size-1.5 rounded-full bg-[var(--agent)]" aria-hidden="true" />
            {key && title ? title(key) : t("مساعد ماستري", "Mastery assistant")}
          </span>
        ))}
      </div>
      <ToolCalls
        running={running}
        calls={item.steps.map((step) => ({
          id: step.id,
          name: step.name.replace(/_/, "."),
          label: step.label ? (lang === "ar" ? step.label.ar : step.label.en) : undefined,
          status: step.status,
          startedAt: step.startedAt,
          endedAt: step.endedAt,
          result:
            step.skipped === "duplicate" || step.skipped === "reused"
              ? t("نتيجة محفوظة", "Saved result")
              : step.skipped === "skipped"
                ? t("تم التخطي", "Skipped")
                : typeof step.count === "number"
                  ? String(step.count)
                  : undefined,
          error: step.error,
        }))}
        labels={{
          working: t("يعمل…", "Working…"),
          used: (count, failed) =>
            t(`أنجز ${count === 1 ? "خطوة واحدة" : count === 2 ? "خطوتين" : `${count} خطوات`}${failed ? `، تعذّر ${failed}` : ""}`,
              `${count} ${count === 1 ? "step" : "steps"}${failed ? `, ${failed} failed` : ""}`),
          failed: t("تعذر", "Failed"),
        }}
      />
      {running ? (
        <Thinking>
          <TextLoading
            showElapsed
            label={t("يعمل على طلبك", "Working on your request")}
            texts={
              item.thought
                ? [item.thought]
                : [t("يقرأ طلبك…", "Reading your request…"), t("يجمع البيانات…", "Gathering the data…"), t("يراجع النتائج…", "Checking the results…")]
            }
          />
        </Thinking>
      ) : null}
      {item.question && !running ? (
        <QuestionCard question={item.question} onAnswer={latest ? onAnswer : undefined} />
      ) : item.answer ? (
        <motion.div
          initial={{ opacity: 0, filter: "blur(4px)", y: 4 }}
          animate={{ opacity: 1, filter: "blur(0px)", y: 0 }}
          transition={{ duration: 0.4, ease: [0.23, 1, 0.32, 1] }}
          className="text-[14.5px] leading-7 text-fg"
        >
          <AgentMarkdown text={item.answer} />
        </motion.div>
      ) : null}
      {item.visuals?.length ? (
        <ChatVisuals
          visuals={item.visuals}
          sourceLabel={(source) => {
            if (source === "admin_message") return t("بيانات من رسالتك", "Numbers from your message");
            const step = item.steps.find((candidate) => candidate.name.replace(/\./g, "_") === source.replace(/\./g, "_"));
            return step?.label ? (lang === "ar" ? step.label.ar : step.label.en) : undefined;
          }}
        />
      ) : null}
      {item.files?.length ? (
        <div className="grid gap-2">
          {item.files.map((file) => (
            <FileCard key={file.id} file={file} />
          ))}
        </div>
      ) : null}
      {error && item.status === "error" ? (
        <p className="m-0 flex items-center gap-2 text-[13px] text-[var(--danger)]">
          <Icon name="alert" className="size-4" />
          {t(error[0], error[1])}
        </p>
      ) : null}
      {!running ? <ReplyChanges steps={item.steps} /> : null}
      {!running ? (
        <Sources
          sources={replySources(item.steps)}
          label={(count) => t(count === 1 ? "مصدر واحد" : `${count} مصادر`, count === 1 ? "1 source" : `${count} sources`)}
        />
      ) : null}
      {item.proposals.map((action) => (
        <ProposalCard key={action.action_id} action={action} />
      ))}
      {!running ? <EffortFooter effort={item.effort} durationMs={item.durationMs} costUsd={item.costUsd} /> : null}
      {!running && (item.answer || onRetry) ? (
        <ReplyActions
          text={item.answer ?? ""}
          alwaysShown={latest}
          onRetry={onRetry}
          labels={{ copy: t("نسخ", "Copy"), copied: t("نُسخ", "Copied"), retry: t("أعد المحاولة", "Retry") }}
        />
      ) : null}
      {after}
    </div>
  );
}

/** The agent's clarifying question: options answer with one click, a form asks several, or the admin types a reply. */
function QuestionCard({ question, onAnswer }: { question: AgentQuestion; onAnswer?: (text: string) => void }) {
  const t = useT();
  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.23, 1, 0.32, 1] }}
      className="grid gap-2.5 rounded-2xl border border-[color-mix(in_oklab,var(--agent)_45%,var(--line))] bg-[color-mix(in_oklab,var(--agent)_8%,var(--surface))] p-3.5"
      role="group"
      aria-label={t("سؤال من المساعد", "A question from the assistant")}
    >
      <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-fg-muted">
        <Icon name="info" className="size-3.5 text-[var(--agent)]" />
        {t("أحتاج توضيحًا قبل المتابعة", "I need a detail before I go on")}
      </span>
      <div dir="auto" className="text-[14.5px] leading-7 text-fg">
        <AgentMarkdown text={question.question} />
      </div>
      {question.options.length ? (
        <div className="flex flex-wrap gap-2">
          {question.options.map((option) => (
            <button
              key={option}
              type="button"
              dir="auto"
              disabled={!onAnswer}
              onClick={() => onAnswer?.(option)}
              className="cursor-pointer rounded-full border border-[color-mix(in_oklab,var(--agent)_55%,var(--line))] bg-surface px-3.5 py-1.5 text-[13px] font-bold text-fg transition-colors hover:bg-[color-mix(in_oklab,var(--agent)_18%,var(--surface))] focus-visible:outline-2 focus-visible:outline-[var(--focus)] disabled:cursor-default disabled:opacity-60"
            >
              {option}
            </button>
          ))}
        </div>
      ) : null}
      {question.fields?.length ? <QuestionForm fields={question.fields} onAnswer={onAnswer} /> : null}
      {onAnswer && !question.fields?.length ? (
        <span className="text-[12px] text-fg-muted">
          {question.options.length
            ? t("اختر إجابة أو اكتب إجابتك في الرسالة.", "Pick an answer or type your own.")
            : t("اكتب إجابتك في الرسالة.", "Type your answer below.")}
        </span>
      ) : null}
    </motion.div>
  );
}

/** Topbar button: the assistant. Hidden when the agents are off or the admin may not use them. */
export function CopilotButton() {
  const t = useT();
  const lang = useLang();
  const setOpen = useCopilot((state) => state.setOpen);
  const open = useCopilot((state) => state.open);
  const available = useQuery({ ...agentQueries.specialists(lang), staleTime: 30 * 60_000 });
  const pending = useQuery({
    ...agentQueries.actions({ status: "proposed", limit: 50 }),
    enabled: available.isSuccess,
    refetchInterval: 60_000,
  });
  if (!available.isSuccess) return null;
  const count = pending.data?.length ?? 0;
  return (
    <button
      type="button"
      className={cn("ma-agent-trigger", open && "is-open")}
      onClick={() => setOpen(!open)}
      aria-expanded={open}
      aria-keyshortcuts="Control+J"
      title={t("مساعد ماستري (Ctrl+J)", "Mastery assistant (Ctrl+J)")}
      style={agentStyle("concierge")}
    >
      <span className="ma-agent-trigger__bot"><AgentBot className="size-full" /></span>
      <span>{t("المساعد", "Assistant")}</span>
      {count ? <span className="ma-agent-trigger__count" aria-label={t("موافقات بانتظارك", "approvals waiting")}>{count}</span> : null}
    </button>
  );
}

/** The assistant, floating at the bottom of every page. It is the same one everywhere: the page only changes what it knows. */
export function AgentLauncher() {
  const t = useT();
  const { specialists } = useSpecialists();
  const open = useCopilot((state) => state.open);
  const busy = useCopilot((state) => state.busy);
  const setOpen = useCopilot((state) => state.setOpen);
  if (open || !specialists.data?.some((item) => item.tools > 0)) return null;
  const label = t("اسأل مساعد ماستري", "Ask the Mastery assistant");
  return (
    <button
      type="button"
      className="ma-agent-launcher"
      style={agentStyle("concierge")}
      onClick={() => setOpen(true)}
      aria-label={label}
    >
      <span className="ma-agent-launcher__bot">
        <AgentBot mood={busy ? "thinking" : "idle"} className="size-full" />
      </span>
      <span className="ma-agent-launcher__label">{label}</span>
    </button>
  );
}
