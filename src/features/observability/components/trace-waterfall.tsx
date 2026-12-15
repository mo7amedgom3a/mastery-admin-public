import { useMemo, useState } from "react";

import type { TraceSpan } from "@/lib/api";
import { useT } from "@/lib/i18n";

type Row = TraceSpan & { depth: number };

/** Spans in tree order (parent before children, siblings by start), with their depth. */
function orderSpans(spans: TraceSpan[]): Row[] {
  const ids = new Set(spans.map((s) => s.span_id));
  const children = new Map<string, TraceSpan[]>();
  const roots: TraceSpan[] = [];
  for (const span of spans) {
    if (span.parent_id && ids.has(span.parent_id)) {
      const list = children.get(span.parent_id) ?? [];
      list.push(span);
      children.set(span.parent_id, list);
    } else {
      roots.push(span);
    }
  }
  const byStart = (a: TraceSpan, b: TraceSpan) => a.start_ms - b.start_ms;
  const out: Row[] = [];
  const walk = (span: TraceSpan, depth: number) => {
    out.push({ ...span, depth });
    for (const child of (children.get(span.span_id) ?? []).sort(byStart)) walk(child, depth + 1);
  };
  for (const root of roots.sort(byStart)) walk(root, 0);
  return out;
}

const SERVICE_COLORS = ["var(--sky)", "var(--purple)", "var(--teal)", "var(--coral)", "var(--yellow)"];

/**
 * Span waterfall: one row per span, a bar placed on the trace's time axis. Click a row for its
 * attributes. Plain CSS; always left-to-right because it is a time axis.
 */
export function TraceWaterfall({ spans }: { spans: TraceSpan[] }) {
  const t = useT();
  const [open, setOpen] = useState<string | null>(null);
  const rows = useMemo(() => orderSpans(spans), [spans]);
  const start = Math.min(...spans.map((s) => s.start_ms));
  const end = Math.max(...spans.map((s) => s.start_ms + s.duration_ms));
  const total = Math.max(end - start, 1);
  const services = Array.from(new Set(spans.map((s) => s.service)));
  const color = (service: string) => SERVICE_COLORS[services.indexOf(service) % SERVICE_COLORS.length];

  if (!spans.length) return <p className="ma-cell-sub">{t("لا توجد امتدادات.", "No spans.")}</p>;

  return (
    <div dir="ltr" style={{ fontSize: 12 }}>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBlockEnd: 8 }}>
        {services.map((service) => (
          <span key={service} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span style={{ width: 10, height: 10, background: color(service), display: "inline-block" }} />
            {service || "—"}
          </span>
        ))}
        <span className="ma-cell-sub" style={{ marginInlineStart: "auto" }}>
          {total.toFixed(1)} ms · {spans.length} {t("امتداد", "spans")}
        </span>
      </div>
      <div style={{ borderBlockStart: "1px solid var(--line)" }}>
        {rows.map((span) => {
          const left = ((span.start_ms - start) / total) * 100;
          const width = Math.max((span.duration_ms / total) * 100, 0.4);
          const isError = span.status === "error";
          return (
            <div key={span.span_id} style={{ borderBlockEnd: "1px solid var(--line)" }}>
              <button
                type="button"
                onClick={() => setOpen(open === span.span_id ? null : span.span_id)}
                aria-expanded={open === span.span_id}
                style={{
                  display: "grid",
                  gridTemplateColumns: "minmax(180px, 38%) 1fr 72px",
                  alignItems: "center",
                  gap: 8,
                  width: "100%",
                  padding: "4px 0",
                  background: "none",
                  border: 0,
                  cursor: "pointer",
                  textAlign: "left",
                  color: "inherit",
                  font: "inherit",
                }}
              >
                <span
                  title={span.name}
                  style={{
                    paddingInlineStart: span.depth * 12,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    color: isError ? "var(--danger)" : undefined,
                    fontWeight: isError ? 600 : undefined,
                  }}
                >
                  {isError ? "● " : ""}
                  {span.name}
                </span>
                <span style={{ position: "relative", height: 12, background: "var(--surface-alt)" }}>
                  <span
                    style={{
                      position: "absolute",
                      insetBlock: 0,
                      left: `${left}%`,
                      width: `${width}%`,
                      background: isError ? "var(--danger)" : color(span.service),
                    }}
                  />
                </span>
                <span className="ma-num" style={{ textAlign: "right" }}>
                  {span.duration_ms.toFixed(1)} ms
                </span>
              </button>
              {open === span.span_id ? (
                <pre className="ma-code" style={{ margin: "0 0 8px", maxHeight: 240 }}>
                  {JSON.stringify({ service: span.service, status: span.status, ...span.attributes }, null, 2)}
                </pre>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
