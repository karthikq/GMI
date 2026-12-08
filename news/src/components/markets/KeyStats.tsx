import type { MarketDetail } from "@/lib/api";
import { formatAmount, formatVolume } from "@/lib/markets";

function RangeBar({ label, low, high, price }: { label: string; low: number; high: number; price: number }) {
  const pos = high > low ? Math.min(100, Math.max(0, ((price - low) / (high - low)) * 100)) : 0;
  return (
    <div className="rangebar">
      <div className="rangebar-head">
        <span>{label}</span>
        <span>
          {formatAmount(low)} — {formatAmount(high)}
        </span>
      </div>
      <div className="rangebar-track" role="img" aria-label={`${label}: ${formatAmount(low)} to ${formatAmount(high)}, current ${formatAmount(price)}`}>
        <i style={{ left: `${pos}%` }} />
      </div>
    </div>
  );
}

export default function KeyStats({ detail }: { detail: MarketDetail }) {
  const stats: [string, string][] = [
    ["Open", formatAmount(detail.open)],
    ["Previous close", formatAmount(detail.previousClose)],
    ["Day high", formatAmount(detail.high)],
    ["Day low", formatAmount(detail.low)],
    ["52-week high", formatAmount(detail.week52High)],
    ["52-week low", formatAmount(detail.week52Low)],
  ];
  if (detail.volume != null && detail.volume > 0) stats.push(["Volume", formatVolume(detail.volume)]);
  return (
    <section className="stat-block" aria-label="Key statistics">
      <dl className="quote-stats">
        {stats.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {detail.high != null && detail.low != null && (
        <RangeBar label="Day range" low={detail.low} high={detail.high} price={detail.price} />
      )}
      {detail.week52Low != null && detail.week52High != null && (
        <RangeBar label="52-week range" low={detail.week52Low} high={detail.week52High} price={detail.price} />
      )}
    </section>
  );
}
