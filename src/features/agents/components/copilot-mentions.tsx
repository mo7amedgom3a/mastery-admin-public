/* oxlint-disable react/only-export-components */
/**
 * The copilot's `@` menu and mention chips. Typing `@` lists the records the selected agent works with
 * (`mention_kinds`, narrowed by the admin's permissions): recent ones first, then whatever matches the
 * text. Picked records become chips; the server checks each one again before the agent sees it.
 */
import { forwardRef, useEffect, useId, useImperativeHandle, useMemo, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, MapPin, X } from "lucide-react";

import { Icon } from "@/components/ui/icon";
import { searchQueries, type AdminSearchHit, type AdminSearchKind } from "@/lib/api";
import { agentQueries, type MentionPart } from "@/lib/api/agents/agents";
import { cn } from "@/lib/cn";
import { useLang, useT } from "@/lib/i18n";
import { KIND_META, searchCachedResources } from "@/lib/search/admin-kinds";
import { mentionKey, mentionLabel, parseMentionQuery, PART_KINDS, type CopilotMention } from "../mentions";

export type MentionMenuHandle = { onKey: (event: KeyboardEvent<HTMLTextAreaElement>) => boolean };

const PER_KIND = 4;

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

export const MentionMenu = forwardRef<
  MentionMenuHandle,
  {
    query: string;
    kinds: AdminSearchKind[];
    /** The agent the records belong to, for the header (null = automatic). */
    agentTitle: string | null;
    picked: CopilotMention[];
    /** A record, or one of its parts (`studio.header`) when the admin opened the record's parts. */
    onPick: (hit: AdminSearchHit, part?: MentionPart) => void;
    onClose: () => void;
  }
