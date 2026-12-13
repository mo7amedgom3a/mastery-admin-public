/**
 * Where a page was opened from, when that page lives elsewhere in the navigation (QA BUG-091/096).
 * The ops inbox links to tickets, payouts and failed payments, which belong to other modules, so the
 * nav-derived breadcrumb alone loses the way back. Links pass `state={originState(inboxOrigin)}`;
 * the shell reads it, keeps it while the user stays inside that page, and puts it in the breadcrumb.
 */
export type NavOrigin = { href: string; ar: string; en: string };

export const inboxOrigin: NavOrigin = { href: "/dashboard/inbox", ar: "صندوق المهام", en: "Ops inbox" };
export const dashboardOrigin: NavOrigin = { href: "/dashboard", ar: "لوحة المؤشرات", en: "Dashboard" };

export function originState(origin: NavOrigin): { from: NavOrigin } {
  return { from: origin };
}

export function readOrigin(state: unknown): NavOrigin | null {
  const from = (state as { from?: Partial<NavOrigin> } | null)?.from;
  return from && typeof from.href === "string" && typeof from.ar === "string" && typeof from.en === "string"
    ? { href: from.href, ar: from.ar, en: from.en }
    : null;
}
