/**
 * The record the admin is looking at, taken from the URL so the agent can answer "this order" /
 * "this customer" without asking. Admin routes put refs (`b2c:…`, `legacy:…`) or UUIDs in a path
 * segment; the last such segment wins (`/catalog/products/b2c:12/curriculum` → `b2c:12`).
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function pageRef(pathname: string): string | null {
  const segments = pathname.split("/").filter(Boolean).map((segment) => {
    try {
      return decodeURIComponent(segment);
    } catch {
      return segment;
    }
  });
  for (let index = segments.length - 1; index >= 0; index -= 1) {
    const segment = segments[index];
    if (/^(b2c|legacy):[\w-]+$/i.test(segment) || UUID.test(segment) || /^\d+$/.test(segment)) {
      // A bare number only means something next to its collection name.
      return /^\d+$/.test(segment) ? `${segments[index - 1] ?? "record"}:${segment}` : segment;
    }
  }
  return null;
}

/** Fired on `window` after a copilot turn saved data, so pages with local editor state can reload. */
export const COPILOT_CHANGED_EVENT = "mastery:copilot-changed";
