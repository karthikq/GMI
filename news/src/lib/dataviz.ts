// Editorial data visualizations — the shared configuration model for the
// TipTap DataVisualization node. Everything here is plain TypeScript (no
// React, no DOM) so the same code sanitizes configs in the editor, re-checks
// them server-side on save, normalizes them at render time and stays
// importable from the node:test suite (Explicit .ts imports like review.ts).
//
// Storage: a visualization lives inside the article body's HTML as
//   <figure class="dataviz" data-dataviz data-viz-config="base64(json)">
// so configs travel with drafts, revisions and published copies without a
// separate collection. The figure's caption fallback keeps the block
// meaningful in search indexes, RSS and no-script contexts.

// ── Types ───────────────────────────────────────────────────────────────────

export const VIZ_TYPES = [
  "comparison",
  "bar",
  "barh",
  "line",
  "area",
  "pie",
  "donut",
  "stats",
  "beforeAfter",
  "progress",
  "timeline",
  "table",
] as const;
export type VizType = (typeof VIZ_TYPES)[number];

export const isVizType = (value: unknown): value is VizType =>
  (VIZ_TYPES as readonly string[]).includes(String(value));

// Per-type capabilities — drives which form sections the config modal shows
// and which fields the sanitizer keeps.
export const VIZ_TYPE_META: Record<
  VizType,
  {
    label: string;
    description: string;
    // Categorical series data (labels + series values).
    chart: boolean;
    multiSeries: boolean;
    perRowColors: boolean;
    allowNegative: boolean;
    stats: boolean;
    maxValue: boolean;
    axis: boolean;
    beforeAfter: boolean;
    timeline: boolean;
    table: boolean;
  }
> = {
  comparison: {
    label: "Comparison bars",
    description: "Horizontal bars comparing values against a shared scale.",
    chart: true, multiSeries: false, perRowColors: true, allowNegative: false,
    stats: true, maxValue: true, axis: false, beforeAfter: false, timeline: false, table: false,
  },
  bar: {
    label: "Vertical bar chart",
    description: "Columns for ranked categories; supports multiple series.",
    chart: true, multiSeries: true, perRowColors: false, allowNegative: true,
    stats: false, maxValue: true, axis: true, beforeAfter: false, timeline: false, table: false,
  },
  barh: {
    label: "Horizontal bar chart",
    description: "Classic horizontal bars with category labels on the left.",
    chart: true, multiSeries: true, perRowColors: false, allowNegative: true,
    stats: false, maxValue: true, axis: true, beforeAfter: false, timeline: false, table: false,
  },
  line: {
    label: "Line chart",
    description: "Trend over ordered categories; supports multiple series.",
    chart: true, multiSeries: true, perRowColors: false, allowNegative: true,
    stats: false, maxValue: false, axis: true, beforeAfter: false, timeline: false, table: false,
  },
  area: {
    label: "Area chart",
    description: "A filled trend line for totals over time.",
    chart: true, multiSeries: true, perRowColors: false, allowNegative: true,
    stats: false, maxValue: false, axis: true, beforeAfter: false, timeline: false, table: false,
  },
  pie: {
    label: "Pie chart",
    description: "Share-of-whole slices. Values must be non-negative.",
    chart: true, multiSeries: false, perRowColors: true, allowNegative: false,
    stats: false, maxValue: false, axis: false, beforeAfter: false, timeline: false, table: false,
  },
  donut: {
    label: "Donut chart",
    description: "Share-of-whole ring with the total in the centre.",
    chart: true, multiSeries: false, perRowColors: true, allowNegative: false,
    stats: false, maxValue: false, axis: false, beforeAfter: false, timeline: false, table: false,
  },
  stats: {
    label: "Key statistics",
    description: "A grid of headline numbers with context.",
    chart: false, multiSeries: false, perRowColors: false, allowNegative: true,
    stats: true, maxValue: false, axis: false, beforeAfter: false, timeline: false, table: false,
  },
  beforeAfter: {
    label: "Before & after",
    description: "Two figures side by side with the change highlighted.",
    chart: false, multiSeries: false, perRowColors: false, allowNegative: true,
    stats: false, maxValue: false, axis: false, beforeAfter: true, timeline: false, table: false,
  },
  progress: {
    label: "Progress bars",
    description: "Rows tracking values toward a target (default 100%).",
    chart: true, multiSeries: false, perRowColors: true, allowNegative: false,
    stats: false, maxValue: true, axis: false, beforeAfter: false, timeline: false, table: false,
  },
  timeline: {
    label: "Timeline",
    description: "Dated milestones in chronological order.",
    chart: false, multiSeries: false, perRowColors: false, allowNegative: true,
    stats: false, maxValue: false, axis: false, beforeAfter: false, timeline: true, table: false,
  },
  table: {
    label: "Data table",
    description: "A styled table of labelled rows and columns.",
    chart: false, multiSeries: false, perRowColors: false, allowNegative: true,
    stats: false, maxValue: false, axis: false, beforeAfter: false, timeline: false, table: true,
  },
};

