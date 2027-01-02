import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

/**
 * Small drawings of the surfaces and looks a lab can have, for the cards of a question form. They are
 * pictures, not components: hidden from screen readers, with the card's label and description as the text.
 * Keys match `PREVIEWS` in the backend's `ask_form.py`.
 */

const agent = "bg-[var(--agent)]";
const agentSoft = "bg-[color-mix(in_oklab,var(--agent)_26%,var(--surface))]";

/** A line of "text". */
function Line({ w = "w-full", className }: { w?: string; className?: string }) {
  return <span className={cn("block h-1.5 rounded-full bg-fg/15", w, className)} />;
}

function Bubble({ mine = false, w, className }: { mine?: boolean; w: string; className?: string }) {
  return (
    <span className={cn("grid gap-1 rounded-lg px-2 py-1.5", w, mine ? cn("justify-self-start", agentSoft) : "justify-self-end border border-line bg-surface", className)}>
      <Line />
      <Line w="w-2/3" />
    </span>
  );
}

function Frame({ bar, children, className }: { bar?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <span className="flex h-full flex-col overflow-hidden">
      {bar}
      <span className={cn("grid min-h-0 flex-1 content-start gap-1.5 p-2.5", className)}>{children}</span>
    </span>
  );
}

function TopBar({ className, children }: { className?: string; children?: ReactNode }) {
  return <span className={cn("flex h-6 shrink-0 items-center gap-1.5 px-2.5", className)}>{children}</span>;
}

const Dot = ({ className }: { className?: string }) => <span className={cn("size-3 shrink-0 rounded-full bg-fg/20", className)} />;

function Meter({ value }: { value: string }) {
  return (
    <span className="block h-1.5 overflow-hidden rounded-full bg-fg/10">
      <span className={cn("block h-full rounded-full", agent)} style={{ width: value }} />
    </span>
  );
}

function Bars({ heights, className }: { heights: number[]; className?: string }) {
  return (
    <span className={cn("flex h-12 items-end gap-1", className)}>
      {heights.map((height, index) => (
        <span key={index} className={cn("flex-1 rounded-t-sm", index === heights.length - 1 ? agent : agentSoft)} style={{ height: `${height}%` }} />
      ))}
    </span>
  );
}

function Cells({ rows, head = true, mark }: { rows: number; head?: boolean; mark?: number }) {
  return (
    <span className="grid grid-cols-4 gap-px overflow-hidden rounded border border-line bg-line">
      {Array.from({ length: rows * 4 }, (_, index) => (
        <span key={index} className={cn("flex h-4 items-center px-1", index < 4 && head ? agentSoft : index === mark ? agent : "bg-surface")}>
          {index === mark ? null : <Line w={index % 3 ? "w-3/4" : "w-1/2"} />}
        </span>
      ))}
    </span>
  );
}

