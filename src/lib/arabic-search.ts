/*
 * Name matching for client-side pickers: Arabic spelling variants compare as one letter («أحمد» = «احمد»,
 * «هبة» = «هبه»), diacritics and case are ignored, and the words may come in any order.
 */

const VARIANTS: Record<string, string> = { أ: "ا", إ: "ا", آ: "ا", ٱ: "ا", ى: "ي", ئ: "ي", ؤ: "و", ة: "ه" };

export function foldSearchText(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFKC")
    .replace(/[\u064B-\u065F\u0670\u0640\u200B-\u200F\u2060\uFEFF]/g, "")
    .replace(/[أإآٱىئؤة]/g, (letter) => VARIANTS[letter] ?? letter)
    .toLowerCase();
}

/** The words of a query. One-letter words («أ.», «د.») are titles: dropped unless nothing else was typed. */
export function searchTokens(query: string): string[] {
  const words = foldSearchText(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const long = words.filter((word) => word.length > 1);
  return long.length > 0 ? long : words;
}

/** Every word of the query is somewhere in `text` (already folded with `foldSearchText`). */
export function matchesTokens(text: string, tokens: string[]): boolean {
  return tokens.every((token) => text.includes(token));
}
