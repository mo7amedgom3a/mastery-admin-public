import * as Popover from "@radix-ui/react-popover";
import { useQuery } from "@tanstack/react-query";
import { Check, UserRound } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { expertProfilesKeys, listExpertProfiles, type ExpertProfileRow } from "@/lib/api";
import { foldSearchText, matchesTokens, searchTokens } from "@/lib/arabic-search";
import { useT } from "@/lib/i18n";
import { can } from "@/lib/permissions";

const PAGE_SIZE = 200;

/** Every active expert (B2C directory, merged duplicates left out), so the list opens at once and filters locally. */
async function allActiveExperts(): Promise<ExpertProfileRow[]> {
  const items: ExpertProfileRow[] = [];
  for (;;) {
    const page = await listExpertProfiles({ status: "active", limit: PAGE_SIZE, offset: items.length });
    items.push(...page.items);
    if (page.items.length === 0 || items.length >= page.total) return items;
  }
}

/** A search box that opens the list of experts on focus; picking one adds it and keeps the list open. */
export function ExpertPicker({
  isSelected,
  onPick,
}: {
  isSelected: (expert: ExpertProfileRow) => boolean;
  onPick: (expert: ExpertProfileRow) => void;
}) {
  const t = useT();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);

  const experts = useQuery({
    queryKey: [...expertProfilesKeys.all, "picker"],
    queryFn: allActiveExperts,
    enabled: open,
    staleTime: 60_000,
  });
  const indexed = useMemo(
    () =>
      (experts.data ?? []).map((expert) => ({
        expert,
        text: foldSearchText([expert.name, expert.headline, expert.specialized].filter(Boolean).join(" ")),
      })),
    [experts.data],
  );
  const results = useMemo(() => {
    const tokens = searchTokens(query);
    return indexed.filter((row) => matchesTokens(row.text, tokens)).map((row) => row.expert);
  }, [indexed, query]);

  useEffect(() => {
    if (active >= 0) list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const pick = (expert: ExpertProfileRow) => {
    if (isSelected(expert)) return;
    onPick(expert);
    setQuery("");
    setActive(-1);
    input.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (results.length === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((index) => (index < 0 && step < 0 ? results.length - 1 : (index + step + results.length) % results.length));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const expert = results[active] ?? (query.trim() && results.length === 1 ? results[0] : undefined);
      if (open && expert) pick(expert);
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Anchor asChild>
        <input
          ref={input}
          className="ma-input"
          role="combobox"
          aria-label={t("إضافة مدرب", "Add an instructor")}
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          placeholder={t("اختر مدربًا أو ابحث بالاسم…", "Choose an instructor or search by name…")}
          value={query}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(-1);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
        />
      </Popover.Anchor>
      <Popover.Portal>
        <Popover.Content
          className="ma-multiselect"
          style={{ width: "var(--radix-popover-trigger-width)" }}
          sideOffset={4}
          align="start"
          collisionPadding={8}
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onInteractOutside={(event) => {
            if (input.current?.contains(event.target as Node)) event.preventDefault();
          }}
        >
          <div ref={list} id={listId} className="ma-picker__list" style={{ maxHeight: 300 }} role="listbox" aria-label={t("المدربون", "Instructors")}>
            {experts.isPending ? (
              <span className="ma-picker__empty" role="status">{t("جارٍ تحميل المدربين…", "Loading instructors…")}</span>
            ) : experts.isError ? (
              <span className="ma-picker__empty" role="alert">
                {t("تعذّر تحميل المدربين.", "Couldn't load the instructors.")}{" "}
                <button type="button" className="ma-link" onClick={() => void experts.refetch()}>
                  {t("إعادة المحاولة", "Retry")}
                </button>
              </span>
            ) : results.length === 0 ? (
              <span className="ma-picker__empty" role="status">
                {query.trim()
                  ? t(`لا يوجد مدرب مفعّل باسم «${query.trim()}».`, `No active instructor matches “${query.trim()}”.`)
                  : t("لا يوجد مدربون.", "No instructors.")}
              </span>
            ) : (
              results.map((expert, index) => {
                const selected = isSelected(expert);
                const subtitle = expert.headline || expert.specialized;
                return (
                  <button
                    key={expert.instructor_id}
                    id={`${listId}-${index}`}
                    data-index={index}
                    type="button"
                    role="option"
                    tabIndex={-1}
                    aria-selected={selected}
                    disabled={selected}
                    className="ma-picker__option"
                    style={{ justifyContent: "flex-start", ...(index === active ? { background: "var(--fill-soft)" } : null) }}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => pick(expert)}
                  >
                    <span className="ma-sblock__avatar ma-sblock__avatar--sm">
                      {expert.avatar_url ? <img src={expert.avatar_url} alt="" loading="lazy" /> : <UserRound size={14} aria-hidden />}
                    </span>
                    <span style={{ minWidth: 0, flex: 1 }}>
                      <span className="ma-cell-main">{expert.name}</span>
                      {subtitle ? <span className="ma-cell-sub">{subtitle}</span> : null}
                    </span>
                    {selected ? <Check size={16} aria-hidden /> : null}
                  </button>
                );
              })
            )}
          </div>
          <div className="ma-picker__foot">
            <span className="ma-picker__count">{t(`النتائج: ${results.length}`, `Results: ${results.length}`)}</span>
            {can("instructors.write") ? (
              // A new tab: leaving the Studio could lose the draft being edited.
              <a className="ma-link" href="/learning/instructors/new" target="_blank" rel="noreferrer">
                {t("إضافة مدرب جديد", "Add a new instructor")}
              </a>
            ) : null}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
