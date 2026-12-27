"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { MarketPoint, MarketRange } from "@/lib/markets";
import type { MarketAlertRow } from "@/lib/api";
import { formatAmount, formatINR, formatPercent, formatSigned, formatVolume } from "@/lib/markets";
import styles from "./markets/MarketDetail.module.css";

const W = 800;
const H = 340;
const PAD = { top: 14, right: 12, left: 82 };
const PRICE_H = 244;
const VOL_TOP = 274;
const VOL_H = 42;

type Mode = "line" | "candles";

function niceTicks(min: number, max: number, count = 4): number[] {
  const span = max - min;
  if (!(span > 0)) return [min];
  const raw = span / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const normalized = raw / magnitude;
  const step = (normalized >= 5 ? 10 : normalized >= 2 ? 5 : normalized >= 1 ? 2 : 1) * magnitude;
  const ticks: number[] = [];
  for (let value = Math.ceil(min / step) * step; value <= max + step * 1e-9; value += step) {
    ticks.push(value);
  }
  return ticks.length ? ticks : [min, max];
}

function simpleMovingAverage(closes: number[], windowSize: number): (number | null)[] {
  const output: (number | null)[] = new Array(closes.length).fill(null);
  let sum = 0;
  for (let index = 0; index < closes.length; index += 1) {
    sum += closes[index];
    if (index >= windowSize) sum -= closes[index - windowSize];
    if (index >= windowSize - 1) output[index] = sum / windowSize;
  }
  return output;
}

