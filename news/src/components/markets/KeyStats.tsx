import type { MarketDetail } from "@/lib/api";
import { formatINR, formatMarketQuoteValue, formatVolume } from "@/lib/markets";
import styles from "./MarketDetail.module.css";

function quoteFormatter(detail: MarketDetail) {
  const convertedIndex = detail.kind === "index" && detail.sourceCurrency != null;
  return (value: number | null) => {
    if (detail.currency === "INR" && (detail.kind !== "index" || convertedIndex)) {
      return formatINR(value);
    }
    return formatMarketQuoteValue(value, detail.kind, detail.currency, convertedIndex);
  };
}

function RangeBar({
  label,
  low,
  high,
  price,
  formatValue,
}: {
  label: string;
  low: number;
  high: number;
  price: number;
  formatValue: (value: number | null) => string;
}) {
  const position = high > low
    ? Math.min(100, Math.max(0, ((price - low) / (high - low)) * 100))
    : 0;
  return (
    <div className={styles.rangeBar}>
      <div className={styles.rangeHead}>
        <span>{label}</span>
        <strong>{formatValue(price)}</strong>
      </div>
      <div
        className={styles.rangeTrack}
        role="img"
        aria-label={`${label}: ${formatValue(low)} to ${formatValue(high)}, current ${formatValue(price)}`}
      >
        <i style={{ left: `${position}%` }} />
      </div>
      <div className={`${styles.rangeLabels} tabular-nums`}>
        <span>{formatValue(low)}</span>
        <span>{formatValue(high)}</span>
      </div>
    </div>
  );
}

export default function KeyStats({ detail }: { detail: MarketDetail }) {
  const formatValue = quoteFormatter(detail);
  const stats: [string, string][] = [
    ["Open", formatValue(detail.open)],
    ["Previous close", formatValue(detail.previousClose)],
    ["Day high", formatValue(detail.high)],
    ["Day low", formatValue(detail.low)],
    ["52 week high", formatValue(detail.week52High)],
    ["52 week low", formatValue(detail.week52Low)],
    ["Volume", formatVolume(detail.volume ?? 0)],
    ["Avg volume", formatVolume(detail.averageVolume ?? 0)],
  ];

  return (
    <section className={styles.statsSection} aria-label="Key statistics">
      <div className={styles.statsLayout}>
        <dl className={styles.metrics}>
          {stats.map(([label, value]) => (
            <div key={label} className={styles.metric}>
              <dt>{label}</dt>
              <dd className="tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <div className={styles.ranges}>
          {detail.high != null && detail.low != null && (
            <RangeBar label="Day range" low={detail.low} high={detail.high} price={detail.price} formatValue={formatValue} />
          )}
          {detail.week52Low != null && detail.week52High != null && (
            <RangeBar
              label="52 week range"
              low={detail.week52Low}
              high={detail.week52High}
              price={detail.price}
              formatValue={formatValue}
            />
          )}
        </div>
      </div>
    </section>
  );
}
