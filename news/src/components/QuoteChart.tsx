"use client";

import { useEffect, useRef, useState } from "react";
import type { MarketPoint, MarketRange } from "@/lib/markets";
import type { MarketAlertRow } from "@/lib/api";
import { formatAmount, formatPercent, formatSigned, formatVolume } from "@/lib/markets";

const W = 800;
const H = 340;
const PAD = { top: 14, right: 12, left: 64 };
const PRICE_H = 244;
const VOL_TOP = 274;
const VOL_H = 42;

type Mode = "area" | "line" | "candles";

// Round-ish axis steps: 1/2/5 × 10^n, ~4 ticks across the visible domain.
function niceTicks(min: number, max: number, count = 4): number[] {
  const span = max - min;
  if (!(span > 0)) return [min];
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = (norm >= 5 ? 10 : norm >= 2 ? 5 : norm >= 1 ? 2 : 1) * mag;
  const ticks: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) ticks.push(v);
  return ticks.length ? ticks : [min, max];
}

// Simple moving average over the close series — the paid-plan "indicators".
function sma(closes: number[], window: number): (number | null)[] {
  const out: (number | null)[] = new Array(closes.length).fill(null);
  let sum = 0;
  for (let i = 0; i < closes.length; i += 1) {
    sum += closes[i];
    if (i >= window) sum -= closes[i - window];
    if (i >= window - 1) out[i] = sum / window;
  }
  return out;
}