export type VizSeries = { name: string; color: string | null; values: (number | null)[] };
export type VizStat = {
  label: string;
  value: string;
  prefix: string;
  suffix: string;
  description: string;
  color: string | null;
};
export type VizTimelineItem = { date: string; title: string; description: string };
export type VizSource = { label: string; url: string };
export type VizPoint = { label: string; value: number | null; note: string };

export type FigureStatus = "confirmed" | "estimated" | "projected" | "provisional" | "illustrative";
export const FIGURE_STATUSES: FigureStatus[] = [
  "confirmed",
  "estimated",
  "projected",
  "provisional",
  "illustrative",
];
export const FIGURE_STATUS_LABELS: Record<FigureStatus, string> = {
  confirmed: "Confirmed figures",
  estimated: "Estimated figures",
  projected: "Projected figures",
  provisional: "Provisional data",
  illustrative: "Illustrative figures",
};

export type VizConfig = {
  v: 1;
  type: VizType;
  title: string;
  subtitle: string;
  description: string;
  // Categorical data — labels[i] names the row/​slice/​point on the x axis.
  labels: string[];
  series: VizSeries[];
  // Optional per-category colour overrides (pie, donut, comparison, progress).
  rowColors: (string | null)[];
  // Headline-stat grid (stats type, plus extra stats under comparison).
  stats: VizStat[];
  // before/after pair.
  before: VizPoint | null;
  after: VizPoint | null;
  // Timeline items.
  items: VizTimelineItem[];
  // Data table.
  columns: string[];
  rows: string[][];
  // Presentation.
  valuePrefix: string;
  valueSuffix: string;
  unit: string;
  numberFormat: "plain" | "compact";
  decimals: number;
  showValues: boolean;
  showLegend: boolean;
  showGrid: boolean;
  height: number | null;
  // Fixed scale for comparison/progress/bar charts (0 = auto).
  maxValue: number | null;
  axisLabelX: string;
  axisLabelY: string;
  // Editorial integrity.
  sources: VizSource[];
  originalResearch: boolean;
  collectedAt: string;
  footnote: string;
  disclaimer: string;
  figureStatus: FigureStatus;
};

// ── Limits ──────────────────────────────────────────────────────────────────

export const VIZ_LIMITS = {
  maxLabels: 30,
  maxSeries: 4,
  maxPoints: 60,
  maxStats: 8,
  maxTimelineItems: 20,
  maxTableCols: 8,
  maxTableRows: 60,
  maxSources: 4,
  maxTitle: 160,
  maxSubtitle: 200,
  maxDescription: 600,
  maxLabel: 80,
  maxSeriesName: 60,
  maxText: 300,
  maxSourceLabel: 120,
  // Body blocks are sliced at 20K chars upstream — configs must stay
  // comfortably under that or the attribute would corrupt silently.
  maxEncodedConfig: 16_000,
  minHeight: 160,
  maxHeight: 640,
} as const;

// Editorial palette — crimson lead, then ink/blues/greens that hold up on
// both paper themes. Authors can override per row/series with hex colours.
export const VIZ_PALETTE = [
  "#c8102e",
  "#1f5a8a",
  "#0f7a4d",
  "#b07a1e",
  "#6b4f9e",
  "#0e7f8a",
  "#d9381e",
  "#7a808a",
] as const;

export const paletteColor = (index: number) => VIZ_PALETTE[index % VIZ_PALETTE.length];

// ── Small pure helpers ──────────────────────────────────────────────────────

const trim = (value: unknown, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

const num = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value)
    ? value
    : typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))
      ? Number(value)
      : null;

const bool = (value: unknown) => value === true;

// Only safe colour literals may reach stored markup — anything else (urls,
// expressions, named CSS keywords) is dropped so style attributes can't be
// smuggled in through a crafted config.
export const isSafeColor = (value: unknown): value is string =>
  typeof value === "string" && /^#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?(?:[0-9a-fA-F]{2})?$/.test(value.trim());

