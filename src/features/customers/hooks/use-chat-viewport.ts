import { type RefObject, useEffect, useLayoutEffect } from "react";

/**
 * Keeps the ticket chat inside the screen.
 * - Inline: writes `--chat-top` (the console's distance from the page top) so the CSS height is
 *   "what is left of the viewport", whatever the page head's height (long subjects wrap to 2–3 lines).
 * - Expanded: locks the page scroll and closes on Escape (unless a dialog or a list is open).
 */
export function useChatViewport(ref: RefObject<HTMLElement | null>, ready: boolean, expanded: boolean, collapse: () => void) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !ready || expanded) return;
    const measure = () => {
      const top = Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY));
      el.style.setProperty("--chat-top", `${top}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (el.previousElementSibling) observer.observe(el.previousElementSibling);
    if (el.parentElement) observer.observe(el.parentElement);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [ref, ready, expanded]);

  useEffect(() => {
    if (!expanded) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector('[role="dialog"], [role="listbox"], [role="menu"]')) return;
      collapse();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [expanded, collapse]);
}
