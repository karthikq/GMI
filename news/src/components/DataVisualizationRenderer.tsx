import {
  FIGURE_STATUS_LABELS,
  formatVizValue,
  niceTicks,
  paletteColor,
  VIZ_TYPE_META,
  vizRows,
  type VizConfig,
} from "@/lib/dataviz";

// Shared renderer for editorial data visualizations. Pure React — no hooks,
// no browser APIs — so the same component renders inside the TipTap editor,
// the preview modal, the review queue and the server-rendered public page.
// Charts are hand-rolled SVG/CSS (matching MarketChart/QuoteChart) so stored
// stories need no client-side chart library or hydration.

const W = 720;
const up = (v: number) => v >= 0;

type Cfg = VizConfig;
const val = (v: number | null, c: Cfg) => formatVizValue(v, c);

/* ── Categorical (SVG) charts ────────────────────────────────────────────────
   Shared scale helpers for bar/line/area charts. */

function axisTicks(config: Cfg, values: number[]) {
  const hasNeg = values.some((v) => v < 0);
  const lo = hasNeg ? Math.min(0, ...values) : 0;
  let hi = Math.max(0, ...values);
  if (config.maxValue != null) hi = Math.max(hi, config.maxValue);
  if (lo === hi) hi = lo + 1;
  return { lo, hi, ticks: niceTicks(lo, hi) };
}

function ChartFrame({
  config,
  height,
  children,
  leftPad = 56,
}: {
  config: Cfg;
  height: number;
  children: (ctx: { top: number; bottom: number; left: number; right: number }) => React.ReactNode;
  leftPad?: number;
}) {
  const pad = {
    top: 14,
    right: 10,
    bottom: 30 + (config.axisLabelX ? 16 : 0),
    left: leftPad,
  };
  return (
    <svg
      className="dataviz-svg"
      viewBox={`0 0 ${W} ${height}`}
      role="img"
      aria-label={config.title || "Chart"}
    >
      {children({ top: pad.top, bottom: height - pad.bottom, left: pad.left, right: W - pad.right })}
    </svg>
  );
}

function AxisLines({
  ctx,
  ticks,
  domain,
  config,
}: {
  ctx: { top: number; bottom: number; left: number; right: number };
  ticks: number[];
  domain: { lo: number; hi: number };
  config: Cfg;
}) {
  const y = (v: number) =>
    ctx.bottom - ((v - domain.lo) / (domain.hi - domain.lo)) * (ctx.bottom - ctx.top);
  return (
    <>
      {ticks.map((t, i) => (
        <g key={i}>
          {config.showGrid && (
            <line className="dataviz-grid" x1={ctx.left} x2={ctx.right} y1={y(t)} y2={y(t)} />
          )}
          <text className="dataviz-axis" x={ctx.left - 8} y={y(t)} dy="0.32em" textAnchor="end">
            {val(t, { ...config, valuePrefix: "", valueSuffix: "", unit: "" })}
          </text>
        </g>
      ))}
      {/* Zero baseline — charts never float off a made-up floor. */}
      <line className="dataviz-zero" x1={ctx.left} x2={ctx.right} y1={y(Math.max(domain.lo, 0))} y2={y(Math.max(domain.lo, 0))} />
      {config.axisLabelY && (
        <text className="dataviz-axis dataviz-axis-cap" x={ctx.left} y={ctx.top - 6}>
          {config.axisLabelY}
        </text>
      )}
      {config.axisLabelX && (
        <text className="dataviz-axis dataviz-axis-cap" x={(ctx.left + ctx.right) / 2} y={ctx.bottom + 38} textAnchor="middle">
          {config.axisLabelX}
        </text>
      )}
    </>
  );
}

