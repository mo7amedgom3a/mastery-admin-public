import type { BadgeDef } from "@/components/ui/kit";
import type { ChangeRequest } from "@/lib/api";

/** Status badges for publish change requests. */
export const CHANGE_STATUS: Record<string, BadgeDef> = {
  open: { label: { ar: "بانتظار المراجعة", en: "Awaiting review" }, tone: "info" },
  approved: { label: { ar: "اعتُمد ونُشر", en: "Approved & published" }, tone: "success" },
  rejected: { label: { ar: "مرفوض", en: "Rejected" }, tone: "danger" },
  cancelled: { label: { ar: "أُلغي", en: "Cancelled" }, tone: "neutral" },
  stale: { label: { ar: "قديم: تغيّرت المسودة", en: "Stale: draft changed" }, tone: "warning" },
  superseded: { label: { ar: "استُبدل بطلب أحدث", en: "Superseded" }, tone: "neutral" },
};

export const CHANGE_STATUSES = ["open", "approved", "rejected", "stale", "cancelled", "superseded"] as const;

export const TOKEN_STATUS: Record<string, BadgeDef> = {
  active: { label: { ar: "فعّال", en: "Active" }, tone: "success" },
  expired: { label: { ar: "منتهي", en: "Expired" }, tone: "neutral" },
  revoked: { label: { ar: "مُبطل", en: "Revoked" }, tone: "danger" },
};

export const GRANT_STATUS: Record<string, BadgeDef> = {
  active: { label: { ar: "مرتبط", en: "Connected" }, tone: "success" },
  revoked: { label: { ar: "مفصول", en: "Disconnected" }, tone: "neutral" },
};

export const TOKEN_SCOPE_LABEL: Record<string, { ar: string; en: string }> = {
  "admin:labs:read": { ar: "قراءة وفحص", en: "Read & check" },
  "admin:labs:write": { ar: "تعديل المسودات وطلب النشر", en: "Edit drafts & request publishing" },
  "admin:labs:analytics": { ar: "التحليلات", en: "Analytics" },
};

/** "AI · Claude Code" or "Admin" for who opened a request. */
export function requesterBadge(request: Pick<ChangeRequest, "actor_type" | "client">): BadgeDef {
  if (request.actor_type === "ai") {
    const client = request.client ? ` · ${request.client}` : "";
    return { label: { ar: `ذكاء اصطناعي${client}`, en: `AI${client}` }, tone: "info" };
  }
  return { label: { ar: "مشرف", en: "Admin" }, tone: "neutral" };
}

export function changeTargetHref(request: Pick<ChangeRequest, "target_type" | "target_id">): string {
  if (request.target_type === "template") return `/learning/labs/templates/${request.target_id}`;
  return request.target_type === "lab"
    ? `/learning/labs/${request.target_id}`
    : `/learning/labs/engines/${request.target_id}`;
}

// ------------------------------------------------------------------ structural diff

export type DiffEntry = { path: string; kind: "added" | "removed" | "changed"; before?: unknown; after?: unknown };

const IGNORED_KEYS = new Set(["engine"]);

/** Empty-ish values compare equal, so defaults filled on publish (`[]`, `null`, `false`) are not noise. */
function isBlank(value: unknown): boolean {
  if (value === undefined || value === null || value === false || value === "") return true;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "object") return Object.values(value as Record<string, unknown>).every(isBlank);
  return false;
}

function idOf(value: unknown): string | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const id = (value as Record<string, unknown>).id ?? (value as Record<string, unknown>).key;
    return typeof id === "string" ? id : null;
  }
  return null;
}

/**
 * What changed between two JSON documents, as JSON-pointer-like paths. Arrays of objects with an
 * `id` (stages, choices, pages, blocks) are matched by id, so moving one item does not mark every
 * following item as changed. Stops at `limit` entries.
 */
