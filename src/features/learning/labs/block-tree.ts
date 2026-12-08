import type { BlockNode, BlockPage } from "@/lib/api";

/**
 * Pure helpers for the nested block tree of a `blocks` scenario. Containers (`columns`, `tabs`,
 * `panel`) hold `children`; every other block is a leaf. A `parentId` of `null` means the page's own
 * top-level list. Block ids are unique across the whole document, so an id finds one block.
 */

export type Located = { block: BlockNode; parentId: string | null; index: number; depth: number };

/** Every block of a list and its descendants, depth-first. */
export function flatten(blocks: readonly BlockNode[]): BlockNode[] {
  return blocks.flatMap((block) => [block, ...flatten(block.children ?? [])]);
}

export function locate(blocks: readonly BlockNode[], id: string | null, parentId: string | null = null, depth = 0): Located | null {
  if (!id) return null;
  for (const [index, block] of blocks.entries()) {
    if (block.id === id) return { block, parentId, index, depth };
    const inner = locate(block.children ?? [], id, block.id, depth + 1);
    if (inner) return inner;
  }
  return null;
}

/** Replace the list that `parentId` owns (the top level when `null`). */
export function mapList(blocks: BlockNode[], parentId: string | null, update: (list: BlockNode[]) => BlockNode[]): BlockNode[] {
  if (parentId === null) return update(blocks);
  return blocks.map((block) =>
    block.id === parentId
      ? { ...block, children: update(block.children ?? []) }
      : block.children?.length
        ? { ...block, children: mapList(block.children, parentId, update) }
        : block,
  );
}

export function mapBlock(blocks: BlockNode[], id: string, update: (block: BlockNode) => BlockNode): BlockNode[] {
  return blocks.map((block) =>
    block.id === id
      ? update(block)
      : block.children?.length
        ? { ...block, children: mapBlock(block.children, id, update) }
        : block,
  );
}

export function removeBlock(blocks: BlockNode[], id: string): BlockNode[] {
  return blocks
    .filter((block) => block.id !== id)
    .map((block) => (block.children?.length ? { ...block, children: removeBlock(block.children, id) } : block));
}

/** Insert `block` into the list `parentId` owns, after `afterId` when it is in that list, else at the end. */
export function insertBlock(blocks: BlockNode[], parentId: string | null, block: BlockNode, afterId: string | null = null): BlockNode[] {
  return mapList(blocks, parentId, (list) => {
    const at = afterId ? list.findIndex((item) => item.id === afterId) : -1;
    const next = [...list];
    next.splice(at >= 0 ? at + 1 : next.length, 0, block);
    return next;
  });
}

/** Move a block up or down among its siblings. */
export function shiftBlock(blocks: BlockNode[], id: string, delta: number): BlockNode[] {
  const found = locate(blocks, id);
  if (!found) return blocks;
  return mapList(blocks, found.parentId, (list) => {
    const to = found.index + delta;
    if (to < 0 || to >= list.length) return list;
    const next = [...list];
    const [moved] = next.splice(found.index, 1);
    next.splice(to, 0, moved);
    return next;
  });
}

function slug(value: string): string {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "block";
}

export function allBlockIds(pages: readonly BlockPage[]): Set<string> {
  return new Set(pages.flatMap((page) => flatten(page.blocks).map((block) => block.id)));
}

/** A new id of the form `<type>-<n>` that no block in the document uses yet. */
export function uniqueBlockId(taken: Set<string>, type: string): string {
  let index = taken.size + 1;
  while (taken.has(`${slug(type)}-${index}`)) index += 1;
  const id = `${slug(type)}-${index}`;
  taken.add(id);
  return id;
}

/** A deep copy with fresh ids for the block and all of its descendants. */
export function cloneWithNewIds(block: BlockNode, taken: Set<string>): BlockNode {
  return {
    ...structuredClone(block),
    id: uniqueBlockId(taken, block.type),
    children: (block.children ?? []).map((child) => cloneWithNewIds(child, taken)),
  };
}

/**
 * Validation issues carry index paths (`/pages/0/blocks/2/children/1/props/title`). This maps each
 * block's index path to its id, so issues can be attached to the block they are about.
 */
export function blockPaths(pages: readonly BlockPage[]): Map<string, string> {
  const map = new Map<string, string>();
  const visit = (blocks: readonly BlockNode[], prefix: string, key: "blocks" | "children") =>
    blocks.forEach((block, index) => {
      const path = `${prefix}/${key}/${index}`;
      map.set(path, block.id);
      visit(block.children ?? [], path, "children");
    });
  pages.forEach((page, index) => visit(page.blocks, `/pages/${index}`, "blocks"));
  return map;
}

/** The block an issue path points into (the deepest block on the path) and the rest of the path. */
export function issueOwner(path: string, paths: Map<string, string>): { blockId: string; rest: string } | null {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  const match = /^(\/pages\/\d+\/blocks\/\d+(?:\/children\/\d+)*)(.*)$/.exec(normalized);
  if (!match) return null;
  const blockId = paths.get(match[1]);
  return blockId ? { blockId, rest: match[2] } : null;
}