export default function QuoteChart({
  points,
  range,
  previousClose,
  timeZone,
  indicators = false,
  alerts = [],
}: {
  points: MarketPoint[];
  range: MarketRange;
  previousClose: number;
  timeZone: string;
  indicators?: boolean;
  alerts?: MarketAlertRow[];
}) {
  const [mode, setMode] = useState<Mode>("area");
  const [showSma, setShowSma] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const [full, setFull] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const hoverFrame = useRef<number | null>(null);
  const pendingHover = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (hoverFrame.current != null) cancelAnimationFrame(hoverFrame.current);
    };
  }, []);

  useEffect(() => {
    const onChange = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // Exchange-timezone formatters — 1D stamps are clock times, longer ranges
  // are dates; all rendered in the instrument's own timezone.
  const tz = timeZone || "UTC";
  const clockFmt = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
  const dateFmt = new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "numeric", month: "short" });
  const monthFmt = new Intl.DateTimeFormat("en-GB", { timeZone: tz, month: "short", year: "2-digit" });
  const tipFmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });
  const axisDate = (t: number) =>
    range === "1D" ? clockFmt.format(t) : range === "5Y" || range === "Max" ? monthFmt.format(t) : dateFmt.format(t);

  if (points.length < 2) return <p className="chart-empty">No chart data available right now.</p>;

  const hasOhlc = points.some((p) => p.o != null && p.h != null && p.l != null);

  const innerW = W - PAD.left - PAD.right;
  const values = points.map((p) => p.c);
  // The previous close shares the price domain so its reference line is always
  // on the same scale — it may sit outside the session's traded range.
  const showPrev = range === "1D" || range === "5D";
  const activeAlertPrices = alerts
    .filter((alert) => alert.status === "active")
    .map((alert) => alert.price);
  const domain: number[] = showPrev
    ? [...values, previousClose, ...activeAlertPrices]
    : [...values, ...activeAlertPrices];
  let min = Math.min(...domain);
  let max = Math.max(...domain);
  const pad = (max - min || Math.abs(max) * 0.002 || 1) * 0.06;
  min -= pad;
  max += pad;
  const span = max - min;
  const x = (i: number) => PAD.left + (i / (points.length - 1)) * innerW;
  const y = (v: number) => PAD.top + (1 - (v - min) / span) * PRICE_H;
  const ticks = niceTicks(min, max);

  const up = values.at(-1)! >= values[0];
  const color = up ? "var(--up)" : "var(--live)";

  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.c).toFixed(1)}`).join(" ");
  const base = PAD.top + PRICE_H;
  const area = `${line} L${x(points.length - 1).toFixed(1)},${base} L${x(0).toFixed(1)},${base} Z`;
  const chartDataKey = `${range}:${points.length}:${points[0].t}:${points.at(-1)!.t}`;

  const volumes = points.map((p) => p.v ?? 0);
  const volMax = Math.max(...volumes);
  const barW = Math.max(0.8, (innerW / points.length) * (mode === "candles" ? 0.62 : 0.7));

  const closes = values;
  const sma20 = showSma ? sma(closes, 20) : null;
  const sma50 = showSma ? sma(closes, 50) : null;
  const smaPath = (series: (number | null)[]) => {
    let d = "";
    series.forEach((v, i) => {
      if (v == null) return;
      d += `${d ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)} `;
    });
    return d;
  };

  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * W;
    const i = Math.round(((sx - PAD.left) / innerW) * (points.length - 1));
    pendingHover.current = Math.min(points.length - 1, Math.max(0, i));
    if (hoverFrame.current == null) {
      hoverFrame.current = requestAnimationFrame(() => {
        hoverFrame.current = null;
        setHover(pendingHover.current);
      });
    }
  };
  const clearHover = () => {
    if (hoverFrame.current != null) cancelAnimationFrame(hoverFrame.current);
    hoverFrame.current = null;
    pendingHover.current = null;
    setHover(null);
  };
  const hp = hover == null ? null : points[hover];
  // Intraday ranges compare against the previous close; longer ranges against
  // the first close in the window.
  const baseline = showPrev ? previousClose : values[0];
  const baseLabel = showPrev ? "prev close" : "range start";
  const hpDelta = hp ? hp.c - baseline : 0;
  const hpPct = hp && baseline ? (hpDelta / baseline) * 100 : null;

  const xLabels = [0, Math.floor((points.length - 1) / 2), points.length - 1];

  return (
    <div className={`quote-chart-wrap${full ? " full" : ""}`} ref={wrap}>
      <div className="quote-chart-tools">
        {hasOhlc && (
          <div className="chart-modes" role="group" aria-label="Chart type">
            {(["area", "line", "candles"] as const).map((m) => (
              <button
                key={m}
                type="button"
                className={mode === m ? "current" : undefined}
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
              >
                {m === "candles" ? "Candles" : m[0].toUpperCase() + m.slice(1)}
              </button>
            ))}
          </div>
        )}
        {indicators && hasOhlc && (
          <button
            type="button"
            className={`chart-ind${showSma ? " current" : ""}`}
            aria-pressed={showSma}
            onClick={() => setShowSma((v) => !v)}
          >
            SMA 20·50
          </button>
        )}
        <button
          type="button"
          className="chart-full"
          onClick={() => {
            if (document.fullscreenElement) void document.exitFullscreen();
            else void wrap.current?.requestFullscreen?.();
          }}
        >
          {full ? "Exit" : "Fullscreen"}
        </button>
      </div>
      <svg
        className="market-chart quote-chart"
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        role="img"
        aria-label={`${range} price chart, ${formatAmount(values[0])} to ${formatAmount(values.at(-1)!)}`}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={clearHover}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} className="chart-grid" />
            <text x={PAD.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" className="chart-axis">
              {formatAmount(tick)}
            </text>
          </g>
        ))}
        {showPrev && previousClose >= min && previousClose <= max && (
          <>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(previousClose)} y2={y(previousClose)} className="quote-prev" />
            <text x={W - PAD.right} y={y(previousClose) - 5} textAnchor="end" className="chart-axis quote-prev-label">
              Prev close {formatAmount(previousClose)}
            </text>
          </>
        )}
        {alerts.filter((alert) => alert.status === "active").map((alert) => {
          const alertColor = alert.direction === "below" ? "var(--up)" : "var(--accent)";
          return (
            <g key={alert.id}>
              <line
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y(alert.price)}
                y2={y(alert.price)}
                stroke={alertColor}
                strokeDasharray="6 5"
              />
              <text
                x={W - PAD.right}
                y={y(alert.price) - 5}
                textAnchor="end"
                className="chart-axis"
              >
                {alert.direction === "above" ? "Above" : alert.direction === "below" ? "Below" : "Crosses"} {formatAmount(alert.price)}
              </text>
            </g>
          );
        })}
        {mode === "area" && (
          <path
            key={`area-${chartDataKey}`}
            d={area}
            fill={color}
            fillOpacity={0.12}
            className="quote-area"
          />
        )}
        {mode !== "candles" && (
          <path
            key={`line-${chartDataKey}`}
            d={line}
            fill="none"
            stroke={color}
            strokeWidth={2}
            strokeLinejoin="round"
            pathLength={1}
            className="quote-price-line"
          />
        )}
        {mode === "candles" &&
          points.map((p, i) => {
            const o = p.o ?? p.c;
            const candleUp = p.c >= o;
            const c = candleUp ? "var(--up)" : "var(--live)";
            const high = p.h ?? Math.max(o, p.c);
            const low = p.l ?? Math.min(o, p.c);
            return (
              <g key={p.t}>
                <line x1={x(i)} x2={x(i)} y1={y(high)} y2={y(low)} stroke={c} strokeWidth={1} />
                <rect
                  x={x(i) - barW / 2}
                  y={y(Math.max(o, p.c))}
                  width={barW}
                  height={Math.max(1, Math.abs(y(o) - y(p.c)))}
                  fill={c}
                />
              </g>
            );
          })}
        {sma20 && <path d={smaPath(sma20)} fill="none" stroke="var(--accent)" strokeWidth={1.5} />}
        {sma50 && <path d={smaPath(sma50)} fill="none" stroke="var(--ink-mute)" strokeWidth={1.5} strokeDasharray="5 3" />}
        {volMax > 0 && mode !== "candles" && (
          <>
            <text x={PAD.left - 8} y={VOL_TOP + VOL_H} textAnchor="end" className="chart-axis">
              Vol
            </text>
            {volumes.map((v, i) => (
              <rect
                key={points[i].t}
                x={x(i) - barW / 2}
                y={VOL_TOP + VOL_H - (v / volMax) * VOL_H}
                width={barW}
                height={(v / volMax) * VOL_H}
                className="quote-vol"
              />
            ))}
          </>
        )}
        {hover != null && hp && (
          <>
            <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={VOL_TOP + VOL_H} className="quote-cursor" />
            <line x1={PAD.left} x2={W - PAD.right} y1={y(hp.c)} y2={y(hp.c)} className="quote-cursor quote-cursor-x" />
            {mode !== "candles" && <circle cx={x(hover)} cy={y(hp.c)} r={5} fill={color} className="quote-dot" />}
            <text x={W - PAD.right + 2} y={y(hp.c) - 4} textAnchor="end" className="chart-axis quote-tag">
              {formatAmount(hp.c)}
            </text>
          </>
        )}
        {xLabels.map((i) => (
          <text
            key={i}
            x={i === points.length - 1 ? W - PAD.right : i === 0 ? PAD.left : x(i)}
            y={H - 8}
            textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}
            className="chart-axis"
          >
            {axisDate(points[i].t)}
          </text>
        ))}
      </svg>
      {showSma && (
        <div className="chart-legend">
          <span><i className="sw sma20" /> SMA 20</span>
          <span><i className="sw sma50" /> SMA 50</span>
        </div>
      )}
      {hover != null && hp && (
        <div
          className="quote-tip"
          style={{ left: `${(x(hover) / W) * 100}%`, transform: `translateX(${x(hover) > W * 0.62 ? "-104%" : x(hover) < W * 0.16 ? "4%" : "-50%"})` }}
        >
          <strong>{formatAmount(hp.c)}</strong>
          <span>{tipFmt.format(hp.t)}</span>
          {hp.o != null && (
            <span>
              O {formatAmount(hp.o)} · H {formatAmount(hp.h)} · L {formatAmount(hp.l)}
            </span>
          )}
          {hpPct != null && (
            <span className={hpDelta >= 0 ? "up" : "down"}>
              {formatSigned(hpDelta)} ({formatPercent(hpPct)}) vs {baseLabel}
            </span>
          )}
          {hp.v ? <span>Vol {formatVolume(hp.v)}</span> : null}
        </div>
      )}
    </div>
  );
}
