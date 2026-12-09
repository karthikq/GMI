"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Modal from "@/components/Modal";
import DataVisualizationRenderer from "@/components/DataVisualizationRenderer";
import {
  defaultVizConfig,
  isSafeColor,
  isVizType,
  parseVizCsv,
  validateVizConfig,
  VIZ_LIMITS,
  VIZ_PALETTE,
  VIZ_TYPES,
  VIZ_TYPE_META,
  type VizConfig,
  type VizSeries,
} from "@/lib/dataviz";

/* Configuration modal for a DataVisualization node. Left column: the form,
   right: a live preview rendered by the exact component readers see. The
   draft is a plain VizConfig object — every edit re-renders the preview. */

const swap = <T,>(list: T[], i: number, j: number) => {
  const next = [...list];
  const t = next[i];
  next[i] = next[j];
  next[j] = t;
  return next;
};

const parseNum = (text: string): { value: number | null; valid: boolean } => {
  const t = text.trim().replace(/,/g, "");
  if (!t) return { value: null, valid: true };
  const n = Number(t);
  return Number.isFinite(n) ? { value: n, valid: true } : { value: null, valid: false };
};

// Numeric cell with its own text state — typing "-1." never gets reformatted
// mid-edit; invalid text flags the field instead of being silently dropped.
function NumField({
  value,
  onCommit,
  placeholder,
  ariaLabel,
}: {
  value: number | null;
  onCommit: (value: number | null, valid: boolean) => void;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const [text, setText] = useState(value == null ? "" : String(value));
  const [bad, setBad] = useState(false);
  // Values the field itself emitted never resync — external changes (row
  // reorder, CSV import) do, because they differ from the last commit.
  const emitted = useRef(value);
  useEffect(() => {
    if (value !== emitted.current) {
      emitted.current = value;
      setText(value == null ? "" : String(value));
    }
  }, [value]);
  return (
    <input
      type="text"
      inputMode="decimal"
      className={bad ? "is-invalid" : undefined}
      value={text}
      placeholder={placeholder ?? "0"}
      aria-label={ariaLabel}
      onChange={(event) => {
        const next = event.target.value;
        setText(next);
        const parsed = parseNum(next);
        setBad(!parsed.valid);
        emitted.current = parsed.value;
        onCommit(parsed.value, parsed.valid);
      }}
    />
  );
}

function RowTools({
  onMove,
  onRemove,
  upDisabled,
  downDisabled,
}: {
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
  upDisabled: boolean;
  downDisabled: boolean;
}) {
  return (
    <span className="vizm-rowtools">
      <button type="button" title="Move up" aria-label="Move up" disabled={upDisabled} onClick={() => onMove(-1)}>
        ↑
      </button>
      <button type="button" title="Move down" aria-label="Move down" disabled={downDisabled} onClick={() => onMove(1)}>
        ↓
      </button>
      <button type="button" title="Remove" aria-label="Remove" className="is-danger" onClick={onRemove}>
        ×
      </button>
    </span>
  );
}

// Colour picker + clear button + palette shortcuts. Only hex colours reach
// the config, so stored markup can never carry an injected style value.
function ColorField({
  value,
  onChange,
  ariaLabel,
}: {
  value: string | null;
  onChange: (color: string | null) => void;
  ariaLabel: string;
}) {
  return (
    <span className="vizm-color">
      <input
        type="color"
        value={isSafeColor(value) ? value : "#c8102e"}
        aria-label={ariaLabel}
        title={value ?? "Choose a colour"}
        onChange={(event) => onChange(event.target.value)}
      />
      {value ? (
        <button type="button" title="Use the default colour" onClick={() => onChange(null)}>
          auto
        </button>
      ) : null}
    </span>
  );
}

export default function VizConfigModal({
  initial,
  heading = "Insert data visualization",
  onClose,
  onSave,
}: {
  initial: VizConfig;
  heading?: string;
  onClose: () => void;
  onSave: (config: VizConfig) => void;
}) {
  const [cfg, setCfg] = useState<VizConfig>(() => initial);
  const [badFields, setBadFields] = useState<Record<string, boolean>>({});
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [csvNote, setCsvNote] = useState<string | null>(null);

  const meta = VIZ_TYPE_META[cfg.type];
  const set = (patch: Partial<VizConfig>) => setCfg((c) => ({ ...c, ...patch }));

  const errors = useMemo(() => validateVizConfig(cfg), [cfg]);
  const badCount = Object.values(badFields).filter(Boolean).length;

  const flagField = (key: string, valid: boolean) =>
    setBadFields((m) => ({ ...m, [key]: !valid }));

  /* ── Categorical data editing ─────────────────────────────────────────── */

  const rows = cfg.labels.length;
  const seriesLimit = meta.multiSeries ? VIZ_LIMITS.maxSeries : 1;
  const visibleSeries = cfg.series.slice(0, seriesLimit);

  const padValues = (values: (number | null)[], n: number) => {
    const next = values.slice(0, n);
    while (next.length < n) next.push(null);
    return next;
  };

  const setLabel = (i: number, label: string) =>
    set({ labels: cfg.labels.map((l, j) => (j === i ? label : l)) });

  const setCell = (si: number, i: number, value: number | null) =>
    set({
      series: cfg.series.map((s, j) =>
        j === si ? { ...s, values: s.values.map((v, k) => (k === i ? value : v)) } : s,
      ),
    });

  const addRow = () => {
    if (rows >= VIZ_LIMITS.maxLabels) return;
    set({
      labels: [...cfg.labels, ""],
      series: cfg.series.map((s) => ({ ...s, values: [...padValues(s.values, rows), null] })),
      rowColors: [...cfg.rowColors, null],
    });
  };

  const removeRow = (i: number) =>
    set({
      labels: cfg.labels.filter((_, j) => j !== i),
      series: cfg.series.map((s) => ({ ...s, values: s.values.filter((_, j) => j !== i) })),
      rowColors: cfg.rowColors.filter((_, j) => j !== i),
    });

  const moveRow = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= rows) return;
    set({
      labels: swap(cfg.labels, i, j),
      series: cfg.series.map((s) => ({ ...s, values: swap(s.values, i, j) })),
      rowColors: cfg.rowColors.length ? swap(cfg.rowColors, i, j) : cfg.rowColors,
    });
  };

  const setSeries = (si: number, patch: Partial<VizSeries>) =>
    set({ series: cfg.series.map((s, j) => (j === si ? { ...s, ...patch } : s)) });

  const addSeries = () => {
    if (cfg.series.length >= seriesLimit) return;
    set({ series: [...cfg.series, { name: "", color: null, values: cfg.labels.map(() => null) }] });
  };

  const removeSeries = (si: number) => {
    if (cfg.series.length <= 1) return;
    set({ series: cfg.series.filter((_, j) => j !== si) });
  };

  const applyCsv = () => {
    const parsed = parseVizCsv(csvText);
    if ("error" in parsed) {
      setCsvNote(parsed.error);
      return;
    }
    const clipped = parsed.series.slice(0, seriesLimit);
    setCfg((c) => ({
      ...c,
      labels: parsed.labels,
      series: clipped.map((s, i) => ({
        name: s.name || c.series[i]?.name || "",
        color: c.series[i]?.color ?? null,
        values: padValues(s.values, parsed.labels.length),
      })),
      rowColors: parsed.labels.map(() => null),
    }));
    setCsvNote(
      parsed.series.length > seriesLimit
        ? `Imported the first of ${parsed.series.length} value columns — ${meta.label} uses one series.`
        : `Imported ${parsed.labels.length} rows.`,
    );
  };

  /* ── Per-type data sections ───────────────────────────────────────────── */

  const chartDataSection = meta.chart && (
    <section className="vizm-sec">
      <h3 className="vizm-sec-h">Data</h3>
      <p className="vizm-sec-note">
        {meta.multiSeries
          ? "Each row is a category; each column is a series. Negative values are allowed."
          : "Each row is a bar or slice. Keep labels short."}
      </p>
      {meta.multiSeries && (
        <div className="vizm-series">
          {visibleSeries.map((s, si) => (
            <div className="vizm-series-head" key={si}>
              <input
                type="text"
                value={s.name}
                placeholder={`Series ${si + 1}`}
                aria-label={`Series ${si + 1} name`}
                maxLength={VIZ_LIMITS.maxSeriesName}
                onChange={(e) => setSeries(si, { name: e.target.value })}
              />
              <ColorField value={s.color} onChange={(color) => setSeries(si, { color })} ariaLabel={`Series ${si + 1} colour`} />
              <button type="button" title="Remove series" disabled={visibleSeries.length <= 1} onClick={() => removeSeries(si)}>
                ×
              </button>
            </div>
          ))}
          <button type="button" className="vizm-add" disabled={visibleSeries.length >= seriesLimit} onClick={addSeries}>
            + Add series
          </button>
        </div>
      )}
      <div className="vizm-rows">
        {cfg.labels.map((label, i) => (
          <div className="vizm-drow" key={i}>
            <input
              type="text"
              className="vizm-dlabel"
              value={label}
              placeholder="Label"
              aria-label={`Row ${i + 1} label`}
              maxLength={VIZ_LIMITS.maxLabel}
              onChange={(e) => setLabel(i, e.target.value)}
            />
            {visibleSeries.map((s, si) => (
              <NumField
                key={si}
                value={s.values[i] ?? null}
                ariaLabel={`Row ${i + 1} value${visibleSeries.length > 1 ? ` (${s.name || `series ${si + 1}`})` : ""}`}
                onCommit={(value, valid) => {
                  setCell(si, i, value);
                  flagField(`v-${si}-${i}`, valid);
                }}
              />
            ))}
            {meta.perRowColors && (
              <ColorField
                value={cfg.rowColors[i] ?? null}
                onChange={(color) =>
                  set({ rowColors: cfg.labels.map((_, j) => (j === i ? color : cfg.rowColors[j] ?? null)) })
                }
                ariaLabel={`Row ${i + 1} colour`}
              />
            )}
            <RowTools
              onMove={(dir) => moveRow(i, dir)}
              onRemove={() => removeRow(i)}
              upDisabled={i === 0}
              downDisabled={i === rows - 1}
            />
          </div>
        ))}
      </div>
      <div className="vizm-rowbtns">
        <button type="button" className="vizm-add" disabled={rows >= VIZ_LIMITS.maxLabels} onClick={addRow}>
          + Add row
        </button>
        <button type="button" className="vizm-add" onClick={() => { setCsvOpen(!csvOpen); setCsvNote(null); }}>
          {csvOpen ? "Hide CSV import" : "Paste CSV…"}
        </button>
      </div>
      {csvOpen && (
        <div className="vizm-csv">
          <textarea
            rows={5}
            value={csvText}
            placeholder={"Label, value\nSchools, 42\nHospitals, 17"}
            aria-label="CSV data"
            onChange={(e) => setCsvText(e.target.value)}
          />
          <div className="vizm-csv-actions">
            <button type="button" className="vizm-add" onClick={applyCsv}>
              Import rows
            </button>
            {csvNote && <span className="vizm-csv-note" role="status">{csvNote}</span>}
          </div>
          <p className="vizm-sec-note">
            One row per line: <code>label,value</code>
            {meta.multiSeries ? " or label,series1,series2 — an optional first line names the series." : "."}
          </p>
        </div>
      )}
      {meta.maxValue && (
        <div className="vizm-inline">
          <label className="field">
            <span>{cfg.type === "progress" ? "Target (default 100)" : "Fixed maximum (optional)"}</span>
            <NumField
              value={cfg.maxValue}
              ariaLabel="Maximum scale value"
              onCommit={(value, valid) => {
                set({ maxValue: value });
                flagField("max", valid);
              }}
            />
          </label>
          <p className="vizm-sec-note">
            Leave empty to scale to the largest value. Set a shared maximum when charts must compare across stories.
          </p>
        </div>
      )}
    </section>
  );

  const statsSection = meta.stats && (
    <section className="vizm-sec">
      <h3 className="vizm-sec-h">{cfg.type === "stats" ? "Statistics" : "Additional statistics"}</h3>
      {cfg.type === "comparison" && (
        <p className="vizm-sec-note">Shown as a grid below the bars — context numbers, not chart values.</p>
      )}
      {cfg.stats.map((stat, i) => (
        <div className="vizm-statrow" key={i}>
          <div className="vizm-statrow-top">
            <input
              type="text"
              value={stat.label}
              placeholder="Label"
              aria-label={`Stat ${i + 1} label`}
              maxLength={VIZ_LIMITS.maxLabel}
              onChange={(e) => set({ stats: cfg.stats.map((s, j) => (j === i ? { ...s, label: e.target.value } : s)) })}
            />
            <input
              type="text"
              className="vizm-stat-value"
              value={stat.value}
              placeholder="Value"
              aria-label={`Stat ${i + 1} value`}
              maxLength={40}
              onChange={(e) => set({ stats: cfg.stats.map((s, j) => (j === i ? { ...s, value: e.target.value } : s)) })}
            />
            <input
              type="text"
              className="vizm-stat-affix"
              value={stat.prefix}
              placeholder="₹"
              aria-label="Prefix"
              maxLength={20}
              onChange={(e) => set({ stats: cfg.stats.map((s, j) => (j === i ? { ...s, prefix: e.target.value } : s)) })}
            />
            <input
              type="text"
              className="vizm-stat-affix"
              value={stat.suffix}
              placeholder="%"
              aria-label="Suffix"
              maxLength={30}
              onChange={(e) => set({ stats: cfg.stats.map((s, j) => (j === i ? { ...s, suffix: e.target.value } : s)) })}
            />
            <ColorField value={stat.color} onChange={(color) => set({ stats: cfg.stats.map((s, j) => (j === i ? { ...s, color } : s)) })} ariaLabel="Stat colour" />
            <RowTools
              onMove={(dir) => {
                const j = i + dir;
                if (j >= 0 && j < cfg.stats.length) set({ stats: swap(cfg.stats, i, j) });
              }}
              onRemove={() => set({ stats: cfg.stats.filter((_, j) => j !== i) })}
              upDisabled={i === 0}
              downDisabled={i === cfg.stats.length - 1}
            />
          </div>
          <input
            type="text"
            value={stat.description}
            placeholder="Description (optional)"
            aria-label={`Stat ${i + 1} description`}
            maxLength={160}
            onChange={(e) => set({ stats: cfg.stats.map((s, j) => (j === i ? { ...s, description: e.target.value } : s)) })}
          />
        </div>
      ))}
      <button
        type="button"
        className="vizm-add"
        disabled={cfg.stats.length >= VIZ_LIMITS.maxStats}
        onClick={() =>
          set({
            stats: [
              ...cfg.stats,
              { label: "", value: "", prefix: "", suffix: "", description: "", color: null },
            ],
          })
        }
      >
        + Add statistic
      </button>
    </section>
  );

  const beforeAfterSection = meta.beforeAfter && (
    <section className="vizm-sec">
      <h3 className="vizm-sec-h">Before &amp; after</h3>
      {(["before", "after"] as const).map((side) => (
        <div className="vizm-ba" key={side}>
          <div className="vizm-ba-row">
            <input
              type="text"
              value={cfg[side]?.label ?? ""}
              placeholder={`${side === "before" ? "Before" : "After"} label`}
              aria-label={`${side} label`}
              maxLength={VIZ_LIMITS.maxLabel}
              onChange={(e) =>
                set({ [side]: { label: e.target.value, value: cfg[side]?.value ?? null, note: cfg[side]?.note ?? "" } })
              }
            />
            <NumField
              value={cfg[side]?.value ?? null}
              ariaLabel={`${side} value`}
              onCommit={(value, valid) => {
                set({ [side]: { label: cfg[side]?.label ?? "", value, note: cfg[side]?.note ?? "" } });
                flagField(side, valid);
              }}
            />
          </div>
          <input
            type="text"
            value={cfg[side]?.note ?? ""}
            placeholder="Note (optional)"
            aria-label={`${side} note`}
            maxLength={160}
            onChange={(e) =>
              set({ [side]: { label: cfg[side]?.label ?? "", value: cfg[side]?.value ?? null, note: e.target.value } })
            }
          />
        </div>
      ))}
    </section>
  );

  const timelineSection = meta.timeline && (
    <section className="vizm-sec">
      <h3 className="vizm-sec-h">Timeline events</h3>
      {cfg.items.map((item, i) => (
        <div className="vizm-tlrow" key={i}>
          <div className="vizm-tlrow-top">
            <input
              type="text"
              className="vizm-tl-date"
              value={item.date}
              placeholder="When — e.g. Mar 2024"
              aria-label={`Event ${i + 1} date`}
              maxLength={60}
              onChange={(e) => set({ items: cfg.items.map((it, j) => (j === i ? { ...it, date: e.target.value } : it)) })}
            />
            <input
              type="text"
              value={item.title}
              placeholder="Event"
              aria-label={`Event ${i + 1} title`}
              maxLength={VIZ_LIMITS.maxLabel}
              onChange={(e) => set({ items: cfg.items.map((it, j) => (j === i ? { ...it, title: e.target.value } : it)) })}
            />
            <RowTools
              onMove={(dir) => {
                const j = i + dir;
                if (j >= 0 && j < cfg.items.length) set({ items: swap(cfg.items, i, j) });
              }}
              onRemove={() => set({ items: cfg.items.filter((_, j) => j !== i) })}
              upDisabled={i === 0}
              downDisabled={i === cfg.items.length - 1}
            />
          </div>
          <input
            type="text"
            value={item.description}
            placeholder="Details (optional)"
            aria-label={`Event ${i + 1} details`}
            maxLength={VIZ_LIMITS.maxText}
            onChange={(e) => set({ items: cfg.items.map((it, j) => (j === i ? { ...it, description: e.target.value } : it)) })}
          />
        </div>
      ))}
      <button
        type="button"
        className="vizm-add"
        disabled={cfg.items.length >= VIZ_LIMITS.maxTimelineItems}
        onClick={() => set({ items: [...cfg.items, { date: "", title: "", description: "" }] })}
      >
        + Add event
      </button>
    </section>
  );

  const tableSection = meta.table && (
    <section className="vizm-sec">
      <h3 className="vizm-sec-h">Table</h3>
      <div className="vizm-table-cols">
        {cfg.columns.map((col, ci) => (
          <span className="vizm-table-col" key={ci}>
            <input
              type="text"
              value={col}
              placeholder={`Column ${ci + 1}`}
              aria-label={`Column ${ci + 1} name`}
              maxLength={VIZ_LIMITS.maxLabel}
              onChange={(e) => set({ columns: cfg.columns.map((c, j) => (j === ci ? e.target.value : c)) })}
            />
            <button
              type="button"
              title="Remove column"
              disabled={cfg.columns.length <= 1}
              onClick={() =>
                set({
                  columns: cfg.columns.filter((_, j) => j !== ci),
                  rows: cfg.rows.map((r) => r.filter((_, j) => j !== ci)),
                })
              }
            >
              ×
            </button>
          </span>
        ))}
        <button
          type="button"
          className="vizm-add"
          disabled={cfg.columns.length >= VIZ_LIMITS.maxTableCols}
          onClick={() =>
            set({
              columns: [...cfg.columns, `Column ${cfg.columns.length + 1}`],
              rows: cfg.rows.map((r) => [...r, ""]),
            })
          }
        >
          + Column
        </button>
      </div>
      {cfg.rows.map((row, ri) => (
        <div className="vizm-drow" key={ri}>
          {cfg.columns.map((_, ci) => (
            <input
              key={ci}
              type="text"
              value={row[ci] ?? ""}
              placeholder={cfg.columns[ci] || `Column ${ci + 1}`}
              aria-label={`Row ${ri + 1}, ${cfg.columns[ci] || `column ${ci + 1}`}`}
              maxLength={VIZ_LIMITS.maxText}
              onChange={(e) =>
                set({
                  rows: cfg.rows.map((r, j) =>
                    j === ri ? r.map((c, k) => (k === ci ? e.target.value : c)) : r,
                  ),
                })
              }
            />
          ))}
          <RowTools
            onMove={(dir) => {
              const j = ri + dir;
              if (j >= 0 && j < cfg.rows.length) set({ rows: swap(cfg.rows, ri, j) });
            }}
            onRemove={() => set({ rows: cfg.rows.filter((_, j) => j !== ri) })}
            upDisabled={ri === 0}
            downDisabled={ri === cfg.rows.length - 1}
          />
        </div>
      ))}
      <button
        type="button"
        className="vizm-add"
        disabled={cfg.rows.length >= VIZ_LIMITS.maxTableRows || !cfg.columns.length}
        onClick={() => set({ rows: [...cfg.rows, cfg.columns.map(() => "")] })}
      >
        + Add row
      </button>
      <button type="button" className="vizm-add" onClick={() => { setCsvOpen(!csvOpen); setCsvNote(null); }}>
        {csvOpen ? "Hide CSV import" : "Paste CSV…"}
      </button>
      {csvOpen && (
        <div className="vizm-csv">
          <textarea
            rows={5}
            value={csvText}
            placeholder={"Name, value, change\nRevenue, 412, +8%"}
            aria-label="CSV data"
            onChange={(e) => setCsvText(e.target.value)}
          />
          <div className="vizm-csv-actions">
            <button
              type="button"
              className="vizm-add"
              onClick={() => {
                const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
                if (lines.length < 2) {
                  setCsvNote("Paste a header line plus at least one row.");
                  return;
                }
                const split = (l: string) =>
                  l.split(l.includes("\t") ? "\t" : l.includes(";") ? ";" : ",").map((c) => c.trim());
                const columns = split(lines[0]).slice(0, VIZ_LIMITS.maxTableCols);
                const rows = lines.slice(1, VIZ_LIMITS.maxTableRows + 1).map((l) => {
                  const cells = split(l).slice(0, VIZ_LIMITS.maxTableCols);
                  while (cells.length < columns.length) cells.push("");
                  return cells;
                });
                set({ columns, rows });
                setCsvNote(`Imported ${rows.length} rows.`);
              }}
            >
              Import table
            </button>
            {csvNote && <span className="vizm-csv-note" role="status">{csvNote}</span>}
          </div>
          <p className="vizm-sec-note">First line is the header row; one row per line after that.</p>
        </div>
      )}
    </section>
  );

  /* ── Render ───────────────────────────────────────────────────────────── */

  const modal = (
    <Modal label={heading} onClose={onClose} size="wide">
      <div className="vizm">
        <header className="vizm-head">
          <h2>{heading}</h2>
          <p>{meta.description}</p>
        </header>

        <div className="vizm-grid">
          <div className="vizm-form">
            <section className="vizm-sec">
              <label className="field">
                <span>Type</span>
                <select
                  value={cfg.type}
                  onChange={(e) => {
                    if (isVizType(e.target.value)) {
                      const next = e.target.value;
                      setCfg((c) => ({ ...defaultVizConfig(next), ...c, type: next }));
                      setBadFields({});
                    }
                  }}
                >
                  {VIZ_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {VIZ_TYPE_META[t].label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Title *</span>
                <input
                  type="text"
                  value={cfg.title}
                  maxLength={VIZ_LIMITS.maxTitle}
                  placeholder="e.g. Capital expenditure by sector, 2024–25"
                  onChange={(e) => set({ title: e.target.value })}
                />
              </label>
              <label className="field">
                <span>Subtitle</span>
                <input
                  type="text"
                  value={cfg.subtitle}
                  maxLength={VIZ_LIMITS.maxSubtitle}
                  placeholder="Optional context line under the title"
                  onChange={(e) => set({ subtitle: e.target.value })}
                />
              </label>
              <label className="field">
                <span>Description</span>
                <textarea
                  rows={2}
                  value={cfg.description}
                  maxLength={VIZ_LIMITS.maxDescription}
                  placeholder="Optional explanation of what the numbers show"
                  onChange={(e) => set({ description: e.target.value })}
                />
              </label>
            </section>

            {chartDataSection}
            {statsSection}
            {beforeAfterSection}
            {timelineSection}
            {tableSection}

            <section className="vizm-sec">
              <h3 className="vizm-sec-h">Presentation</h3>
              <div className="vizm-cols">
                <label className="field">
                  <span>Value prefix</span>
                  <input type="text" value={cfg.valuePrefix} maxLength={10} placeholder="₹" onChange={(e) => set({ valuePrefix: e.target.value })} />
                </label>
                <label className="field">
                  <span>Value suffix</span>
                  <input type="text" value={cfg.valueSuffix} maxLength={20} placeholder="%" onChange={(e) => set({ valueSuffix: e.target.value })} />
                </label>
                <label className="field">
                  <span>Units</span>
                  <input type="text" value={cfg.unit} maxLength={30} placeholder="crore, tonnes…" onChange={(e) => set({ unit: e.target.value })} />
                </label>
                <label className="field">
                  <span>Decimals</span>
                  <input
                    type="number"
                    min={0}
                    max={4}
                    value={cfg.decimals}
                    onChange={(e) => set({ decimals: Math.min(4, Math.max(0, Number(e.target.value) || 0)) })}
                  />
                </label>
                <label className="field">
                  <span>Number format</span>
                  <select
                    value={cfg.numberFormat}
                    onChange={(e) => set({ numberFormat: e.target.value === "compact" ? "compact" : "plain" })}
                  >
                    <option value="plain">Plain — 1,234.5</option>
                    <option value="compact">Compact — 1.2K / 4.5L</option>
                  </select>
                </label>
                <label className="field">
                  <span>Chart height (px)</span>
                  <NumField
                    value={cfg.height}
                    ariaLabel="Chart height in pixels"
                    onCommit={(value, valid) => {
                      set({ height: value });
                      flagField("height", valid);
                    }}
                  />
                </label>
              </div>
              {meta.axis && (
                <div className="vizm-cols">
                  <label className="field">
                    <span>X axis label</span>
                    <input type="text" value={cfg.axisLabelX} maxLength={60} onChange={(e) => set({ axisLabelX: e.target.value })} />
                  </label>
                  <label className="field">
                    <span>Y axis label</span>
                    <input type="text" value={cfg.axisLabelY} maxLength={60} onChange={(e) => set({ axisLabelY: e.target.value })} />
                  </label>
                </div>
              )}
              <div className="vizm-toggles">
                <label className="vizm-check">
                  <input type="checkbox" checked={cfg.showValues} onChange={(e) => set({ showValues: e.target.checked })} />
                  Show values
                </label>
                <label className="vizm-check">
                  <input type="checkbox" checked={cfg.showLegend} onChange={(e) => set({ showLegend: e.target.checked })} />
                  Show legend
                </label>
                {(cfg.type === "bar" || cfg.type === "barh" || cfg.type === "line" || cfg.type === "area") && (
                  <label className="vizm-check">
                    <input type="checkbox" checked={cfg.showGrid} onChange={(e) => set({ showGrid: e.target.checked })} />
                    Show grid lines
                  </label>
                )}
              </div>
            </section>

            <section className="vizm-sec">
              <h3 className="vizm-sec-h">Attribution *</h3>
              <label className="vizm-check vizm-research">
                <input
                  type="checkbox"
                  checked={cfg.originalResearch}
                  onChange={(e) => set({ originalResearch: e.target.checked })}
                />
                <span>
                  Original editorial research
                  <em>Use only when GMI gathered or analysed this data itself.</em>
                </span>
              </label>
              {!cfg.originalResearch && (
                <div className="vizm-sources">
                  {cfg.sources.map((s, i) => (
                    <div className="vizm-srcrow" key={i}>
                      <input
                        type="text"
                        value={s.label}
                        placeholder="Source — e.g. Union Budget 2025"
                        aria-label={`Source ${i + 1} name`}
                        maxLength={VIZ_LIMITS.maxSourceLabel}
                        onChange={(e) => set({ sources: cfg.sources.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })}
                      />
                      <input
                        type="url"
                        value={s.url}
                        placeholder="https://…"
                        aria-label={`Source ${i + 1} URL`}
                        onChange={(e) => set({ sources: cfg.sources.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) })}
                      />
                      <button type="button" title="Remove source" aria-label="Remove source" onClick={() => set({ sources: cfg.sources.filter((_, j) => j !== i) })}>
                        ×
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="vizm-add"
                    disabled={cfg.sources.length >= VIZ_LIMITS.maxSources}
                    onClick={() => set({ sources: [...cfg.sources, { label: "", url: "" }] })}
                  >
                    + Add source
                  </button>
                </div>
              )}
            </section>

            <section className="vizm-sec">
              <h3 className="vizm-sec-h">Notes &amp; status</h3>
              <div className="vizm-cols">
                <label className="field">
                  <span>Data collected on</span>
                  <input
                    type="date"
                    value={cfg.collectedAt}
                    onChange={(e) => set({ collectedAt: e.target.value })}
                  />
                </label>
                <label className="field">
                  <span>Figure status</span>
                  <select
                    value={cfg.figureStatus}
                    onChange={(e) => set({ figureStatus: e.target.value as VizConfig["figureStatus"] })}
                  >
                    <option value="confirmed">Confirmed</option>
                    <option value="estimated">Estimated</option>
                    <option value="projected">Projected</option>
                    <option value="provisional">Provisional</option>
                    <option value="illustrative">Illustrative</option>
                  </select>
                </label>
              </div>
              <label className="field">
                <span>Footnote</span>
                <input
                  type="text"
                  value={cfg.footnote}
                  maxLength={VIZ_LIMITS.maxText}
                  placeholder="Optional line of context under the chart"
                  onChange={(e) => set({ footnote: e.target.value })}
                />
              </label>
              <label className="field">
                <span>Disclaimer</span>
                <input
                  type="text"
                  value={cfg.disclaimer}
                  maxLength={VIZ_LIMITS.maxText}
                  placeholder="e.g. Figures are provisional and may be revised."
                  onChange={(e) => set({ disclaimer: e.target.value })}
                />
              </label>
            </section>

            {(errors.length > 0 || badCount > 0) && (
              <ul className="vizm-errors" aria-live="polite">
                {badCount > 0 && <li>{badCount} {badCount === 1 ? "value isn't" : "values aren't"} a valid number — check the highlighted fields.</li>}
                {errors.map((error, i) => (
                  <li key={i}>{error}</li>
                ))}
              </ul>
            )}

            <div className="vizm-actions">
              <button type="button" className="button outline" onClick={onClose}>
                Cancel
              </button>
              <button
                type="button"
                className="button"
                disabled={errors.length > 0 || badCount > 0}
                onClick={() => onSave(cfg)}
              >
                {heading.startsWith("Edit") ? "Save changes" : "Insert visualization"}
              </button>
            </div>
          </div>

          <div className="vizm-preview">
            <div className="vizm-preview-inner">
              <p className="kicker muted">Live preview</p>
              <DataVisualizationRenderer config={cfg} />
              <p className="vizm-preview-note">
                Palette:{" "}
                {VIZ_PALETTE.slice(0, 5).map((c) => (
                  <i key={c} style={{ background: c }} />
                ))}
              </p>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );

  // Portalled to <body> — the modal must live outside the editor's DOM or
  // ProseMirror would eat keystrokes and the Escape key.
  return createPortal(modal, document.body);
}
