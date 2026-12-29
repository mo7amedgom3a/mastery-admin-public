/**
 * What an agent shows next to its answer (`present.*` tools): a chart, a table or a row of KPI tiles,
 * built from the numbers a data tool of the same conversation returned (the card names that step).
 * Kit tokens and palette, recharts through the shared ChartContainer, charts LTR inside RTL pages
 * (numbers read left to right), tables sortable and copyable, and every chart / table exports to a
 * branded `.xlsx` with the shared exporter.
 */
import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";

import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Icon } from "@/components/ui/icon";
import { toast } from "@/components/ui/toast";
import { dayDate } from "@/lib/dates";
import type {
  AgentVisual,
  ChartVisualSpec,
  KpiVisualSpec,
  TableColumnType,
  TableVisualSpec,
  VisualCell,
} from "@/lib/api/agents/agents";
import { cn } from "@/lib/cn";
import { formatCompact, formatNumber, formatPercent } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";

/** Series colours in kit order (coral first, like the brand). */
const VISUAL_PALETTE = ["var(--coral)", "var(--purple)", "var(--teal)", "var(--sky)", "var(--yellow)", "var(--pink)"];

const MAX_TABLE_ROWS = 50;

function toNumber(value: VisualCell | undefined): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "" && !Number.isNaN(Number(value))) return Number(value);
  return null;
}

function formatMoney(value: number, currency: string | null | undefined): string {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency: currency || "USD", maximumFractionDigits: 2 }).format(value);
  } catch {
    return `${formatNumber(value)} ${currency ?? ""}`.trim();
  }
}

/** A table cell as text, by its column type. */
function formatCell(value: VisualCell | undefined, type: TableColumnType, currency?: string | null): string {
  if (value === null || value === undefined || value === "") return "—";
  const number = toNumber(value);
  if (type === "money" && number !== null) return formatMoney(number, currency);
  if (type === "percent" && number !== null) return formatPercent(number);
  if (type === "number" && number !== null) return formatNumber(number);
  if (type === "date" && typeof value === "string") return value.slice(0, 10);
  return String(value);
}

function withUnit(value: number, unit: string | null | undefined): string {
  if (unit === "%") return formatPercent(value);
  return unit ? `${formatCompact(value)} ${unit}` : formatCompact(value);
}

// ---- the frame ------------------------------------------------------------------------------------------

