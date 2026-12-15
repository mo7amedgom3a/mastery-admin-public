import type { ReactNode } from "react";

import { ApiError } from "@/lib/api/client";
import type { ObsTimelineKind } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { AppLink } from "@/components/ui/app-link";
import { Alert, Badge, ErrorAlert, type BadgeDef } from "@/components/ui/kit";
import { isRequestId } from "@/features/observability/obs-utils";

export function RequestLink({ id, label }: { id: string | null | undefined; label?: ReactNode }) {
  if (!isRequestId(id)) return <span className="ma-cell-sub">—</span>;
  return (
    <AppLink to={`/observability/requests/${encodeURIComponent(id)}`} className="ma-link">
      <bdi className="ma-num">{label ?? id.slice(0, 12)}</bdi>
    </AppLink>
  );
}

const VIA: Record<string, BadgeDef> = {
  human: { label: { ar: "موظف", en: "Staff" }, tone: "neutral" },
  agent: { label: { ar: "وكيل ذكاء اصطناعي", en: "AI agent" }, tone: "info" },
  mcp: { label: { ar: "MCP", en: "MCP" }, tone: "warning" },
};

export function ViaBadge({ via, actorType }: { via: string; actorType?: string }) {
  // System jobs have no person behind them; the mirror defaults their `via` to human.
  if (actorType === "system") return <Badge def={{ label: { ar: "النظام", en: "System" }, tone: "neutral" }} />;
  return <Badge def={VIA[via] ?? VIA.human} />;
}

const KIND: Record<ObsTimelineKind, BadgeDef> = {
  behavior: { label: { ar: "تصفح", en: "Behavior" }, tone: "neutral" },
  auth: { label: { ar: "دخول", en: "Sign-in" }, tone: "info" },
  audit: { label: { ar: "تعديل إداري", en: "Admin change" }, tone: "warning" },
  security: { label: { ar: "أمني", en: "Security" }, tone: "danger" },
};

export function KindBadge({ kind }: { kind: ObsTimelineKind }) {
  return <Badge def={KIND[kind] ?? KIND.behavior} />;
}

export function StatusCode({ code }: { code: number | null | undefined }) {
  if (!code) return <span className="ma-cell-sub">—</span>;
  const tone = code >= 500 ? "var(--danger)" : code >= 400 ? "var(--warning)" : undefined;
  return (
    <span className="ma-num" style={tone ? { color: tone, fontWeight: 600 } : undefined}>
      {code}
    </span>
  );
}

/**
 * Error state for observability reads. A 503 means the event store or Grafana is unreachable
 * (or not set up yet); a 404 means this API has no observability routes yet. Both point staff to
 * the SQL-backed pages, which keep the last 15 days.
 */
export function ObsError({ error, fallback }: { error: unknown; fallback?: { href: string; label: ReactNode } }) {
  const t = useT();
  if (!error) return null;
  if (error instanceof ApiError && (error.status === 503 || error.status === 404)) {
    return (
      <Alert
        kind="warning"
        icon="alert"
        title={
          error.status === 503
            ? t("مخزن الأحداث غير متاح الآن", "The event store is unavailable right now")
            : t("هذه الخدمة غير مفعّلة على الخادم بعد", "This service is not enabled on the API yet")
        }
      >
        {t(
          "السجل الكامل يُقرأ من مخزن الأحداث. آخر 15 يومًا ما زالت متاحة في الصفحات القديمة.",
          "Full history is read from the event store. The last 15 days are still available on the older pages.",
        )}
        {fallback ? (
          <>
            {" "}
            <AppLink to={fallback.href} className="ma-link">
              {fallback.label}
            </AppLink>
          </>
        ) : null}
      </Alert>
    );
  }
  return <ErrorAlert error={error} />;
}

function stable(value: unknown): string {
  if (value === undefined) return "—";
  return JSON.stringify(value, null, 2) ?? "—";
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/**
 * Before/after view of an audit row: the changed fields first (one row each), then both full
 * documents. Secrets are already redacted by the backend.
 */
export function JsonDiff({ before, after }: { before: unknown; after: unknown }) {
  const t = useT();
  const b = asObject(before);
  const a = asObject(after);
  const changed =
    b || a
      ? Array.from(new Set([...Object.keys(b ?? {}), ...Object.keys(a ?? {})]))
          .filter((key) => stable(b?.[key]) !== stable(a?.[key]))
          .sort()
      : [];

  return (
    <div className="ma-stack">
      {changed.length ? (
        <div className="ma-table-wrap">
          <table className="ma-table">
            <thead>
              <tr>
                <th>{t("الحقل", "Field")}</th>
                <th>{t("قبل", "Before")}</th>
                <th>{t("بعد", "After")}</th>
              </tr>
            </thead>
            <tbody>
              {changed.map((key) => (
                <tr key={key}>
                  <td>
                    <bdi className="ma-num">{key}</bdi>
                  </td>
                  <td>
                    <pre className="ma-code" style={{ margin: 0, maxHeight: 160, background: "color-mix(in srgb, var(--danger) 8%, transparent)" }}>
                      {stable(b?.[key])}
                    </pre>
                  </td>
                  <td>
                    <pre className="ma-code" style={{ margin: 0, maxHeight: 160, background: "color-mix(in srgb, var(--success) 10%, transparent)" }}>
                      {stable(a?.[key])}
                    </pre>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <div className="ma-cols ma-cols--2">
        <div>
          <h4 className="ma-diff-title">{t("قبل", "Before")}</h4>
          <pre className="ma-code">{before == null ? "—" : stable(before)}</pre>
        </div>
        <div>
          <h4 className="ma-diff-title">{t("بعد", "After")}</h4>
          <pre className="ma-code">{after == null ? "—" : stable(after)}</pre>
        </div>
      </div>
    </div>
  );
}