export function structuralDiff(before: unknown, after: unknown, limit = 300): DiffEntry[] {
  const out: DiffEntry[] = [];

  function walk(a: unknown, b: unknown, path: string): void {
    if (out.length >= limit) return;
    if (isBlank(a) && isBlank(b)) return;
    // Publishing fills defaults (`min_select: 0`, `any: []`); a field missing on one side and a zero
    // default on the other is the same document.
    if ((a === undefined && b === 0) || (b === undefined && a === 0)) return;
    if (isBlank(a)) {
      out.push({ path, kind: "added", after: b });
      return;
    }
    if (isBlank(b)) {
      out.push({ path, kind: "removed", before: a });
      return;
    }
    if (Array.isArray(a) && Array.isArray(b)) {
      const keyed = a.every((item) => idOf(item)) && b.every((item) => idOf(item));
      if (keyed) {
        const left = new Map(a.map((item) => [idOf(item)!, item]));
        const right = new Map(b.map((item) => [idOf(item)!, item]));
        for (const [id, item] of left) walk(item, right.get(id), `${path}/${id}`);
        for (const [id, item] of right) if (!left.has(id)) walk(undefined, item, `${path}/${id}`);
        const order = (list: unknown[]) => list.map(idOf).filter((id) => left.has(id!) && right.has(id!)).join("|");
        if (order(a) !== order(b) && out.length < limit) out.push({ path, kind: "changed", before: "order", after: "order" });
        return;
      }
      // Same length: compare item by item so default-filled objects (guards, conditions) do not differ.
      if (a.length === b.length) {
        a.forEach((item, index) => walk(item, b[index], `${path}/${index}`));
        return;
      }
      out.push({ path, kind: "changed", before: a, after: b });
      return;
    }
    if (a && b && typeof a === "object" && typeof b === "object") {
      const keys = new Set([...Object.keys(a as object), ...Object.keys(b as object)]);
      for (const key of keys) {
        if (path === "" && IGNORED_KEYS.has(key)) continue;
        walk((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key], `${path}/${key}`);
      }
      return;
    }
    if (a !== b) out.push({ path, kind: "changed", before: a, after: b });
  }

  walk(before, after, "");
  return out;
}

export const PREVIEW_CHARS = 160;

/** Short printable value for a diff row. A reviewer reads the whole value with `fullText`. */
export function preview(value: unknown, max = PREVIEW_CHARS): string {
  if (value === undefined) return "";
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** The whole value, readable: strings as they are, anything else as indented JSON. */
export function fullText(value: unknown): string {
  if (value === undefined) return "";
  return typeof value === "string" ? value : JSON.stringify(value, null, 2);
}

/** True when `preview` cuts the value, so the row must offer the full text. */
export function isCut(value: unknown, max = PREVIEW_CHARS): boolean {
  if (value === undefined) return false;
  return (typeof value === "string" ? value : JSON.stringify(value)).length > max;
}

// ------------------------------------------------------------------ custom code in a request

/** Block types whose props carry code a person must read before it is published. */
const CODE_BLOCK_TYPES = new Set(["custom_widget", "surface"]);

/** What a `surface` block decides besides its files: shown and compared as one more piece. */
export const SURFACE_SETTINGS = "settings";

export type CodeStatus = "added" | "changed" | "same" | "removed";

export type CodeUnit = {
  /** `<scenario>/<block id>[/<file>]`: stable across the base version and the draft. */
  key: string;
  scenario: string;
  blockId: string;
  /** A file of a `surface` block (or its settings); null for a `custom_widget`, which is one document. */
  file: string | null;
  pageId: string;
  pageTitle: string;
  status: CodeStatus;
  before: string | null;
  after: string | null;
  /** Event names the draft declares: the only ones the server accepts from this code. */
  events: string[];
  /** Variables the draft lets the code read. */
  expose: string[];
  /** Approved libraries the draft loads with the code (`surface` only). */
  libs: string[];
};

type FoundCode = {
  blockId: string;
  pageId: string;
  pageTitle: string;
  /** File name → text. A `custom_widget` has one entry under "". */
  parts: Map<string, string>;
  events: string[];
  expose: string[];
  libs: string[];
};

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function names(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === "string" ? item : record(item)?.name))
    .filter((name): name is string => typeof name === "string" && name.length > 0);
}

/** JSON with sorted keys, so the same settings always read the same. */
function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  const item = record(value);
  if (!item) return value;
  return Object.fromEntries(Object.keys(item).sort().map((key) => [key, stable(item[key])]));
}

/** index.html first, then the other files by name, then the settings. */
function fileOrder(a: string, b: string): number {
  const rank = (name: string) => (name === "index.html" ? 0 : name === SURFACE_SETTINGS ? 2 : 1);
  return rank(a) - rank(b) || a.localeCompare(b);
}

function partsOf(type: string, props: Record<string, unknown>): Map<string, string> {
  const parts = new Map<string, string>();
  if (type !== "surface") {
    parts.set("", typeof props.html === "string" ? props.html : "");
    return parts;
  }
  for (const [name, text] of Object.entries(record(props.files) ?? {})) {
    if (typeof text === "string") parts.set(name, text);
  }
  // What the code is given and allowed, and the text it shows from `data` (lab.props): a change
  // here changes what a learner sees even when no file changed.
  const settings = { scope: props.scope ?? "block", libs: names(props.libs), emits: names(props.emits), expose: names(props.expose), data: props.data ?? null };
  parts.set(SURFACE_SETTINGS, JSON.stringify(stable(settings), null, 2));
  return parts;
}