const color = (value: unknown): string | null => (isSafeColor(value) ? value.trim() : null);

export const isSafeUrl = (value: string) => /^https?:\/\//i.test(value.trim());
const url = (value: unknown) => {
  const s = trim(value, 500);
  return s && isSafeUrl(s) ? s : "";
};

const plainObj = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// ── Defaults ────────────────────────────────────────────────────────────────

export function defaultVizConfig(type: VizType): VizConfig {
  return {
    v: 1,
    type,
    title: "",
    subtitle: "",
    description: "",
    labels: [],
    series: [{ name: "", color: null, values: [] }],
    rowColors: [],
    stats: [],
    before: null,
    after: null,
    items: [],
    columns: [],
    rows: [],
    valuePrefix: "",
    valueSuffix: "",
    unit: "",
    numberFormat: "plain",
    decimals: 0,
    showValues: true,
    showLegend: true,
    showGrid: true,
    height: null,
    maxValue: null,
    axisLabelX: "",
    axisLabelY: "",
    sources: [],
    originalResearch: false,
    collectedAt: "",
    footnote: "",
    disclaimer: "",
    figureStatus: "confirmed",
  };
}

// ── Sanitizer ───────────────────────────────────────────────────────────────
// Turns any stored/decoded payload into a structurally complete VizConfig —
// or null when it isn't a visualization at all (unknown type). Never throws.
// Numeric fields are normalised to real numbers or null; non-finite values
// can never survive this pass.

export function sanitizeVizConfig(raw: unknown): VizConfig | null {
  if (!plainObj(raw) || !isVizType(raw.type)) return null;
  const meta = VIZ_TYPE_META[raw.type];

  const labels = (Array.isArray(raw.labels) ? raw.labels : [])
    .map((l) => trim(l, VIZ_LIMITS.maxLabel))
    .slice(0, VIZ_LIMITS.maxLabels);

  const series: VizSeries[] = (Array.isArray(raw.series) ? raw.series : [])
    .slice(0, meta.multiSeries ? VIZ_LIMITS.maxSeries : 1)
    .map((s) => {
      const src = plainObj(s) ? s : {};
      return {
        name: trim(src.name, VIZ_LIMITS.maxSeriesName),
        color: color(src.color),
        values: (Array.isArray(src.values) ? src.values : [])
          .map((v) => num(v))
          .slice(0, VIZ_LIMITS.maxPoints),
      };
    });

  const stats: VizStat[] = (Array.isArray(raw.stats) ? raw.stats : [])
    .slice(0, VIZ_LIMITS.maxStats)
    .map((s) => {
      const src = plainObj(s) ? s : {};
      return {
        label: trim(src.label, VIZ_LIMITS.maxLabel),
        value: trim(src.value, 40),
        prefix: trim(src.prefix, 20),
        suffix: trim(src.suffix, 30),
        description: trim(src.description, 160),
        color: color(src.color),
      };
    })
    .filter((s) => s.label || s.value);

  const point = (p: unknown): VizPoint | null => {
    if (!plainObj(p)) return null;
    return {
      label: trim(p.label, VIZ_LIMITS.maxLabel),
      value: num(p.value),
      note: trim(p.note, 160),
    };
  };

  const items: VizTimelineItem[] = (Array.isArray(raw.items) ? raw.items : [])
    .slice(0, VIZ_LIMITS.maxTimelineItems)
    .map((i) => {
      const src = plainObj(i) ? i : {};
      return {
        date: trim(src.date, 60),
        title: trim(src.title, VIZ_LIMITS.maxLabel),
        description: trim(src.description, VIZ_LIMITS.maxText),
      };
    })
    .filter((i) => i.date || i.title);

  const columns = (Array.isArray(raw.columns) ? raw.columns : [])
    .map((c) => trim(c, VIZ_LIMITS.maxLabel))
    .slice(0, VIZ_LIMITS.maxTableCols);
  const rows = (Array.isArray(raw.rows) ? raw.rows : [])
    .slice(0, VIZ_LIMITS.maxTableRows)
    .map((r) =>
      (Array.isArray(r) ? r : []).slice(0, VIZ_LIMITS.maxTableCols).map((c) => trim(c, VIZ_LIMITS.maxText)),
    );

  const sources: VizSource[] = (Array.isArray(raw.sources) ? raw.sources : [])
    .slice(0, VIZ_LIMITS.maxSources)
    .map((s) => {
      const src = plainObj(s) ? s : {};
      return { label: trim(src.label, VIZ_LIMITS.maxSourceLabel), url: url(src.url) };
    })
    .filter((s) => s.label);

  const decimalsRaw = num(raw.decimals);
  const height = num(raw.height);
  const maxValue = num(raw.maxValue);

  return {
    v: 1,
    type: raw.type,
    title: trim(raw.title, VIZ_LIMITS.maxTitle),
    subtitle: trim(raw.subtitle, VIZ_LIMITS.maxSubtitle),
    description: trim(raw.description, VIZ_LIMITS.maxDescription),
    labels,
    series,
    rowColors: (Array.isArray(raw.rowColors) ? raw.rowColors : [])
      .map(color)
      .slice(0, labels.length),
    stats,
    before: point(raw.before),
    after: point(raw.after),
    items,
    columns,
    rows,
    valuePrefix: trim(raw.valuePrefix, 10),
    valueSuffix: trim(raw.valueSuffix, 20),
    unit: trim(raw.unit, 30),
    numberFormat: raw.numberFormat === "compact" ? "compact" : "plain",
    decimals: decimalsRaw == null ? 0 : Math.min(Math.max(Math.round(decimalsRaw), 0), 4),
    showValues: raw.showValues === undefined ? true : bool(raw.showValues),
    showLegend: raw.showLegend === undefined ? true : bool(raw.showLegend),
    showGrid: raw.showGrid === undefined ? true : bool(raw.showGrid),
    height:
      height == null
        ? null
        : Math.min(Math.max(Math.round(height), VIZ_LIMITS.minHeight), VIZ_LIMITS.maxHeight),
    maxValue: maxValue != null && maxValue > 0 ? maxValue : null,
    axisLabelX: trim(raw.axisLabelX, 60),
    axisLabelY: trim(raw.axisLabelY, 60),
    sources,
    originalResearch: bool(raw.originalResearch),
    collectedAt: trim(raw.collectedAt, 40),
    footnote: trim(raw.footnote, VIZ_LIMITS.maxText),
    disclaimer: trim(raw.disclaimer, VIZ_LIMITS.maxText),
    figureStatus: FIGURE_STATUSES.includes(raw.figureStatus as FigureStatus)
      ? (raw.figureStatus as FigureStatus)
      : "confirmed",
  };
}

