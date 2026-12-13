import { useState } from "react";

/** Page sizes staff can pick on a list (BUG-031). */
export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;

const STORAGE_PREFIX = "ma:page-size:";

/** The choices for a list: the standard sizes up to the endpoint's `max`, plus the list's own default. */
export function pageSizeChoices(defaultSize: number, max = 100): number[] {
  return [...new Set([...PAGE_SIZE_OPTIONS.filter((size) => size <= max), Math.min(defaultSize, max)])].sort((a, b) => a - b);
}

function read(key: string, fallback: number, max: number): number {
  try {
    const stored = Number(window.localStorage.getItem(STORAGE_PREFIX + key));
    return Number.isInteger(stored) && stored >= 1 && stored <= max ? stored : fallback;
  } catch {
    return fallback;
  }
}

/**
 * The page size of one list, remembered per list in localStorage (`key` = the list's query key).
 * `max` is the endpoint's `limit` maximum.
 */
export function usePageSize(key: readonly unknown[] | string, defaultSize: number, max = 100): [number, (size: number) => void] {
  const storageKey = typeof key === "string" ? key : JSON.stringify(key);
  const fallback = Math.min(defaultSize, max);
  const [size, setSize] = useState(() => read(storageKey, fallback, max));
  const update = (next: number) => {
    setSize(next);
    try {
      window.localStorage.setItem(STORAGE_PREFIX + storageKey, String(next));
    } catch {
      // Private mode or a full quota: the choice just isn't remembered.
    }
  };
  return [size, update];
}