const PREVIEWS: Record<string, () => ReactNode> = {
  dialogue: () => (
    <span className="grid h-full grid-cols-[1.7fr_1fr] gap-2 p-2.5">
      <span className="grid content-between">
        <span className="grid gap-1.5">
          <Bubble w="w-4/5" />
          <Bubble mine w="w-3/4" />
        </span>
        <span className="grid gap-1">
          <span className="rounded-md border border-line bg-surface px-1.5 py-1"><Line w="w-4/5" /></span>
          <span className="rounded-md border border-[var(--agent)] bg-surface px-1.5 py-1"><Line w="w-3/5" /></span>
        </span>
      </span>
      <span className="grid content-start gap-2 rounded-lg border border-line bg-surface p-2">
        <Line w="w-1/2" /><Meter value="70%" />
        <Line w="w-2/3" /><Meter value="40%" />
        <Line w="w-1/3" /><Meter value="85%" />
      </span>
    </span>
  ),
  whatsapp: () => (
    <Frame className="bg-[#e8ded2]" bar={<TopBar className="bg-[#0f7a68]"><Dot className="bg-white/70" /><Line w="w-14" className="bg-white/70" /></TopBar>}>
      <span className="grid w-3/4 gap-1 justify-self-end rounded-lg bg-white px-2 py-1.5"><Line className="bg-black/20" /><Line w="w-1/2" className="bg-black/20" /></span>
      <span className="grid w-2/3 gap-1 justify-self-start rounded-lg bg-[#d6f5c6] px-2 py-1.5"><Line className="bg-black/20" /></span>
      <span className="grid w-3/5 gap-1 justify-self-end rounded-lg bg-white px-2 py-1.5"><Line className="bg-black/20" /></span>
    </Frame>
  ),
  email: () => (
    <span className="grid h-full grid-cols-[1fr_1.9fr]">
      <span className="grid content-start gap-px border-e border-line bg-line">
        {[0, 1, 2, 3].map((row) => <span key={row} className={cn("grid gap-1 p-2", row === 1 ? agentSoft : "bg-surface")}><Line w="w-3/4" /><Line w="w-1/2" /></span>)}
      </span>
      <span className="grid content-start gap-1.5 bg-surface p-2.5"><Line w="w-1/2" className="h-2 bg-fg/35" /><Line w="w-1/3" /><span className="h-1" /><Line /><Line /><Line w="w-2/3" /><span className={cn("mt-1 h-4 w-12 rounded", agent)} /></span>
    </span>
  ),
  team_chat: () => (
    <span className="grid h-full grid-cols-[1fr_2.6fr]">
      <span className="grid content-start gap-2 bg-[#3d2a4d] p-2">{[0, 1, 2, 3].map((row) => <Line key={row} w={row % 2 ? "w-2/3" : "w-full"} className={row === 1 ? "bg-white/80" : "bg-white/35"} />)}</span>
      <span className="grid content-start gap-2.5 bg-surface p-2.5">{[0, 1, 2].map((row) => <span key={row} className="flex gap-1.5"><span className={cn("size-4 shrink-0 rounded", row === 1 ? agent : "bg-fg/20")} /><span className="grid flex-1 gap-1"><Line w="w-1/3" className="bg-fg/35" /><Line w={row === 2 ? "w-1/2" : "w-5/6"} /></span></span>)}</span>
    </span>
  ),
  live_chat: () => (
    <span className="flex h-full flex-col justify-between p-2.5">
      <span className="grid gap-1.5"><Bubble w="w-3/4" /><Bubble mine w="w-4/5" /></span>
      <span className="flex h-7 items-center gap-1.5 rounded-full border-2 border-[var(--agent)] bg-surface px-2"><Line w="w-1/2" /><span className="h-3.5 w-px animate-pulse bg-fg motion-reduce:animate-none" /><span className={cn("ms-auto size-4 rounded-full", agent)} /></span>
    </span>
  ),
  crm: () => (
    <span className="grid h-full grid-cols-[1.2fr_1.6fr] gap-2 p-2.5">
      <span className="grid content-start gap-1.5">{[0, 1, 2].map((row) => <span key={row} className={cn("grid gap-1 rounded-md border p-1.5", row ? "border-line bg-surface" : "border-[var(--agent)] bg-surface")}><Line w="w-3/4" /><Line w="w-1/2" /></span>)}</span>
      <span className="grid content-start gap-1.5 rounded-md border border-line bg-surface p-2"><span className="flex items-center gap-1.5"><Dot className={agent} /><Line w="w-1/2" className="bg-fg/35" /></span><Line /><Line w="w-2/3" /><span className="flex gap-1 pt-1"><span className={cn("h-3.5 flex-1 rounded", agentSoft)} /><span className={cn("h-3.5 flex-1 rounded", agent)} /><span className="h-3.5 flex-1 rounded bg-fg/10" /></span></span>
    </span>
  ),
  spreadsheet: () => <Frame bar={<TopBar className="border-b border-line bg-surface"><span className="text-[9px] italic text-fg-muted">fx</span><Line w="w-20" /></TopBar>}><Cells rows={5} mark={14} /></Frame>,
  document: () => (
    <span className="grid h-full place-items-center bg-fg/5 pt-3">
      <span className="grid h-full w-2/3 content-start gap-1.5 rounded-t bg-white p-3 shadow-sm"><Line w="w-1/2 mx-auto" className="h-2 bg-black/40" /><Line className="bg-black/15" /><Line className="bg-black/15" /><span className={cn("rounded px-1 py-1", agentSoft)}><Line w="w-4/5" className="bg-black/30" /></span><Line className="bg-black/15" /><Line w="w-1/2" className="bg-black/15" /></span>
    </span>
  ),
  social: () => (
    <Frame className="justify-items-center bg-fg/5">
      <span className="grid w-3/5 gap-1.5 rounded-lg border border-line bg-surface p-2"><span className="flex items-center gap-1.5"><Dot className={agent} /><Line w="w-1/2" /></span><span className={cn("h-11 rounded", agentSoft)} /><span className="flex gap-1.5"><Dot className="size-2.5" /><Dot className="size-2.5" /><Dot className="size-2.5" /></span><Line w="w-4/5" /></span>
    </Frame>
  ),
  dashboard: () => (
    <Frame>
      <span className="grid grid-cols-3 gap-1.5">{[0, 1, 2].map((tile) => <span key={tile} className="grid gap-1 rounded-md border border-line bg-surface p-1.5"><Line w="w-2/3" /><span className={cn("h-2.5 w-1/2 rounded-sm", tile ? "bg-fg/40" : agent)} /></span>)}</span>
      <span className="rounded-md border border-line bg-surface p-2"><Bars heights={[35, 55, 45, 70, 60, 90]} /></span>
    </Frame>
  ),
  board: () => (
    <span className="grid h-full grid-cols-3 gap-1.5 p-2.5">{[2, 3, 1].map((cards, column) => <span key={column} className="grid content-start gap-1.5 rounded-md bg-fg/5 p-1.5"><Line w="w-1/2" className="bg-fg/35" />{Array.from({ length: cards }, (_, card) => <span key={card} className={cn("grid gap-1 rounded border bg-surface p-1.5", column === 1 && !card ? "border-[var(--agent)]" : "border-line")}><Line /><Line w="w-1/2" /></span>)}</span>)}</span>
  ),
  table: () => <Frame><Line w="w-1/3" className="h-2 bg-fg/35" /><Cells rows={6} /></Frame>,
  timeline: () => (
    <span className="grid h-full content-center gap-2.5 p-3">{[0, 1, 2, 3].map((row) => <span key={row} className="flex items-center gap-2"><span className={cn("size-2.5 shrink-0 rounded-full", row === 2 ? agent : "bg-fg/25")} /><Line w="w-8" /><Line w={row % 2 ? "w-1/2" : "w-2/3"} /></span>)}</span>
  ),
  form: () => (
    <Frame>{[0, 1].map((row) => <span key={row} className="grid gap-1"><Line w="w-1/3" className="bg-fg/35" /><span className="h-5 rounded-md border border-line bg-surface" /></span>)}<span className="flex gap-1.5"><span className={cn("h-4 w-12 rounded-full", agentSoft)} /><span className="h-4 w-12 rounded-full border border-line bg-surface" /></span><span className={cn("mt-0.5 h-5 w-16 rounded-md", agent)} /></Frame>
  ),
  scorecard: () => (
    <span className="grid h-full grid-cols-[1fr_1.6fr] items-center gap-3 p-3">
      <span className="grid aspect-square place-items-center rounded-full border-[6px] border-[var(--agent)] text-[15px] font-bold text-fg">84</span>
      <span className="grid gap-2.5">{["90%", "65%", "78%"].map((value) => <span key={value} className="grid gap-1"><Line w="w-1/2" /><Meter value={value} /></span>)}</span>
    </span>
  ),
  report: () => (
    <span className="grid h-full grid-cols-2 gap-2 p-2.5">
      <span className="grid content-start gap-1.5"><Line w="w-2/3" className="h-2 bg-fg/35" /><Line /><Line /><Line w="w-3/4" /><span className={cn("mt-1 grid gap-1 rounded-md p-1.5", agentSoft)}><Line /><Line w="w-1/2" /></span></span>
      <span className="grid content-between rounded-md border border-line bg-surface p-2"><Bars heights={[80, 45, 65, 95]} /><Bars heights={[30, 60, 50, 85]} className="h-8" /></span>
    </span>
  ),
  look_clean: () => (
    <span className="grid h-full content-center justify-items-center gap-2.5 bg-white p-4"><Line w="w-1/2" className="h-2.5 bg-black/60" /><Line w="w-2/3" className="bg-black/15" /><Line w="w-1/2" className="bg-black/15" /><span className="mt-1 h-6 w-20 rounded-full bg-black" /></span>
  ),
  look_corporate: () => (
    <Frame className="bg-[#f4f6f9]" bar={<TopBar className="bg-[#14304f]"><Line w="w-12" className="bg-white/80" /><Line w="w-6" className="ms-auto bg-white/40" /><Line w="w-6" className="bg-white/40" /></TopBar>}>
      <span className="grid grid-cols-2 gap-1.5">{[0, 1, 2, 3].map((tile) => <span key={tile} className="grid gap-1 rounded-sm border border-[#d5dce5] bg-white p-2"><Line w="w-1/2" className="bg-[#14304f]/60" /><Line className="bg-black/10" /></span>)}</span>
    </Frame>
  ),
  look_game: () => (
    <span className="grid h-full content-between bg-[#1c1640] p-2.5">
      <span className="flex items-center gap-1.5"><span className="rounded-full bg-[#ffcf3f] px-1.5 text-[9px] font-bold text-black">★ 240</span><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/20"><span className="block h-full w-2/3 rounded-full bg-[#57e39a]" /></span></span>
      <span className="flex items-center justify-center gap-2">{["bg-[#57e39a]", "bg-[#ffcf3f]", "bg-white/20"].map((tone) => <span key={tone} className={cn("size-8 rounded-xl", tone)} />)}</span>
      <span className="grid grid-cols-2 gap-1.5"><span className="h-5 rounded-lg bg-[#ff6f91]" /><span className="h-5 rounded-lg bg-[#5aa9ff]" /></span>
    </span>
  ),
  look_story: () => (
    <span className="flex h-full flex-col justify-end bg-[linear-gradient(160deg,#f2b37a,#8a4f6d_55%,#2b2440)] p-2.5">
      <span className="grid gap-1.5 rounded-lg bg-black/45 p-2"><Line w="w-1/3" className="bg-white/90" /><Line className="bg-white/60" /><Line w="w-2/3" className="bg-white/60" /></span>
    </span>
  ),
};

export function hasPreview(key: string | null | undefined): key is string {
  return Boolean(key && Object.hasOwn(PREVIEWS, key));
}

export function OptionPreview({ name }: { name: string }) {
  return <>{PREVIEWS[name]?.()}</>;
}