// ── Validation ──────────────────────────────────────────────────────────────
// Editorial-integrity rules applied when a config is saved (modal) and again
// server-side when a story is submitted/published. Returns readable errors;
// an empty list means the block may be stored.

export function validateVizConfig(config: VizConfig): string[] {
  const errors: string[] = [];
  const meta = VIZ_TYPE_META[config.type];

  if (!config.title.trim()) errors.push("Give the visualization a title.");

  const finite = (v: number | null) => v == null || Number.isFinite(v);
  if (meta.chart) {
    const series = config.series.filter((s) => s.values.some((v) => v != null));
    const rows = config.labels.filter((l, i) =>
      config.series.some((s) => s.values[i] != null) || l.trim(),
    );
    if (!config.labels.length || !rows.length || !series.length) {
      errors.push("Add at least one labelled data row.");
    }
    if (!meta.allowNegative) {
      for (const s of config.series) {
        if (s.values.some((v) => v != null && v < 0)) {
          errors.push(`${meta.label} can't show negative values — use a bar or line chart instead.`);
          break;
        }
      }
    }
    if ((config.type === "pie" || config.type === "donut")) {
      const total = config.series[0]?.values.reduce<number>((sum, v) => sum + (v ?? 0), 0) ?? 0;
      if (!(total > 0)) errors.push("Slices need a positive total to share out.");
      if (config.labels.filter((_, i) => (config.series[0]?.values[i] ?? 0) > 0).length < 2) {
        errors.push("A share-of-whole chart needs at least two slices with values.");
      }
    }
    if (config.type === "progress") {
      const max = config.maxValue ?? 100;
      for (const s of config.series) {
        if (s.values.some((v) => v != null && v > max)) {
          errors.push(`Progress values can't exceed the target (${formatVizValue(max, config)}).`);
          break;
        }
      }
      if (config.maxValue != null && config.maxValue <= 0) {
        errors.push("The progress target must be positive.");
      }
    }
  }
  if (config.type === "stats" && !config.stats.length) {
    errors.push("Add at least one statistic.");
  }
  if (config.type === "beforeAfter") {
    if (!config.before || !config.after) errors.push("Set both the before and after figures.");
    else {
      if (!config.before.label || !config.after.label) errors.push("Label both the before and after figures.");
      if (!finite(config.before.value) || !finite(config.after.value) || config.before.value == null || config.after.value == null) {
        errors.push("Before/after figures need numeric values.");
      }
    }
  }
  if (config.type === "timeline" && config.items.length < 2) {
    errors.push("A timeline needs at least two events.");
  }
  if (config.type === "table") {
    if (!config.columns.length) errors.push("Add at least one column.");
    if (!config.rows.length) errors.push("Add at least one row.");
  }
  if (meta.maxValue && config.maxValue != null && config.maxValue <= 0) {
    errors.push("The maximum scale value must be positive.");
  }
  // Attribution: a named source, or the explicit original-research flag.
  if (!config.originalResearch && !config.sources.some((s) => s.label.trim())) {
    errors.push("Name the data source, or mark it as original editorial research.");
  }
  for (const s of config.sources) {
    if (s.url && !isSafeUrl(s.url)) errors.push("Source links must start with http:// or https://.");
  }
  return errors;
}