const xLabels = (labels: string[], ctx: { left: number; right: number; bottom: number }) => {
  const n = labels.length;
  if (!n) return null;
  const maxShown = 10;
  const step = Math.max(1, Math.ceil(n / maxShown));
  return labels.map((label, i) =>
    i % step === 0 || i === n - 1 ? (
      <text
        key={i}
        className="dataviz-axis"
        x={ctx.left + ((i + 0.5) / n) * (ctx.right - ctx.left)}
        y={ctx.bottom + 16}
        textAnchor="middle"
      >
        {label.length > 14 ? `${label.slice(0, 13)}…` : label}
      </text>
    ) : null,
  );
};

function VerticalBars({ config }: { config: Cfg }) {
  const h = config.height ?? 300;
  const series = config.series.filter((s) => s.values.some((v) => v != null));
  const n = config.labels.length;
  if (!n || !series.length) return <EmptyViz config={config} />;
  const all = series.flatMap((s) => s.values).filter((v): v is number => v != null);
  const { lo, hi, ticks } = axisTicks(config, all);

  return (
    <ChartFrame config={config} height={h}>
      {(ctx) => {
        const innerW = ctx.right - ctx.left;
        const y = (v: number) => ctx.bottom - ((v - lo) / (hi - lo)) * (ctx.bottom - ctx.top);
        const zero = y(Math.max(lo, 0));
        const groupW = innerW / n;
        const barW = Math.min(38, (groupW * 0.72) / series.length);
        return (
          <>
            <AxisLines ctx={ctx} ticks={ticks} domain={{ lo, hi }} config={config} />
            {config.labels.map((label, i) => (
              <g key={i}>
                {series.map((s, si) => {
                  const v = s.values[i];
                  if (v == null) return null;
                  const x =
                    ctx.left + i * groupW + groupW / 2 - (barW * series.length) / 2 + si * barW;
                  const yv = y(v);
                  return (
                    <g key={si}>
                      <rect
                        className="dataviz-bar"
                        x={x}
                        y={up(v) ? yv : zero}
                        width={barW - 2}
                        height={Math.max(1, Math.abs(yv - zero))}
                        fill={s.color ?? paletteColor(si)}
                        rx={1}
                      >
                        <title>{`${label}: ${s.name ? `${s.name} ` : ""}${val(v, config)}`}</title>
                      </rect>
                      {config.showValues && (
                        <text
                          className="dataviz-bar-label"
                          x={x + barW / 2 - 1}
                          y={up(v) ? yv - 4 : yv + 10}
                          textAnchor="middle"
                        >
                          {val(v, config)}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            ))}
            {xLabels(config.labels, ctx)}
          </>
        );
      }}
    </ChartFrame>
  );
}

function HorizontalBars({ config }: { config: Cfg }) {
  const rows = config.labels
    .map((label, i) => ({ label, i }))
    .filter(({ i, label }) => label || config.series.some((s) => s.values[i] != null));
  const series = config.series.filter((s) => s.values.some((v) => v != null));
  if (!rows.length || !series.length) return <EmptyViz config={config} />;
  const all = series.flatMap((s) => s.values).filter((v): v is number => v != null);
  const { lo, hi, ticks } = axisTicks(config, all);
  const rowH = series.length * 22 + 14;
  const h = Math.max(config.height ?? 0, rows.length * rowH + 66) || rows.length * rowH + 66;
  const labelW = 150;
  const bottomPad = 34 + (config.axisLabelX ? 16 : 0);
  const topPad = 20;

  const ctx = { top: topPad, bottom: h - bottomPad, left: labelW + 64, right: W - 16 };
  const x = (v: number) => ctx.left + ((v - lo) / (hi - lo)) * (ctx.right - ctx.left);
  const zero = x(Math.max(lo, 0));

  return (
    <svg className="dataviz-svg" viewBox={`0 0 ${W} ${h}`} role="img" aria-label={config.title || "Chart"}>
      {ticks.map((t, i) => (
        <g key={i}>
          {config.showGrid && (
            <line className="dataviz-grid" x1={x(t)} x2={x(t)} y1={ctx.top} y2={ctx.bottom} />
          )}
          <text className="dataviz-axis" x={x(t)} y={ctx.bottom + 16} textAnchor="middle">
            {val(t, { ...config, valuePrefix: "", valueSuffix: "", unit: "" })}
          </text>
        </g>
      ))}
      <line className="dataviz-zero" x1={zero} x2={zero} y1={ctx.top - 6} y2={ctx.bottom} />
      {rows.map(({ label, i }, ri) => {
        const y0 = ctx.top + ri * rowH;
        return (
          <g key={i}>
            <text className="dataviz-axis dataviz-row-label" x={labelW + 56} y={y0 + rowH / 2 - 4} textAnchor="end">
              {label.length > 24 ? `${label.slice(0, 23)}…` : label}
            </text>
            {series.map((s, si) => {
              const v = s.values[i];
              if (v == null) return null;
              const barH = 16;
              const y = y0 + 4 + si * (barH + 5);
              const xv = x(v);
              return (
                <g key={si}>
                  <rect
                    className="dataviz-bar"
                    x={Math.min(zero, xv)}
                    y={y}
                    width={Math.max(1, Math.abs(xv - zero))}
                    height={barH}
                    fill={s.color ?? paletteColor(si)}
                    rx={1}
                  >
                    <title>{`${label}: ${s.name ? `${s.name} ` : ""}${val(v, config)}`}</title>
                  </rect>
                  {config.showValues && (
                    <text
                      className="dataviz-bar-label"
                      x={up(v) ? xv + 6 : xv - 6}
                      y={y + barH / 2}
                      dy="0.34em"
                      textAnchor={up(v) ? "start" : "end"}
                    >
                      {val(v, config)}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        );
      })}
      {config.axisLabelX && (
        <text className="dataviz-axis dataviz-axis-cap" x={(ctx.left + ctx.right) / 2} y={h - 4} textAnchor="middle">
          {config.axisLabelX}
        </text>
      )}
    </svg>
  );
}

function LineArea({ config, filled }: { config: Cfg; filled: boolean }) {
  const h = config.height ?? 300;
  const series = config.series.filter((s) => s.values.some((v) => v != null));
  const n = config.labels.length;
  if (n < 2 || !series.length) return <EmptyViz config={config} />;
  const all = series.flatMap((s) => s.values).filter((v): v is number => v != null);
  const { lo, hi, ticks } = axisTicks(config, all);

  return (
    <ChartFrame config={config} height={h}>
      {(ctx) => {
        const innerW = ctx.right - ctx.left;
        const y = (v: number) => ctx.bottom - ((v - lo) / (hi - lo)) * (ctx.bottom - ctx.top);
        const x = (i: number) => ctx.left + (i / Math.max(1, n - 1)) * innerW;
        const zero = y(Math.max(lo, 0));
        return (
          <>
            <AxisLines ctx={ctx} ticks={ticks} domain={{ lo, hi }} config={config} />
            {series.map((s, si) => {
              // Split into runs at null gaps so missing data shows as a break.
              const runs: { start: number; points: { i: number; v: number }[] }[] = [];
              s.values.slice(0, n).forEach((v, i) => {
                if (v == null) return;
                const last = runs[runs.length - 1];
                if (last && last.start + last.points.length === i) last.points.push({ i, v });
                else runs.push({ start: i, points: [{ i, v }] });
              });
              const c = s.color ?? paletteColor(si);
              return (
                <g key={si}>
                  {runs.map((run, ri) => {
                    if (!run.points.length) return null;
                    const line = run.points
                      .map((p, pi) => `${pi ? "L" : "M"}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`)
                      .join(" ");
                    const areaPath = `${line} L${x(run.points.at(-1)!.i).toFixed(1)},${zero} L${x(run.start).toFixed(1)},${zero} Z`;
                    return (
                      <g key={ri}>
                        {filled && <path d={areaPath} fill={c} fillOpacity={0.12} />}
                        <path d={line} fill="none" stroke={c} strokeWidth={2.2} strokeLinejoin="round" />
                      </g>
                    );
                  })}
                  {s.values.slice(0, n).map((v, i) =>
                    v == null ? null : (
                      <circle key={i} cx={x(i)} cy={y(v)} r={3.2} fill={c}>
                        <title>{`${config.labels[i]}: ${s.name ? `${s.name} ` : ""}${val(v, config)}`}</title>
                      </circle>
                    ),
                  )}
                </g>
              );
            })}
            {xLabels(config.labels, ctx)}
          </>
        );
      }}
    </ChartFrame>
  );
}

/* ── Pie / donut ───────────────────────────────────────────────────────────── */

function PieSlices({ config, donut }: { config: Cfg; donut: boolean }) {
  const rows = vizRows(config).filter((r) => (r.value ?? 0) > 0);
  const total = rows.reduce((s, r) => s + (r.value ?? 0), 0);
  if (rows.length < 2 || !(total > 0)) return <EmptyViz config={config} />;

  const size = config.height ?? 280;
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 12;
  const inner = donut ? r * 0.56 : 0;
  // Cumulative start angles, built immutably.
  const spans = rows.reduce<{ row: (typeof rows)[number]; from: number; to: number }[]>(
    (acc, row) => {
      const from = acc.length ? acc[acc.length - 1].to : -Math.PI / 2;
      return [...acc, { row, from, to: from + ((row.value ?? 0) / total) * Math.PI * 2 }];
    },
    [],
  );

  const arc = (from: number, to: number, ro: number, ri: number) => {
    const p = (a: number, rad: number) => `${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`;
    const large = to - from > Math.PI ? 1 : 0;
    if (ri <= 0) {
      return `M${cx},${cy} L${p(from, ro)} A${ro},${ro} 0 ${large} 1 ${p(to, ro)} Z`;
    }
    return `M${p(from, ro)} A${ro},${ro} 0 ${large} 1 ${p(to, ro)} L${p(to, ri)} A${ri},${ri} 0 ${large} 0 ${p(from, ri)} Z`;
  };

  return (
    <div className="dataviz-pie-wrap">
      <svg className="dataviz-pie" viewBox={`0 0 ${size} ${size}`} style={{ maxWidth: size }} role="img" aria-label={config.title || "Share chart"}>
        {spans.map(({ row, from, to }) => {
          // A full circle can't be one arc — nudge it a hair short.
          const d = arc(from, to - from >= Math.PI * 2 - 1e-4 ? from + Math.PI * 2 - 1e-4 : to, r, inner);
          return (
            <path key={row.label} d={d} fill={row.color} className="dataviz-slice">
              <title>{`${row.label}: ${val(row.value, config)} (${(((row.value ?? 0) / total) * 100).toFixed(1)}%)`}</title>
            </path>
          );
        })}
        {donut && (
          <>
            <text className="dataviz-donut-total" x={cx} y={cy - 4} textAnchor="middle">
              {val(total, config)}
            </text>
            <text className="dataviz-axis dataviz-donut-cap" x={cx} y={cy + 16} textAnchor="middle">
              Total
            </text>
          </>
        )}
      </svg>
    </div>
  );
}

/* ── HTML-native visualizations ────────────────────────────────────────────── */

function ComparisonBars({ config }: { config: Cfg }) {
  const rows = vizRows(config).filter((r) => r.label || r.value != null);
  if (!rows.length) return <EmptyViz config={config} />;
  const values = rows.map((r) => r.value ?? 0);
  // Zero baseline: bar widths are proportional to value ÷ common max — a
  // fixed maxValue keeps cross-chart comparisons honest.
  const max = config.maxValue ?? Math.max(...values, 0);
  return (
    <div className="dataviz-rows">
      {rows.map((row, i) => {
        const pct = max > 0 ? Math.max(0, Math.min(100, ((row.value ?? 0) / max) * 100)) : 0;
        return (
          <div className="dataviz-row" key={i}>
            <div className="dataviz-row-head">
              <span className="dataviz-row-name">{row.label}</span>
              {config.showValues && <span className="dataviz-row-value">{val(row.value, config)}</span>}
            </div>
            <div
              className="dataviz-track"
              role="img"
              aria-label={`${row.label}: ${val(row.value, config)}`}
            >
              <div className="dataviz-fill" style={{ width: `${pct}%`, background: row.color }} />
            </div>
          </div>
        );
      })}
      {config.stats.length > 0 && <StatsGrid stats={config.stats} />}
    </div>
  );
}

function ProgressBars({ config }: { config: Cfg }) {
  const rows = vizRows(config).filter((r) => r.label || r.value != null);
  if (!rows.length) return <EmptyViz config={config} />;
  const max = config.maxValue ?? 100;
  return (
    <div className="dataviz-rows">
      {rows.map((row, i) => {
        const v = Math.max(0, row.value ?? 0);
        const pct = max > 0 ? Math.min(100, (v / max) * 100) : 0;
        return (
          <div className="dataviz-row" key={i}>
            <div className="dataviz-row-head">
              <span className="dataviz-row-name">{row.label}</span>
              <span className="dataviz-row-value">
                {val(row.value, config)}
                <em className="dataviz-row-pct"> · {pct.toFixed(pct === Math.round(pct) ? 0 : 1)}%</em>
              </span>
            </div>
            <div
              className="dataviz-track"
              role="img"
              aria-label={`${row.label}: ${val(row.value, config)} of ${val(max, config)}`}
            >
              <div className="dataviz-fill" style={{ width: `${pct}%`, background: row.color }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function StatsGrid({ stats }: { stats: Cfg["stats"] }) {
  return (
    <dl className="dataviz-stats">
      {stats.map((s, i) => (
        <div
          className="dataviz-stat"
          key={i}
          style={s.color ? { borderTopColor: s.color } : undefined}
        >
          <dt>{s.label}</dt>
          <dd className="dataviz-stat-value">
            {s.prefix}
            {s.value}
            {s.suffix}
          </dd>
          {s.description && <dd className="dataviz-stat-desc">{s.description}</dd>}
        </div>
      ))}
    </dl>
  );
}

function BeforeAfter({ config }: { config: Cfg }) {
  const { before, after } = config;
  if (!before?.value && !after?.value) return <EmptyViz config={config} />;
  const b = before?.value ?? 0;
  const a = after?.value ?? 0;
  const delta = a - b;
  const pct = b !== 0 ? (delta / Math.abs(b)) * 100 : null;
  return (
    <div className="dataviz-ba">
      <div className="dataviz-ba-cell">
        <span className="dataviz-ba-kicker">{before?.label || "Before"}</span>
        <strong className="dataviz-ba-value">{val(before?.value ?? null, config)}</strong>
        {before?.note && <span className="dataviz-ba-note">{before.note}</span>}
      </div>
      <div className={`dataviz-ba-delta ${delta >= 0 ? "is-up" : "is-down"}`}>
        <span className="dataviz-ba-arrow" aria-hidden="true">
          {delta >= 0 ? "▲" : "▼"}
        </span>
        <strong>
          {delta >= 0 ? "+" : "−"}
          {val(Math.abs(delta), config).replace(/^-/, "")}
        </strong>
        {pct != null && (
          <span>
            ({delta >= 0 ? "+" : ""}
            {pct.toFixed(Math.abs(pct) < 10 ? 1 : 0)}%)
          </span>
        )}
        <span className="sr-only">
          {delta >= 0 ? "increase" : "decrease"}
        </span>
      </div>
      <div className="dataviz-ba-cell">
        <span className="dataviz-ba-kicker">{after?.label || "After"}</span>
        <strong className="dataviz-ba-value">{val(after?.value ?? null, config)}</strong>
        {after?.note && <span className="dataviz-ba-note">{after.note}</span>}
      </div>
    </div>
  );
}

function Timeline({ config }: { config: Cfg }) {
  if (config.items.length < 1) return <EmptyViz config={config} />;
  return (
    <ol className="dataviz-timeline">
      {config.items.map((item, i) => (
        <li key={i}>
          <span className="dataviz-tl-dot" aria-hidden="true" />
          <div className="dataviz-tl-body">
            {item.date && <span className="dataviz-tl-date">{item.date}</span>}
            <strong className="dataviz-tl-title">{item.title}</strong>
            {item.description && <p className="dataviz-tl-desc">{item.description}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

const numericish = (cell: string) =>
  cell.trim() !== "" && Number.isFinite(Number(cell.replace(/[₹$,%\s]/g, "").replace(/,/g, "")));

function DataTable({ config }: { config: Cfg }) {
  if (!config.columns.length && !config.rows.length) return <EmptyViz config={config} />;
  return (
    <div className="dataviz-table-wrap">
      <table className="dataviz-table">
        <caption className="sr-only">{config.title || "Data table"}</caption>
        {config.columns.length > 0 && (
          <thead>
            <tr>
              {config.columns.map((c, i) => (
                <th key={i} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {config.rows.map((row, ri) => (
            <tr key={ri}>
              {row.map((cell, ci) =>
                numericish(cell) ? (
                  <td key={ci} className="dataviz-num">
                    {cell}
                  </td>
                ) : (
                  <td key={ci}>{cell}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EmptyViz({ config }: { config: Cfg }) {
  return (
    <p className="dataviz-empty">
      No data yet for “{config.title || VIZ_TYPE_META[config.type].label}”.
    </p>
  );
}

/* ── Accessible data table (every data-carrying type) ──────────────────────── */

function DataDetails({ config }: { config: Cfg }) {
  const meta = VIZ_TYPE_META[config.type];
  if (config.type === "table") return null;
  let head: string[] = [];
  let body: string[][] = [];
  if (meta.chart && config.labels.length) {
    const series = config.series;
    head = ["", ...series.map((s, i) => s.name || `Series ${i + 1}`)];
    body = config.labels.map((label, i) => [
      label,
      ...series.map((s) => val(s.values[i] ?? null, config)),
    ]);
  } else if (config.type === "stats" || config.stats.length) {
    head = ["Measure", "Value"];
    body = config.stats.map((s) => [s.label, `${s.prefix}${s.value}${s.suffix}`]);
  } else if (config.type === "beforeAfter") {
    head = ["", "Value"];
    body = [
      [config.before?.label || "Before", val(config.before?.value ?? null, config)],
      [config.after?.label || "After", val(config.after?.value ?? null, config)],
    ];
  } else if (config.type === "timeline") {
    head = ["When", "Event", "Details"];
    body = config.items.map((i) => [i.date, i.title, i.description]);
  }
  if (!body.length) return null;
  return (
    <details className="dataviz-data">
      <summary>View the data as a table</summary>
      <div className="dataviz-table-wrap">
        <table className="dataviz-table">
          <thead>
            <tr>
              {head.map((h, i) => (
                <th key={i} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {body.map((row, ri) => (
              <tr key={ri}>
                {row.map((cell, ci) => (
                  <td key={ci} className={ci > 0 && numericish(cell) ? "dataviz-num" : undefined}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function SeriesLegend({ config }: { config: Cfg }) {
  const meta = VIZ_TYPE_META[config.type];
  if (!config.showLegend || !meta.chart) return null;
  const multi = meta.multiSeries && config.series.filter((s) => s.values.some((v) => v != null)).length > 1;
  if (multi) {
    return (
      <ul className="dataviz-legend">
        {config.series.map((s, i) =>
          s.values.some((v) => v != null) ? (
            <li key={i}>
              <i className="dataviz-swatch" style={{ background: s.color ?? paletteColor(i) }} />
              {s.name || `Series ${i + 1}`}
            </li>
          ) : null,
        )}
      </ul>
    );
  }
  // Single-series share charts label each slice; other charts don't need a legend.
  if (config.type === "pie" || config.type === "donut") {
    const rows = vizRows(config).filter((r) => (r.value ?? 0) > 0);
    const total = rows.reduce((s, r) => s + (r.value ?? 0), 0);
    return (
      <ul className="dataviz-legend dataviz-legend-cols">
        {rows.map((r) => (
          <li key={r.label}>
            <i className="dataviz-swatch" style={{ background: r.color }} />
            <span className="dataviz-legend-label">{r.label}</span>
            <span className="dataviz-legend-value">
              {val(r.value, config)}
              {total > 0 && <em> · {(((r.value ?? 0) / total) * 100).toFixed(1)}%</em>}
            </span>
          </li>
        ))}
      </ul>
    );
  }
  return null;
}

/* ── Figure ─────────────────────────────────────────────────────────────────── */

export default function DataVisualizationRenderer({ config }: { config: VizConfig }) {
  const meta = VIZ_TYPE_META[config.type];
  const status = config.figureStatus !== "confirmed" ? config.figureStatus : null;
  const attribution: React.ReactNode[] = [];
  if (config.originalResearch) {
    attribution.push(<span key="r">Original editorial research</span>);
  }
  config.sources.forEach((s, i) => {
    attribution.push(
      s.url ? (
        <a key={i} href={s.url} target="_blank" rel="noopener noreferrer">
          {s.label}
        </a>
      ) : (
        <span key={i}>{s.label}</span>
      ),
    );
  });

  let body: React.ReactNode;
  switch (config.type) {
    case "comparison": body = <ComparisonBars config={config} />; break;
    case "bar": body = <VerticalBars config={config} />; break;
    case "barh": body = <HorizontalBars config={config} />; break;
    case "line": body = <LineArea config={config} filled={false} />; break;
    case "area": body = <LineArea config={config} filled />; break;
    case "pie": body = <PieSlices config={config} donut={false} />; break;
    case "donut": body = <PieSlices config={config} donut />; break;
    case "stats": body = config.stats.length ? <StatsGrid stats={config.stats} /> : <EmptyViz config={config} />; break;
    case "beforeAfter": body = <BeforeAfter config={config} />; break;
    case "progress": body = <ProgressBars config={config} />; break;
    case "timeline": body = <Timeline config={config} />; break;
    case "table": body = <DataTable config={config} />; break;
    default: body = <EmptyViz config={config} />;
  }

  return (
    <figure className="dataviz" data-viz-type={config.type}>
      <figcaption className="dataviz-head">
        <p className="dataviz-kicker">
          {meta.label}
          {status && <span className="dataviz-status">{FIGURE_STATUS_LABELS[status]}</span>}
        </p>
        <h3 className="dataviz-title">{config.title || "Untitled visualization"}</h3>
        {config.subtitle && <p className="dataviz-subtitle">{config.subtitle}</p>}
        {config.description && <p className="dataviz-desc">{config.description}</p>}
      </figcaption>

      <div className="dataviz-body">{body}</div>

      <SeriesLegend config={config} />

      <footer className="dataviz-foot">
        {attribution.length > 0 && (
          <p className="dataviz-source">
            {attribution.length > 1 ? "Sources: " : "Source: "}
            {attribution.map((node, i) => (
              <span key={i}>{i > 0 && " · "}{node}</span>
            ))}
          </p>
        )}
        {config.collectedAt && <p className="dataviz-collected">Data as of {config.collectedAt}</p>}
        {config.footnote && <p className="dataviz-note">{config.footnote}</p>}
        {config.disclaimer && <p className="dataviz-disclaimer">{config.disclaimer}</p>}
      </footer>

      <DataDetails config={config} />
    </figure>
  );
}