>(function MentionMenu({ query, kinds, agentTitle, picked, onPick, onClose }, ref) {
  const t = useT();
  const lang = useLang();
  const listId = useId();
  const queryClient = useQueryClient();
  const parsed = useMemo(() => parseMentionQuery(query, kinds), [query, kinds]);
  const term = useDebounced(parsed.q, 120);
  const wanted = parsed.kinds.join(",");
  const search = useQuery({
    ...searchQueries.admin({ q: term, kinds: wanted, limit_per_kind: PER_KIND, ...(term ? {} : { recent: true }) }),
    enabled: parsed.kinds.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });

  // Records already in the cache show at once; the API's come in after (de-duplicated, grouped by kind).
  const groups = useMemo(() => {
    const allowed = new Set<string>(parsed.kinds);
    const taken = new Set(picked.filter((item) => !item.path).map((item) => `${item.kind}:${item.ref}`));
    const seen = new Set<string>();
    const byKind = new Map<AdminSearchKind, AdminSearchHit[]>();
    const cached = parsed.q ? searchCachedResources(queryClient, parsed.q) : [];
    for (const hit of [...(search.data?.items ?? []), ...cached]) {
      const key = `${hit.kind}:${hit.ref}`;
      if (!allowed.has(hit.kind) || seen.has(key) || taken.has(key)) continue;
      seen.add(key);
      const list = byKind.get(hit.kind) ?? [];
      if (list.length < PER_KIND) byKind.set(hit.kind, [...list, hit]);
    }
    return parsed.kinds
      .filter((kind) => byKind.has(kind))
      .reduce<{ kind: AdminSearchKind; hits: AdminSearchHit[]; offset: number }[]>((list, kind) => {
        const last = list.at(-1);
        return [...list, { kind, hits: byKind.get(kind) ?? [], offset: last ? last.offset + last.hits.length : 0 }];
      }, []);
  }, [parsed, picked, queryClient, search.data]);
  const flat = useMemo(() => groups.flatMap((group) => group.hits), [groups]);
  // The highlighted row; it goes back to the first one whenever the query changes.
  const [cursor, setCursor] = useState({ query, at: 0 });
  const active = cursor.query === query ? cursor.at : 0;
  const setActive = (update: (value: number) => number) => setCursor({ query, at: update(active) });
  const index = flat.length ? Math.min(active, flat.length - 1) : -1;

  // The record whose parts are open (→ on a row, or its chevron); ← goes back to the records.
  const [drill, setDrill] = useState<{ query: string; hit: AdminSearchHit } | null>(null);
  const open = drill && drill.query === query ? drill.hit : null;
  const parts = useQuery({
    ...agentQueries.mentionParts(open?.kind ?? "", open?.ref ?? "", lang === "ar" ? "ar" : "en"),
    enabled: Boolean(open),
  });
  const partRows: (MentionPart | null)[] = open ? [null, ...(parts.data?.parts ?? [])] : [];
  const [partCursor, setPartCursor] = useState(0);
  const partIndex = partRows.length ? Math.min(partCursor, partRows.length - 1) : -1;
  const forward = lang === "ar" ? "ArrowLeft" : "ArrowRight";
  const back = lang === "ar" ? "ArrowRight" : "ArrowLeft";
  const openParts = (hit: AdminSearchHit) => {
    setPartCursor(0);
    setDrill({ query, hit });
  };

  useImperativeHandle(ref, () => ({
    onKey: (event) => {
      if (event.nativeEvent.isComposing) return false;
      if (event.key === "Escape") {
        // Close the menu only: the panel also closes on Escape (a window listener).
        event.preventDefault();
        event.stopPropagation();
        if (open) setDrill(null);
        else onClose();
        return true;
      }
      if (open) {
        if (event.key === back) {
          event.preventDefault();
          setDrill(null);
          return true;
        }
        if (!partRows.length) return false;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          const step = event.key === "ArrowDown" ? 1 : -1;
          setPartCursor((partIndex + step + partRows.length) % partRows.length);
          return true;
        }
        if ((event.key === "Enter" && !event.shiftKey) || event.key === "Tab") {
          event.preventDefault();
          onPick(open, partRows[partIndex] ?? undefined);
          setDrill(null);
          return true;
        }
        return false;
      }
      if (!flat.length) return false;
      if (event.key === forward && PART_KINDS.has(flat[index].kind)) {
        event.preventDefault();
        openParts(flat[index]);
        return true;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        setActive((value) => (Math.min(value, flat.length - 1) + step + flat.length) % flat.length);
        return true;
      }
      if ((event.key === "Enter" && !event.shiftKey) || event.key === "Tab") {
        event.preventDefault();
        onPick(flat[index]);
        return true;
      }
      return false;
    },
  }));

  const loading = search.isFetching && !flat.length;
  const label = (kind: AdminSearchKind) => (lang === "ar" ? KIND_META[kind].ar : KIND_META[kind].en);
  const header = agentTitle
    ? t(`سجلات ${agentTitle}`, `${agentTitle} records`)
    : t("سجلات لذكرها", "Records to mention");

  return (
    <div
      className="absolute inset-x-3 bottom-full z-20 mb-1 overflow-hidden rounded-[18px] bg-surface ring-1 ring-line"
      onMouseDown={(event) => event.preventDefault()}
    >
      <div className="flex items-center gap-2 border-b border-line px-3 py-2 text-[12px] text-fg-muted">
        <span className="size-2 rounded-full bg-[var(--agent)]" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">{header}</span>
        <kbd className="rounded-[5px] border border-line px-1 text-[10.5px]">esc</kbd>
      </div>
      {open ? (
        <div>
          <button
            type="button"
            onClick={() => setDrill(null)}
            className="flex w-full cursor-pointer items-center gap-1.5 border-0 border-b border-line bg-transparent px-3 py-2 text-start text-[12.5px] text-fg-muted hover:text-fg"
          >
            <ChevronLeft className="size-3.5 rtl:rotate-180" aria-hidden="true" />
            <span dir="auto" className="min-w-0 flex-1 truncate">{open.title}</span>
          </button>
          <ul role="listbox" aria-label={t("أجزاء السجل", "Record parts")} className="m-0 max-h-72 list-none overflow-y-auto p-1">
            {partRows.map((part, at) => (
              <li
                key={part?.path ?? "whole"}
                role="option"
                aria-selected={at === partIndex}
                onMouseEnter={() => setPartCursor(at)}
                onClick={() => {
                  onPick(open, part ?? undefined);
                  setDrill(null);
                }}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-[12px] px-2.5 py-1.5 text-[13px] text-fg",
                  at === partIndex && "bg-[color-mix(in_oklab,var(--agent)_14%,transparent)]",
                )}
              >
                <span dir="auto" className="min-w-0 flex-1 truncate">
                  {part ? part.label : t("السجل كاملًا", "The whole record")}
                </span>
              </li>
            ))}
          </ul>
          {parts.isFetching && partRows.length <= 1 ? (
            <p className="m-0 px-3 py-2 text-[12px] text-fg-muted">{t("جارٍ التحميل…", "Loading…")}</p>
          ) : null}
        </div>
      ) : null}
      <ul id={listId} role="listbox" aria-label={header} hidden={Boolean(open)} className="m-0 max-h-72 list-none overflow-y-auto p-1">
        {groups.map((group) => (
          <li key={group.kind} role="presentation">
            <div className="px-2.5 pt-2 pb-1 text-[11px] font-medium text-fg-muted">{label(group.kind)}</div>
            <ul role="presentation" className="m-0 list-none p-0">
              {group.hits.map((hit, row) => {
                const at = group.offset + row;
                const selected = at === index;
                return (
                  <li
                    key={`${hit.kind}:${hit.ref}`}
                    id={`${listId}-${at}`}
                    role="option"
                    aria-selected={selected}
                    onMouseEnter={() => setActive(() => at)}
                    onClick={() => onPick(hit)}
                    className={cn(
                      "flex cursor-pointer items-center gap-2.5 rounded-[12px] px-2.5 py-1.5",
                      selected && "bg-[color-mix(in_oklab,var(--agent)_14%,transparent)]",
                    )}
                  >
                    {hit.image_url ? (
                      <img src={hit.image_url} alt="" className="size-7 shrink-0 rounded-[8px] object-cover" />
                    ) : (
                      <span className="grid size-7 shrink-0 place-items-center rounded-[8px] bg-[var(--fill-soft)] text-fg-muted">
                        <Icon name={KIND_META[hit.kind]?.icon ?? "search"} className="size-3.5" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span dir="auto" className="block truncate text-[13.5px] leading-5 text-fg">{hit.title}</span>
                      {hit.subtitle ? (
                        <span dir="auto" className="block truncate text-[11.5px] leading-4 text-fg-muted">{hit.subtitle}</span>
                      ) : null}
                    </span>
                    {hit.status ? <span className="shrink-0 text-[11px] text-fg-muted">{hit.status}</span> : null}
                    {PART_KINDS.has(hit.kind) ? (
                      <button
                        type="button"
                        aria-label={t(`أجزاء ${hit.title}`, `Parts of ${hit.title}`)}
                        title={t("اختر جزءًا (→)", "Pick a part (→)")}
                        onClick={(event) => {
                          event.stopPropagation();
                          openParts(hit);
                        }}
                        className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-fg-muted hover:bg-[var(--fill-soft)] hover:text-fg"
                      >
                        <ChevronRight className="size-3.5 rtl:rotate-180" />
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>
      {!flat.length && !open ? (
        <p className="m-0 px-3 py-3 text-[12.5px] text-fg-muted">
          {loading
            ? t("جارٍ البحث…", "Searching…")
            : parsed.q
              ? t("لا نتائج. جرّب كلمة أخرى.", "No matches. Try another word.")
              : t("اكتب للبحث، مثل ‎@مدونة‎ أو اسم السجل.", "Type to search, e.g. @blog or a record name.")}
        </p>
      ) : null}
    </div>
  );
});

/** Picked records above the text box; × removes the record and its `@title`. */
export function PendingMentions({ items, onRemove }: { items: CopilotMention[]; onRemove: (item: CopilotMention) => void }) {
  const t = useT();
  if (!items.length) return null;
  return (
    <div className="px-2 pt-1.5 pb-1">
      <MentionChips items={items} onRemove={onRemove} removeLabel={t("إزالة الإشارة", "Remove mention")} />
    </div>
  );
}

/** Mention chips: in a sent message they open the record. */
export function MentionChips({
  items,
  onRemove,
  removeLabel,
  className,
}: {
  items: CopilotMention[];
  onRemove?: (item: CopilotMention) => void;
  removeLabel?: string;
  className?: string;
}) {
  const lang = useLang();
  if (!items.length) return null;
  return (
    <ul className={cn("m-0 flex list-none flex-wrap gap-1.5 p-0", className)}>
      {items.map((item) => {
        const meta = KIND_META[item.kind];
        const kind = meta ? (lang === "ar" ? meta.ar : meta.en) : item.kind;
        const body = (
          <>
            <Icon name={meta?.icon ?? "link"} className="size-3.5 shrink-0 text-[var(--agent)]" />
            {item.page ? <MapPin className="size-3 shrink-0 text-fg-muted" aria-hidden="true" /> : null}
            <span dir="auto" className="max-w-[16rem] truncate">{mentionLabel(item)}</span>
          </>
        );
        const chip = "inline-flex h-7 items-center gap-1.5 rounded-full bg-surface px-2.5 text-[12.5px] text-fg ring-1 ring-line";
        return (
          <li key={mentionKey(item)} title={`${kind}: ${mentionLabel(item)}`}>
            {onRemove ? (
              <span className={cn(chip, "pe-1")}>
                {body}
                <button
                  type="button"
                  aria-label={`${removeLabel ?? "Remove"}: ${mentionLabel(item)}`}
                  onClick={() => onRemove(item)}
                  className="grid size-5 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-fg-muted hover:bg-[var(--fill-soft)] hover:text-fg"
                >
                  <X className="size-3" />
                </button>
              </span>
            ) : (
              <Link to={item.href} className={cn(chip, "no-underline hover:ring-[var(--agent)]")}>
                {body}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The record of the page the admin is on, shown by default above the text box: "edit the header" then means
 * this record's header. The admin can pick one part of it (Studio header, a section, pricing…) or remove it.
 */
export function PageMentionChip({
  mention,
  onRemove,
  onPart,
}: {
  mention: CopilotMention;
  onRemove: () => void;
  onPart: (part: MentionPart | null) => void;
}) {
  const t = useT();
  const lang = useLang();
  const [choosing, setChoosing] = useState(false);
  const parts = useQuery({
    ...agentQueries.mentionParts(mention.kind, mention.ref, lang === "ar" ? "ar" : "en"),
    enabled: choosing && PART_KINDS.has(mention.kind),
  });
  const meta = KIND_META[mention.kind];
  return (
    <div className="relative px-2 pt-1.5 pb-1">
      <span
        className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-full bg-[color-mix(in_oklab,var(--agent)_10%,transparent)] ps-2.5 pe-1 text-[12.5px] text-fg ring-1 ring-[color-mix(in_oklab,var(--agent)_35%,transparent)]"
        title={t("الطلب يُطبَّق على هذه الصفحة ما لم تذكر سجلًا آخر", "Requests apply to this page unless you mention another record")}
      >
        <MapPin className="size-3.5 shrink-0 text-[var(--agent)]" aria-hidden="true" />
        <span className="shrink-0 text-fg-muted">{t("هذه الصفحة:", "This page:")}</span>
        <Icon name={meta?.icon ?? "link"} className="size-3.5 shrink-0 text-fg-muted" />
        <span dir="auto" className="min-w-0 truncate">{mentionLabel(mention)}</span>
        {PART_KINDS.has(mention.kind) ? (
          <button
            type="button"
            aria-expanded={choosing}
            aria-label={t("اختر جزءًا من الصفحة", "Pick a part of the page")}
            onClick={() => setChoosing((value) => !value)}
            className="grid size-5 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-fg-muted hover:bg-[var(--fill-soft)] hover:text-fg"
          >
            <ChevronRight className={cn("size-3 transition-transform", choosing ? "rotate-90" : "rtl:rotate-180")} />
          </button>
        ) : null}
        <button
          type="button"
          aria-label={t("لا تربط الطلب بهذه الصفحة", "Don't tie the request to this page")}
          onClick={onRemove}
          className="grid size-5 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-fg-muted hover:bg-[var(--fill-soft)] hover:text-fg"
        >
          <X className="size-3" />
        </button>
      </span>
      {choosing ? (
        <ul
          role="listbox"
          aria-label={t("أجزاء الصفحة", "Page parts")}
          className="absolute inset-x-2 bottom-full z-20 mb-1 max-h-64 list-none overflow-y-auto rounded-[16px] bg-surface p-1 ring-1 ring-line"
        >
          {[null, ...(parts.data?.parts ?? [])].map((part) => {
            const selected = (part?.path ?? null) === (mention.path ?? null);
            return (
              <li
                key={part?.path ?? "whole"}
                role="option"
                aria-selected={selected}
                onClick={() => {
                  onPart(part);
                  setChoosing(false);
                }}
                className={cn(
                  "cursor-pointer rounded-[12px] px-2.5 py-1.5 text-[13px] text-fg hover:bg-[var(--fill-soft)]",
                  selected && "bg-[color-mix(in_oklab,var(--agent)_14%,transparent)]",
                )}
              >
                <span dir="auto">{part ? part.label : t("الصفحة كاملة", "The whole page")}</span>
              </li>
            );
          })}
          {parts.isFetching ? <li className="px-2.5 py-1.5 text-[12px] text-fg-muted">{t("جارٍ التحميل…", "Loading…")}</li> : null}
        </ul>
      ) : null}
    </div>
  );
}