// ── Value formatting ────────────────────────────────────────────────────────

export function formatVizValue(
  value: number | null,
  config: Pick<VizConfig, "decimals" | "numberFormat" | "valuePrefix" | "valueSuffix" | "unit">,
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const formatted = new Intl.NumberFormat("en-IN", {
    notation: config.numberFormat === "compact" ? "compact" : "standard",
    minimumFractionDigits: config.decimals,
    maximumFractionDigits: config.decimals,
  }).format(value);
  const unit = config.unit ? ` ${config.unit}` : "";
  return `${config.valuePrefix}${formatted}${config.valueSuffix}${unit}`;
}

// 1/2/5×10ⁿ tick steps, ~4-5 ticks — shared by the axis charts.
export function niceTicks(min: number, max: number, count = 4): number[] {
  const span = max - min;
  if (!(span > 0) || !Number.isFinite(span)) return [min];
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm >= 5 ? 10 : norm >= 2 ? 5 : norm >= 1 ? 2 : 1) * mag;
  const ticks: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) ticks.push(v);
  return ticks.length ? ticks : [min, max];
}

// First-series rows resolved with per-row colours — the shape every
// single-series renderer consumes.
export function vizRows(config: VizConfig): { label: string; value: number | null; color: string }[] {
  const series = config.series[0];
  const fallback = series?.color ?? null;
  return config.labels.map((label, i) => ({
    label,
    value: series?.values[i] ?? null,
    color: config.rowColors[i] ?? fallback ?? paletteColor(i),
  }));
}

// ── Encoding ────────────────────────────────────────────────────────────────
// Same UTF-8-safe base64 trick as lib/embed.ts — quotes and angle brackets in
// the config can't corrupt the stored story HTML.

