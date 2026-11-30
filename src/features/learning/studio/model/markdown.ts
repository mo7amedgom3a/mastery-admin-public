import { parseTags, plainText } from "@/features/learning/studio/model/document";

/*
 * Studio blocks ⇄ README markdown. The block editor and the README tab edit the same page, so each edit in one
 * is mirrored into the other. Blocks → markdown is done here (BlockNote's own exporter needs a mounted editor for
 * the React studio blocks); markdown → blocks is `markdownToStudioBlocks` (editor/readme-parser.ts).
 */

type Inline = {
  type?: string;
  text?: string;
  href?: string;
  styles?: Record<string, unknown>;
  content?: unknown;
};
type Block = {
  id?: string;
  type?: string;
  props?: Record<string, unknown>;
  content?: unknown;
  children?: Block[];
};

/** Blocks markdown can't express (they live in props only); a README edit keeps them where they were. */
export const NON_MARKDOWN_BLOCKS = new Set(["banner", "instructorCard", "assetGallery", "programCards"]);

function inlineMarkdown(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return (content as Inline[])
    .map((item) => {
      if (item.type === "link") return `[${inlineMarkdown(item.content)}](${item.href ?? ""})`;
      let text = item.text ?? "";
      if (!text.trim()) return text;
      const styles = item.styles ?? {};
      if (styles.code) return `\`${text}\``;
      // Markers hug the text: `** bold **` is not bold in markdown.
      const lead = text.match(/^\s*/)?.[0] ?? "";
      const trail = text.match(/\s*$/)?.[0] ?? "";
      text = text.trim();
      if (styles.bold) text = `**${text}**`;
      if (styles.italic) text = `*${text}*`;
      if (styles.strike) text = `~~${text}~~`;
      return lead + text + trail;
    })
    .join("");
}

function tableMarkdown(content: unknown): string {
  const rows = (content as { rows?: { cells?: unknown[] }[] } | undefined)?.rows ?? [];
  if (!rows.length) return "";
  const cell = (value: unknown) => {
    const inner = value && typeof value === "object" && !Array.isArray(value) ? (value as { content?: unknown }).content : value;
    return inlineMarkdown(inner).replace(/\|/g, "\\|").replace(/\n/g, " ").trim();
  };
  const lines = rows.map((row) => `| ${(row.cells ?? []).map(cell).join(" | ")} |`);
  const width = rows[0].cells?.length ?? 1;
  lines.splice(1, 0, `| ${Array.from({ length: width }, () => "---").join(" | ")} |`);
  return lines.join("\n");
}

/** One block as markdown lines (without its children), or null when it has no markdown form. */
function blockMarkdown(block: Block, number: number): string | null {
  const props = block.props ?? {};
  const text = inlineMarkdown(block.content);
  switch (block.type) {
    case "heading": {
      const level = Math.min(6, Math.max(1, Number(props.level ?? 1)));
      return `${"#".repeat(level)} ${text}`;
    }
    case "paragraph":
      return text;
    case "bulletListItem":
      return `- ${text}`;
    case "numberedListItem":
      return `${number}. ${text}`;
    case "checkListItem":
      return `- [${props.checked ? "x" : " "}] ${text}`;
    case "quote":
    case "callout":
      return text.split("\n").map((line) => `> ${line}`).join("\n");
    case "faq": {
      const question = String(props.question ?? "").trim();
      return [question ? `### ${question}` : "", text].filter(Boolean).join("\n\n");
    }
    case "tags": {
      // Read back into a `tags` block by `tagsFromParagraph`.
      const items = parseTags(props.items);
      return items.length ? `${String(props.label || "الوسوم")}: ${items.join("، ")}` : "";
    }
    case "image": {
      const url = String(props.url ?? "");
      return url ? `![${String(props.caption ?? props.name ?? "")}](${url})` : "";
    }
    case "video":
    case "file": {
      const url = String(props.url ?? "");
      return url ? `[${String(props.name || props.caption || url)}](${url})` : "";
    }
    case "divider":
      return "---";
    case "table":
      return tableMarkdown(block.content);
    default:
      return null;
  }
}

const LIST_TYPES = new Set(["bulletListItem", "numberedListItem", "checkListItem"]);

function blocksMarkdown(blocks: Block[], depth: number): string[] {
  const out: string[] = [];
  const indent = "   ".repeat(depth);
  let number = 0;
  let previousType: string | undefined;
  for (const block of blocks) {
    number = block.type === "numberedListItem" ? (previousType === "numberedListItem" ? number + 1 : 1) : 0;
    const markdown = blockMarkdown(block, number);
    if (markdown !== null) {
      const lines = markdown.split("\n").map((line) => (line ? indent + line : line)).join("\n");
      // Consecutive items of one list stay together; every other block is its own paragraph.
      const tight = LIST_TYPES.has(block.type ?? "") && block.type === previousType;
      if (tight && out.length) out[out.length - 1] += `\n${lines}`;
      else out.push(lines);
    }
    if (block.children?.length) {
      const nested = blocksMarkdown(block.children, depth + 1).join("\n");
      if (nested.trim()) {
        if (out.length) out[out.length - 1] += `\n${nested}`;
        else out.push(nested);
      }
    }
    previousType = block.type;
  }
  return out;
}

/** The README markdown of studio blocks. Empty paragraphs are dropped; blocks with no markdown form are skipped. */
export function studioBlocksToMarkdown(blocks: unknown[]): string {
  const parts = blocksMarkdown(blocks as Block[], 0).filter((part) => part.trim() !== "");
  return parts.length ? `${parts.join("\n\n")}\n` : "";
}

/** Markdown compared loosely: whitespace runs and blank lines don't make two documents different. */
export function sameMarkdown(a: string, b: string): boolean {
  const norm = (value: string) => value.replace(/\r\n/g, "\n").split("\n").map((line) => line.trim()).filter(Boolean).join("\n");
  return norm(a) === norm(b);
}

/** True when the blocks hold anything the README can't express (banner, trainer card…). */
export function hasNonMarkdownBlocks(blocks: unknown[]): boolean {
  return (blocks as Block[]).some((block) => NON_MARKDOWN_BLOCKS.has(block.type ?? ""));
}

/**
 * Blocks parsed from an edited README, with the old document's markdown-less blocks (banner, trainer card,
 * gallery, program cards) put back: each after the heading it followed before, or where it stood when that
 * heading is gone (at the top when nothing preceded it, otherwise at the end).
 */
export function mergeNonMarkdownBlocks(previous: unknown[], parsed: unknown[]): unknown[] {
  const kept: { block: Block; heading: string | null }[] = [];
  let heading: string | null = null;
  for (const block of previous as Block[]) {
    if (block.type === "heading") heading = plainText(block.content).trim();
    else if (NON_MARKDOWN_BLOCKS.has(block.type ?? "")) kept.push({ block, heading });
  }
  if (!kept.length) return parsed;

  const result = [...(parsed as Block[])];
  const top: Block[] = [];
  const end: Block[] = [];
  // Inserted back to front per heading so several blocks under one heading keep their order.
  const byHeading = new Map<string, Block[]>();
  for (const { block, heading: under } of kept) {
    if (under === null) top.push(block);
    else byHeading.set(under, [...(byHeading.get(under) ?? []), block]);
  }
  for (const [title, blocks] of byHeading) {
    const at = result.findIndex((block) => block.type === "heading" && plainText(block.content).trim() === title);
    if (at < 0) {
      end.push(...blocks);
      continue;
    }
    result.splice(at + 1, 0, ...blocks);
  }
  return [...top, ...result, ...end];
}