function findCode(content: unknown): Map<string, FoundCode> {
  const found = new Map<string, FoundCode>();
  const pages = record(content)?.pages;
  if (!Array.isArray(pages)) return found;
  for (const page of pages) {
    const pageRecord = record(page);
    if (!pageRecord) continue;
    const pageId = typeof pageRecord.id === "string" ? pageRecord.id : "";
    const title = record(pageRecord.title);
    const pageTitle = (typeof title?.ar === "string" && title.ar) || (typeof title?.en === "string" && title.en) || pageId;
    const walk = (blocks: unknown, depth: number): void => {
      if (!Array.isArray(blocks) || depth > 12) return;
      for (const block of blocks) {
        const item = record(block);
        if (!item) continue;
        const props = record(item.props) ?? {};
        if (typeof item.type === "string" && CODE_BLOCK_TYPES.has(item.type) && typeof item.id === "string") {
          const surface = item.type === "surface";
          found.set(item.id, {
            blockId: item.id,
            pageId,
            pageTitle,
            parts: partsOf(item.type, props),
            events: names(surface ? props.emits : props.events),
            expose: names(props.expose),
            libs: surface ? names(props.libs) : [],
          });
        }
        walk(item.children, depth + 1); // columns, tabs and panels hold their blocks in `children`
      }
    };
    walk(pageRecord.blocks, 0);
  }
  return found;
}

/**
 * Every piece of custom code in one scenario, compared with the version the request builds on:
 * one piece per `custom_widget`, and one per file of a `surface` (plus its settings).
 */
export function codeUnits(scenario: string, before: unknown, after: unknown): CodeUnit[] {
  const base = findCode(before);
  const draft = findCode(after);
  const units: CodeUnit[] = [];
  const unit = (code: FoundCode, name: string, status: CodeStatus, old: string | null, next: string | null): CodeUnit => ({
    key: name ? `${scenario}/${code.blockId}/${name}` : `${scenario}/${code.blockId}`,
    scenario,
    blockId: code.blockId,
    file: name || null,
    pageId: code.pageId,
    pageTitle: code.pageTitle,
    status,
    before: old,
    after: next,
    events: next === null ? [] : code.events,
    expose: next === null ? [] : code.expose,
    libs: next === null ? [] : code.libs,
  });
  for (const [id, code] of draft) {
    const old = base.get(id);
    for (const name of [...code.parts.keys()].sort(fileOrder)) {
      const text = code.parts.get(name) ?? "";
      const previous = old?.parts.get(name);
      units.push(unit(code, name, previous === undefined ? "added" : previous === text ? "same" : "changed", previous ?? null, text));
    }
    // A file the draft dropped from a surface that stays.
    for (const name of [...(old?.parts.keys() ?? [])].sort(fileOrder)) {
      if (!code.parts.has(name)) units.push(unit(code, name, "removed", old?.parts.get(name) ?? "", null));
    }
  }
  for (const [id, code] of base) {
    if (draft.has(id)) continue;
    for (const name of [...code.parts.keys()].sort(fileOrder)) units.push(unit(code, name, "removed", code.parts.get(name) ?? "", null));
  }
  return units;
}

export type DiffLine = { kind: "same" | "added" | "removed"; text: string; before?: number; after?: number };

/** Above this many cell comparisons the diff shows the old code removed and the new code added. */
const DIFF_BUDGET = 4_000_000;

/** Line-by-line diff (longest common subsequence), with line numbers on both sides. */
export function lineDiff(before: string, after: string): DiffLine[] {
  const a = before.split("\n");
  const b = after.split("\n");
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }
  const out: DiffLine[] = [];
  for (let i = 0; i < start; i += 1) out.push({ kind: "same", text: a[i], before: i + 1, after: i + 1 });

  const n = endA - start;
  const m = endB - start;
  if (n * m > DIFF_BUDGET) {
    for (let i = start; i < endA; i += 1) out.push({ kind: "removed", text: a[i], before: i + 1 });
    for (let j = start; j < endB; j += 1) out.push({ kind: "added", text: b[j], after: j + 1 });
  } else {
    const width = m + 1;
    const table = new Uint32Array((n + 1) * width);
    for (let i = n - 1; i >= 0; i -= 1) {
      for (let j = m - 1; j >= 0; j -= 1) {
        table[i * width + j] = a[start + i] === b[start + j]
          ? table[(i + 1) * width + j + 1] + 1
          : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a[start + i] === b[start + j]) {
        out.push({ kind: "same", text: a[start + i], before: start + i + 1, after: start + j + 1 });
        i += 1;
        j += 1;
      } else if (j < m && (i === n || table[i * width + j + 1] > table[(i + 1) * width + j])) {
        out.push({ kind: "added", text: b[start + j], after: start + j + 1 });
        j += 1;
      } else {
        out.push({ kind: "removed", text: a[start + i], before: start + i + 1 });
        i += 1;
      }
    }
  }
  for (let k = 0; endA + k < a.length; k += 1) {
    out.push({ kind: "same", text: a[endA + k], before: endA + k + 1, after: endB + k + 1 });
  }
  return out;
}