export function encodeVizConfig(config: VizConfig): string {
  const bytes = new TextEncoder().encode(JSON.stringify(config));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function decodeVizConfig(encoded: string): VizConfig | null {
  try {
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return sanitizeVizConfig(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return null;
  }
}

// ── HTML block helpers ──────────────────────────────────────────────────────
// The story body stores each visualization as a top-level
// <figure data-dataviz data-viz-config="…"> block; these helpers find and
// refresh it without a DOM so they work in server code.

export const isDatavizBlock = (html: string) => /\bdata-dataviz\b/.test(html);

const CONFIG_ATTR = /\bdata-viz-config\s*=\s*(["'])([\s\S]*?)\1/;
const FIGURE_TAG = /<figure\b[^>]*\bdata-dataviz\b[^>]*>/i;

// Decoded + sanitized config from a stored block — null for malformed or
// legacy blocks (callers fall back to rendering the block's stored fallback).
export function extractVizConfig(html: string): VizConfig | null {
  if (!isDatavizBlock(html)) return null;
  const match = html.match(CONFIG_ATTR);
  if (!match) return null;
  return decodeVizConfig(match[2]);
}

// Returns the figcaption fallback text used inside the stored block — kept
// short and plain so search/audio/exports get something readable.
export function vizFallbackText(config: VizConfig): string {
  const kind = VIZ_TYPE_META[config.type].label;
  const source = config.sources[0]?.label || (config.originalResearch ? "Original editorial research" : "");
  return `Chart: ${config.title || "Untitled"} (${kind})${source ? ` — Source: ${source}` : ""}`;
}

// Re-validates every visualization block in a story body and rewrites each
// config into canonical form. Structural failures are reported as errors so
// a corrupted block can't silently reach publication.
export function rewriteDatavizBlocks(blocks: string[]): { blocks: string[] } | { error: string } {
  const out: string[] = [];
  for (const block of blocks) {
    if (!isDatavizBlock(block)) {
      out.push(block);
      continue;
    }
    const tag = block.match(FIGURE_TAG);
    if (!tag) {
      return { error: "A data visualization block is malformed — remove it and insert a fresh one." };
    }
    const config = extractVizConfig(block);
    if (!config) {
      return { error: "A data visualization couldn't be read — remove it and insert a fresh one." };
    }
    const problems = validateVizConfig(config);
    if (problems.length) {
      return {
        error: `Data visualization “${config.title || "Untitled"}”: ${problems[0]}`,
      };
    }
    const encoded = encodeVizConfig(config);
    if (encoded.length > VIZ_LIMITS.maxEncodedConfig) {
      return { error: `Data visualization “${config.title || "Untitled"}” holds too much data — trim rows or notes.` };
    }
    let html = block;
    if (CONFIG_ATTR.test(html)) {
      html = html.replace(CONFIG_ATTR, `data-viz-config="${encoded}"`);
    } else {
      html = html.replace(FIGURE_TAG, (open) => `${open.slice(0, -1)} data-viz-config="${encoded}">`);
    }
    out.push(html);
  }
  return { blocks: out };
}

// ── CSV import ──────────────────────────────────────────────────────────────
// Accepts "label,value" per line, or "label,series1,series2,…" with an
// optional header row when the value columns are non-numeric. Commas,
// semicolons and tabs are all treated as delimiters; quoted cells supported.

function splitCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === delimiter) {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += ch;
    }
  }
  cells.push(cell.trim());
  return cells;
}

const numericCell = (cell: string) => {
  const cleaned = cell.replace(/[₹$,%\s]/g, "").replace(/,/g, "");
  return cleaned !== "" && Number.isFinite(Number(cleaned)) ? Number(cleaned) : null;
};

export function parseVizCsv(
  text: string,
): { labels: string[]; series: { name: string; values: (number | null)[] }[] } | { error: string } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
  if (!lines.length) return { error: "Paste at least one line of label,value." };
  if (lines.length > VIZ_LIMITS.maxLabels + 1) {
    return { error: `At most ${VIZ_LIMITS.maxLabels} data rows can be imported.` };
  }

  const delimiter = lines[0].includes("\t") ? "\t" : lines[0].includes(";") ? ";" : ",";
  let cells = lines.map((l) => splitCsvLine(l, delimiter));
  if (cells.some((c) => c.length < 2)) {
    return { error: "Each line needs a label and at least one value." };
  }

  // Header detection: a first row is a header when its value cells aren't all
  // numeric, or when they're all calendar years ("Region,2020,2024" — the
  // common newsroom CSV shape).
  const first = cells[0];
  const values = first.slice(1).map(numericCell);
  const headerIsNames =
    values.some((c) => c == null) ||
    (numericCell(first[0]) == null &&
      values.length >= 2 &&
      values.every((c) => c != null && Number.isInteger(c) && c >= 1900 && c <= 2100));
  let names: string[] = [];
  if (headerIsNames) {
    names = first.slice(1).map((c) => c.slice(0, VIZ_LIMITS.maxSeriesName));
    cells = cells.slice(1);
  }
  const width = Math.max(...cells.map((c) => c.length)) - 1;
  if (width < 1) return { error: "Each line needs a label and at least one value." };
  if (width > VIZ_LIMITS.maxSeries) {
    return { error: `At most ${VIZ_LIMITS.maxSeries} value columns are supported.` };
  }

  const labels: string[] = [];
  const series = Array.from({ length: width }, (_, i) => ({
    name: names[i] ?? "",
    values: [] as (number | null)[],
  }));
  for (const row of cells) {
    const label = row[0].slice(0, VIZ_LIMITS.maxLabel);
    if (!label) continue;
    labels.push(label);
    for (let i = 0; i < width; i += 1) {
      series[i].values.push(numericCell(row[i + 1] ?? ""));
    }
  }
  if (!labels.length) return { error: "No labelled data rows found." };
  return { labels, series };
}