export default function QuoteChart({
  points,
  range,
  previousClose,
  timeZone,
  indicators = false,
  alerts = [],
  formatAsINR = false,
  timeframeNavigation,
}: {
  points: MarketPoint[];
  range: MarketRange;
  previousClose: number;
  timeZone: string;
  indicators?: boolean;
  alerts?: MarketAlertRow[];
  formatAsINR?: boolean;
  timeframeNavigation?: ReactNode;
}) {
  const [mode, setMode] = useState<Mode>("line");
  const [showSma, setShowSma] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const [full, setFull] = useState(false);
  const gradientId = useId().replace(/:/g, "");
  const wrap = useRef<HTMLDivElement>(null);
  const hoverFrame = useRef<number | null>(null);
  const pendingHover = useRef<number | null>(null);
  const formatPrice = (value: number | null) => formatAsINR ? formatINR(value) : formatAmount(value);
  const formatPriceDelta = (value: number) =>
    formatAsINR
      ? `${value >= 0 ? "+" : "−"}${formatINR(Math.abs(value))}`
      : formatSigned(value);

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

  const timezone = timeZone || "UTC";
  const clockFormatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
  });
  const dateFormatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    day: "numeric",
    month: "short",
  });
  const monthFormatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    month: "short",
    year: "2-digit",
  });
  const tooltipFormatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });
  const axisDate = (timestamp: number) =>
    range === "1D"
      ? clockFormatter.format(timestamp)
      : range === "5Y" || range === "Max"
        ? monthFormatter.format(timestamp)
        : dateFormatter.format(timestamp);

  const onFullscreenChange = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void wrap.current?.requestFullscreen?.();
  };

  if (points.length < 2) {
    return (
      <div>
        <div className={styles.chartToolbar}>
          {timeframeNavigation}
          <span className={styles.chartEmpty}>No chart data available right now.</span>
        </div>
      </div>
    );
  }

  const hasOhlc = points.some((point) => point.o != null && point.h != null && point.l != null);
  const innerWidth = W - PAD.left - PAD.right;
  const values = points.map((point) => point.c);
  const activeAlertPrices = alerts
    .filter((alert) => alert.status === "active")
    .map((alert) => alert.price);
  const domain = [...values, previousClose, ...activeAlertPrices];
  let min = Math.min(...domain);
  let max = Math.max(...domain);
  const padding = (max - min || Math.abs(max) * 0.002 || 1) * 0.06;
  min -= padding;
  max += padding;
  const span = max - min;
  const x = (index: number) => PAD.left + (index / (points.length - 1)) * innerWidth;
  const y = (value: number) => PAD.top + (1 - (value - min) / span) * PRICE_H;
  const ticks = niceTicks(min, max);
  const up = values.at(-1)! >= values[0];
  const color = up ? "var(--up)" : "var(--live)";
  const line = points
    .map((point, index) => `${index ? "L" : "M"}${x(index).toFixed(1)},${y(point.c).toFixed(1)}`)
    .join(" ");
  const base = PAD.top + PRICE_H;
  const area = `${line} L${x(points.length - 1).toFixed(1)},${base} L${x(0).toFixed(1)},${base} Z`;
  const chartDataKey = `${range}:${points.length}:${points[0].t}:${points.at(-1)!.t}`;
  const volumes = points.map((point) => point.v ?? 0);
  const volumeMax = Math.max(...volumes);
  const barWidth = Math.max(0.8, (innerWidth / points.length) * 0.62);
  const closes = values;
  const sma20 = showSma ? simpleMovingAverage(closes, 20) : null;
  const sma50 = showSma ? simpleMovingAverage(closes, 50) : null;
  const movingAveragePath = (series: (number | null)[]) => {
    let path = "";
    series.forEach((value, index) => {
      if (value == null) return;
      path += `${path ? "L" : "M"}${x(index).toFixed(1)},${y(value).toFixed(1)} `;
    });
    return path;
  };

  const pick = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const scaledX = ((event.clientX - rect.left) / rect.width) * W;
    const index = Math.round(((scaledX - PAD.left) / innerWidth) * (points.length - 1));
    pendingHover.current = Math.min(points.length - 1, Math.max(0, index));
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

  const hoveredPoint = hover == null ? null : points[hover];
  const baseline = range === "1D" || range === "5D" ? previousClose : values[0];
  const baselineLabel = range === "1D" || range === "5D" ? "previous close" : "range start";
  const hoverDelta = hoveredPoint ? hoveredPoint.c - baseline : 0;
  const hoverPercent = hoveredPoint && baseline ? (hoverDelta / baseline) * 100 : null;
  const xLabels = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])];

  return (
    <div className={`${styles.chartWrap}${full ? ` ${styles.chartWrapFull}` : ""}`} ref={wrap}>
      <div className={styles.chartToolbar}>
        {timeframeNavigation}
        <div className={styles.chartTools}>
          <div className={styles.chartModes} role="group" aria-label="Chart type">
            <button
              type="button"
              className={`${styles.chartMode}${mode === "line" ? ` ${styles.chartModeCurrent}` : ""}`}
              aria-pressed={mode === "line"}
              onClick={() => setMode("line")}
            >
              Line
            </button>
            <button
              type="button"
              className={`${styles.chartMode}${mode === "candles" ? ` ${styles.chartModeCurrent}` : ""}`}
              aria-pressed={mode === "candles"}
              onClick={() => setMode("candles")}
              disabled={!hasOhlc}
            >
              Candlestick
            </button>
          </div>
          {indicators && hasOhlc && (
            <button
              type="button"
              className={`${styles.chartAction}${showSma ? ` ${styles.chartModeCurrent}` : ""}`}
              aria-pressed={showSma}
              onClick={() => setShowSma((value) => !value)}
            >
              SMA 20·50
            </button>
          )}
          <button type="button" className={styles.chartAction} onClick={onFullscreenChange}>
            {full ? "Exit" : "Fullscreen"}
          </button>
        </div>
      </div>
      <svg
        className={styles.chart}
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        width="100%"
        role="img"
        aria-label={`${range} price chart, ${formatPrice(values[0])} to ${formatPrice(values.at(-1)!)}`}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={clearHover}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.2" />
            <stop offset="100%" stopColor={color} stopOpacity="0.01" />
          </linearGradient>
        </defs>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} className={styles.chartGrid} />
            <text x={PAD.left - 10} y={y(tick)} dy="0.32em" textAnchor="end" className={styles.chartAxis}>
              {formatPrice(tick)}
            </text>
          </g>
        ))}
        {previousClose >= min && previousClose <= max && (
          <g>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(previousClose)}
              y2={y(previousClose)}
              className={styles.previousClose}
            />
            <text
              x={W - PAD.right}
              y={y(previousClose) - 5}
              textAnchor="end"
              className={styles.chartAxis}
            >
              Previous close {formatPrice(previousClose)}
            </text>
          </g>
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
              <text x={W - PAD.right} y={y(alert.price) - 5} textAnchor="end" className={styles.chartAxis}>
                {alert.direction === "above" ? "Above" : alert.direction === "below" ? "Below" : "Crosses"}{" "}
                {formatPrice(alert.price)}
              </text>
            </g>
          );
        })}
        {mode === "line" && (
          <>
            <path
              key={`area-${chartDataKey}`}
              d={area}
              fill={`url(#${gradientId})`}
              className={styles.chartArea}
            />
            <path
              key={`line-${chartDataKey}`}
              d={line}
              fill="none"
              stroke={color}
              strokeWidth={2}
              strokeLinejoin="round"
              pathLength={1}
              className={styles.priceLine}
            />
          </>
        )}
        {mode === "candles" && points.map((point, index) => {
          const open = point.o ?? point.c;
          const candleUp = point.c >= open;
          const candleColor = candleUp ? "var(--up)" : "var(--live)";
          const high = point.h ?? Math.max(open, point.c);
          const low = point.l ?? Math.min(open, point.c);
          return (
            <g key={point.t}>
              <line x1={x(index)} x2={x(index)} y1={y(high)} y2={y(low)} stroke={candleColor} strokeWidth={1} />
              <rect
                x={x(index) - barWidth / 2}
                y={y(Math.max(open, point.c))}
                width={barWidth}
                height={Math.max(1, Math.abs(y(open) - y(point.c)))}
                fill={candleColor}
              />
            </g>
          );
        })}
        {sma20 && <path d={movingAveragePath(sma20)} fill="none" stroke="var(--accent)" strokeWidth={1.5} />}
        {sma50 && <path d={movingAveragePath(sma50)} fill="none" stroke="var(--ink-mute)" strokeWidth={1.5} strokeDasharray="5 3" />}
        {volumeMax > 0 && mode === "line" && (
          <>
            <text x={PAD.left - 10} y={VOL_TOP + VOL_H} textAnchor="end" className={styles.chartAxis}>Vol</text>
            {volumes.map((volume, index) => (
              <rect
                key={points[index].t}
                x={x(index) - barWidth / 2}
                y={VOL_TOP + VOL_H - (volume / volumeMax) * VOL_H}
                width={barWidth}
                height={(volume / volumeMax) * VOL_H}
                fill="var(--detail-muted)"
                fillOpacity={0.28}
              />
            ))}
          </>
        )}
        {hover != null && hoveredPoint && (
          <>
            <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={VOL_TOP + VOL_H} className={styles.chartCursor} />
            <line x1={PAD.left} x2={W - PAD.right} y1={y(hoveredPoint.c)} y2={y(hoveredPoint.c)} className={styles.chartCursor} />
            {mode === "line" && <circle cx={x(hover)} cy={y(hoveredPoint.c)} r={5} fill={color} className={styles.chartDot} />}
            <text x={W - PAD.right} y={y(hoveredPoint.c) - 4} textAnchor="end" className={styles.chartAxis}>
              {formatPrice(hoveredPoint.c)}
            </text>
          </>
        )}
        {xLabels.map((index) => (
          <text
            key={`${chartDataKey}:${index}`}
            x={index === points.length - 1 ? W - PAD.right : index === 0 ? PAD.left : x(index)}
            y={H - 8}
            textAnchor={index === 0 ? "start" : index === points.length - 1 ? "end" : "middle"}
            className={styles.chartAxis}
          >
            {axisDate(points[index].t)}
          </text>
        ))}
      </svg>
      {showSma && (
        <div className={styles.chartLegend}>
          <span><i /> SMA 20</span>
          <span><i /> SMA 50</span>
        </div>
      )}
      {hover != null && hoveredPoint && (
        <div
          className={styles.chartTooltip}
          style={{
            left: `${(x(hover) / W) * 100}%`,
            transform: `translateX(${x(hover) > W * 0.62 ? "-104%" : x(hover) < W * 0.16 ? "4%" : "-50%"})`,
          }}
        >
          <strong>{formatPrice(hoveredPoint.c)}</strong>
          <span>{tooltipFormatter.format(hoveredPoint.t)}</span>
          {hoveredPoint.o != null && (
            <span>
              O {formatPrice(hoveredPoint.o)} · H {formatPrice(hoveredPoint.h)} · L {formatPrice(hoveredPoint.l)}
            </span>
          )}
          {hoverPercent != null && (
            <span className={hoverDelta >= 0 ? styles.positive : styles.negative}>
              {formatPriceDelta(hoverDelta)} ({formatPercent(hoverPercent)}) vs {baselineLabel}
            </span>
          )}
          {hoveredPoint.v ? <span>Vol {formatVolume(hoveredPoint.v)}</span> : null}
        </div>
      )}
    </div>
  );
}