function VisualFrame({
  title,
  subtitle,
  source,
  onExport,
  onCopy,
  children,
}: {
  title?: string | null;
  subtitle?: string | null;
  source?: string;
  onExport?: () => void;
  onCopy?: () => void;
  children: React.ReactNode;
}) {
  const t = useT();
  return (
    <figure className="m-0 grid gap-2.5 rounded-2xl border border-line bg-surface p-3.5" data-testid="agent-visual">
      {title || onExport || onCopy ? (
        <figcaption className="flex items-start justify-between gap-3">
          <div className="grid min-w-0 gap-0.5">
            {title ? (
              <span dir="auto" className="text-[14px] font-bold text-fg">
                {title}
              </span>
            ) : null}
            {subtitle ? (
              <span dir="auto" className="text-[12px] text-fg-muted">
                {subtitle}
              </span>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {onCopy ? (
              <button
                type="button"
                onClick={onCopy}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-[12px] font-bold text-fg-muted transition-colors hover:text-fg focus-visible:outline-2 focus-visible:outline-[var(--focus)]"
              >
                <Icon name="copy" className="size-3.5" />
                {t("نسخ", "Copy")}
              </button>
            ) : null}
            {onExport ? (
              <button
                type="button"
                onClick={onExport}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-[12px] font-bold text-fg-muted transition-colors hover:text-fg focus-visible:outline-2 focus-visible:outline-[var(--focus)]"
              >
                <Icon name="download" className="size-3.5" />
                Excel
              </button>
            ) : null}
          </div>
        </figcaption>
      ) : null}
      {children}
      {source ? (
        <span className="text-[11.5px] text-fg-muted">
          {t("المصدر:", "From:")} <span dir="auto">{source}</span>
        </span>
      ) : null}
    </figure>
  );
}

// ---- chart ---------------------------------------------------------------------------------------------

function VisualChart({ spec }: { spec: ChartVisualSpec }) {
  const config = useMemo<ChartConfig>(
    () =>
      Object.fromEntries(
        spec.series.map((series, index) => [series.key, { label: series.label, color: VISUAL_PALETTE[index % VISUAL_PALETTE.length] }]),
      ),
    [spec.series],
  );
  const rows = useMemo(
    () =>
      spec.rows.map((row) => ({
        ...row,
        ...Object.fromEntries(spec.series.map((series) => [series.key, toNumber(row[series.key])])),
      })),
    [spec.rows, spec.series],
  );
  const tooltip = (
    <ChartTooltip
      content={<ChartTooltipContent valueFormatter={(value) => (typeof value === "number" ? withUnit(value, spec.unit) : String(value))} />}
    />
  );
  const legend = spec.series.length > 1 ? <ChartLegend content={<ChartLegendContent />} /> : null;
  const axes = (
    <>
      <CartesianGrid vertical={false} />
      <XAxis dataKey={spec.x_key} tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} />
      <YAxis width={52} tickLine={false} axisLine={false} tickFormatter={(value: number) => formatCompact(value)} />
    </>
  );
  const margin = { top: 8, right: 12, bottom: 4, left: 4 };

  if (spec.kind === "pie" || spec.kind === "donut") {
    const series = spec.series[0];
    const slices = rows.map((row, index) => ({
      name: String(row[spec.x_key] ?? ""),
      value: toNumber(row[series.key] as VisualCell) ?? 0,
      fill: VISUAL_PALETTE[index % VISUAL_PALETTE.length],
    }));
    const sliceConfig: ChartConfig = Object.fromEntries(slices.map((slice) => [slice.name, { label: slice.name, color: slice.fill }]));
    return (
      <ChartContainer config={sliceConfig} className="h-[240px] w-full" dir="ltr">
        <PieChart>
          <ChartTooltip content={<ChartTooltipContent nameKey="name" hideLabel valueFormatter={(value) => (typeof value === "number" ? withUnit(value, spec.unit) : String(value))} />} />
          <Pie data={slices} dataKey="value" nameKey="name" innerRadius={spec.kind === "donut" ? 56 : 0} outerRadius={92} strokeWidth={2} stroke="var(--surface)">
            {slices.map((slice) => (
              <Cell key={slice.name} fill={slice.fill} />
            ))}
          </Pie>
          <ChartLegend content={<ChartLegendContent nameKey="name" />} />
        </PieChart>
      </ChartContainer>
    );
  }
  if (spec.kind === "bar" || spec.kind === "stacked_bar") {
    const stacked = spec.kind === "stacked_bar";
    return (
      <ChartContainer config={config} className="h-[260px] w-full" dir="ltr">
        <BarChart data={rows} margin={margin}>
          {axes}
          {tooltip}
          {legend}
          {spec.series.map((series, index) => (
            <Bar
              key={series.key}
              dataKey={series.key}
              fill={`var(--color-${series.key})`}
              stackId={stacked ? "stack" : undefined}
              radius={stacked && index < spec.series.length - 1 ? 0 : [4, 4, 0, 0]}
              maxBarSize={32}
            />
          ))}
        </BarChart>
      </ChartContainer>
    );
  }
  if (spec.kind === "area") {
    return (
      <ChartContainer config={config} className="h-[260px] w-full" dir="ltr">
        <AreaChart data={rows} margin={margin}>
          {axes}
          {tooltip}
          {legend}
          {spec.series.map((series) => (
            <Area
              key={series.key}
              type="monotone"
              dataKey={series.key}
              stroke={`var(--color-${series.key})`}
              fill={`var(--color-${series.key})`}
              fillOpacity={0.18}
              strokeWidth={2}
            />
          ))}
        </AreaChart>
      </ChartContainer>
    );
  }
  return (
    <ChartContainer config={config} className="h-[260px] w-full" dir="ltr">
      <LineChart data={rows} margin={margin}>
        {axes}
        {tooltip}
        {legend}
        {spec.series.map((series) => (
          <Line key={series.key} type="monotone" dataKey={series.key} stroke={`var(--color-${series.key})`} strokeWidth={2} dot={rows.length <= 16} />
        ))}
      </LineChart>
    </ChartContainer>
  );
}

// ---- table ---------------------------------------------------------------------------------------------

function VisualTable({ spec }: { spec: TableVisualSpec }) {
  const t = useT();
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [all, setAll] = useState(false);
  const rows = useMemo(() => {
    if (!sort) return spec.rows;
    const column = spec.columns.find((item) => item.key === sort.key);
    const numeric = column && column.type !== "text" && column.type !== "date";
    return [...spec.rows].sort((a, b) => {
      const left = a[sort.key];
      const right = b[sort.key];
      if (left === null || left === undefined) return 1;
      if (right === null || right === undefined) return -1;
      if (numeric) return ((toNumber(left) ?? 0) - (toNumber(right) ?? 0)) * sort.dir;
      return String(left).localeCompare(String(right), undefined, { numeric: true }) * sort.dir;
    });
  }, [spec.rows, spec.columns, sort]);
  const shown = all ? rows : rows.slice(0, MAX_TABLE_ROWS);
  return (
    <div className="grid gap-2">
      <div className="max-h-[420px] overflow-auto rounded-xl border border-line">
        <table className="w-full border-collapse text-[13px]">
          <thead className="sticky top-0 bg-[var(--ink,#17161b)] text-[12px] text-white">
            <tr>
              {spec.columns.map((column) => {
                const active = sort?.key === column.key;
                const end = column.type !== "text" && column.type !== "date";
                return (
                  <th key={column.key} scope="col" className={cn("px-3 py-2 font-bold whitespace-nowrap", end ? "text-end" : "text-start")}>
                    <button
                      type="button"
                      onClick={() => setSort(active ? { key: column.key, dir: sort.dir === 1 ? -1 : 1 } : { key: column.key, dir: end ? -1 : 1 })}
                      className="inline-flex cursor-pointer items-center gap-1 text-inherit"
                      aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : undefined}
                    >
                      <span dir="auto">{column.label}</span>
                      {active ? <span aria-hidden="true">{sort.dir === 1 ? "▲" : "▼"}</span> : null}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((row, index) => (
              <tr key={index} className="border-t border-line odd:bg-[color-mix(in_oklab,var(--cream,#fffeeb)_55%,var(--surface))]">
                {spec.columns.map((column) => {
                  const end = column.type !== "text" && column.type !== "date";
                  return (
                    <td key={column.key} dir="auto" className={cn("px-3 py-1.5 text-fg", end ? "text-end tabular-nums" : "text-start")}>
                      {formatCell(row[column.key], column.type, spec.currency)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > MAX_TABLE_ROWS ? (
        <button type="button" onClick={() => setAll((value) => !value)} className="cursor-pointer justify-self-start text-[12px] font-bold text-[var(--agent,var(--purple))]">
          {all ? t("عرض أقل", "Show less") : t(`عرض كل الصفوف (${rows.length})`, `Show all ${rows.length} rows`)}
        </button>
      ) : null}
    </div>
  );
}

// ---- KPI tiles -----------------------------------------------------------------------------------------

function Sparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values.map((value, index) => `${(index / (values.length - 1)) * 100},${28 - ((value - min) / span) * 26}`).join(" ");
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="h-7 w-full" aria-hidden="true">
      <polyline points={points} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function VisualKpis({ spec }: { spec: KpiVisualSpec }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2">
      {spec.items.map((item, index) => {
        const number = toNumber(item.value as VisualCell);
        const delta = item.delta_percent;
        return (
          <div key={`${item.label}-${index}`} className="grid gap-1 rounded-xl border border-line bg-surface p-3" data-testid="agent-kpi">
            <span dir="auto" className="text-[12px] font-bold text-fg-muted">
              {item.label}
            </span>
            <span dir="ltr" className="text-start text-[20px] font-bold text-fg tabular-nums">
              {number !== null ? (item.unit === "%" ? formatPercent(number) : formatNumber(number)) : String(item.value)}
              {item.unit && item.unit !== "%" ? <span className="ms-1 text-[12px] font-bold text-fg-muted">{item.unit}</span> : null}
            </span>
            {typeof delta === "number" ? (
              <span
                dir="ltr"
                className={cn(
                  "text-start text-[12px] font-bold tabular-nums",
                  delta > 0 ? "text-[color-mix(in_oklab,var(--teal)_70%,var(--text))]" : delta < 0 ? "text-[var(--danger)]" : "text-fg-muted",
                )}
              >
                {delta > 0 ? "▲" : delta < 0 ? "▼" : "•"} {formatPercent(Math.abs(delta))}
              </span>
            ) : null}
            {item.trend?.length ? <Sparkline values={item.trend} color={VISUAL_PALETTE[index % VISUAL_PALETTE.length]} /> : null}
            {item.hint ? (
              <span dir="auto" className="text-[11.5px] text-fg-muted">
                {item.hint}
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

// ---- export / copy -------------------------------------------------------------------------------------

type Grid = { title: string; columns: { key: string; header: string; type: TableColumnType }[]; rows: Record<string, VisualCell>[]; currency?: string | null };

function gridOf(visual: AgentVisual): Grid | null {
  if (visual.kind === "table") {
    return { title: visual.spec.title, currency: visual.spec.currency, rows: visual.spec.rows, columns: visual.spec.columns.map((column) => ({ key: column.key, header: column.label, type: column.type })) };
  }
  if (visual.kind === "chart") {
    const spec = visual.spec;
    return {
      title: spec.title,
      rows: spec.rows,
      columns: [
        { key: spec.x_key, header: spec.x_key, type: "text" },
        ...spec.series.map((series) => ({ key: series.key, header: series.label, type: (spec.unit === "%" ? "percent" : "number") as TableColumnType })),
      ],
    };
  }
  return null;
}

async function exportGrid(grid: Grid, rtl: boolean, generatedAtLabel: string): Promise<void> {
  const { exportTableToExcel } = await import("@/lib/export/excel");
  await exportTableToExcel<Record<string, VisualCell>>({
    filename: `${grid.title.replace(/[^\p{L}\p{N} _-]+/gu, "").trim().slice(0, 60) || "mastery-export"}.xlsx`,
    title: grid.title,
    rtl,
    generatedAtLabel,
    rows: grid.rows,
    columns: grid.columns.map((column) => ({
      key: column.key,
      header: column.header,
      kind: column.type === "money" ? "money" : column.type === "number" ? "number" : column.type === "date" ? "date" : "text",
      currency: column.type === "money" ? () => grid.currency ?? "USD" : undefined,
      value: (row) => {
        const value = row[column.key];
        if (column.type === "percent") return toNumber(value) !== null ? formatPercent(toNumber(value) as number) : null;
        if (column.type === "date" && typeof value === "string") return dayDate(value);
        if (column.type === "number" || column.type === "money") return toNumber(value);
        return value === null || value === undefined ? null : String(value);
      },
    })),
  });
}

function tsv(grid: Grid): string {
  const head = grid.columns.map((column) => column.header).join("\t");
  const body = grid.rows.map((row) => grid.columns.map((column) => formatCell(row[column.key], column.type, grid.currency)).join("\t"));
  return [head, ...body].join("\n");
}

// ---- public --------------------------------------------------------------------------------------------

export function ChatVisual({ visual, sourceLabel }: { visual: AgentVisual; sourceLabel?: string }) {
  const t = useT();
  const lang = useLang();
  const grid = gridOf(visual);
  const onExport = grid
    ? () => {
        exportGrid(grid, lang === "ar", t(`أُنشئ ${new Date().toISOString().slice(0, 10)}`, `Generated ${new Date().toISOString().slice(0, 10)}`)).catch(() =>
          toast.error(t("تعذّر تصدير الملف", "The export failed")),
        );
      }
    : undefined;
  const onCopy =
    visual.kind === "table" && grid
      ? () => {
          navigator.clipboard
            ?.writeText(tsv(grid))
            .then(() => toast.success(t("نُسخ الجدول", "Table copied")))
            .catch(() => undefined);
        }
      : undefined;
  const subtitle = visual.kind === "kpis" ? null : visual.spec.subtitle;
  return (
    <VisualFrame title={visual.spec.title} subtitle={subtitle} source={sourceLabel ?? visual.source} onExport={onExport} onCopy={onCopy}>
      {visual.kind === "chart" ? <VisualChart spec={visual.spec} /> : null}
      {visual.kind === "table" ? <VisualTable spec={visual.spec} /> : null}
      {visual.kind === "kpis" ? <VisualKpis spec={visual.spec} /> : null}
    </VisualFrame>
  );
}

export function ChatVisuals({ visuals, sourceLabel }: { visuals: AgentVisual[]; sourceLabel?: (source: string) => string | undefined }) {
  if (!visuals.length) return null;
  return (
    <div className="grid gap-2.5">
      {visuals.map((visual) => (
        <ChatVisual key={visual.id} visual={visual} sourceLabel={sourceLabel?.(visual.source)} />
      ))}
    </div>
  );
}
