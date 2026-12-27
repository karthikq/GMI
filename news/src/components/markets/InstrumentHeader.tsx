import type { MarketAlertRow, MarketDetail } from "@/lib/api";
import {
  formatINR,
  formatMarketQuoteValue,
  formatPercent,
  formatSigned,
} from "@/lib/markets";
import WatchlistButton from "./WatchlistButton";
import PriceAlert from "./PriceAlert";
import styles from "./MarketDetail.module.css";

function statusLabel(detail: MarketDetail) {
  return detail.marketState === "open"
    ? "Market open"
    : detail.marketState === "pre-market"
      ? "Pre-market"
      : "Market closed";
}

function displayStamp(detail: MarketDetail) {
  const date = new Intl.DateTimeFormat("en-US", {
    timeZone: detail.timeZone,
    month: "short",
    day: "numeric",
  }).format(detail.updated);
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone: detail.timeZone,
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(detail.updated);
  return `${date}, ${time}`;
}

export default function InstrumentHeader({
  detail,
  watching,
  alerts,
  signedIn,
  canAlert,
  sourceToDisplayRate = 1,
}: {
  detail: MarketDetail;
  watching: boolean;
  alerts: MarketAlertRow[];
  signedIn: boolean;
  canAlert: boolean;
  sourceToDisplayRate?: number;
}) {
  const up = detail.delta >= 0;
  const convertedIndex = detail.kind === "index" && detail.sourceCurrency != null;
  const formatPrice = (value: number | null) =>
    formatMarketQuoteValue(value, detail.kind, detail.currency, convertedIndex);
  const formatDelta = () => {
    if (detail.currency === "INR" && (detail.kind !== "index" || convertedIndex)) {
      return `${up ? "+" : "−"}${formatINR(Math.abs(detail.delta))}`;
    }
    return formatSigned(detail.delta);
  };
  const currencyDescription = detail.currency === "INR"
    ? "Currency: Indian Rupee (INR, ₹)"
    : `Currency: ${detail.currency}`;
  const conversionDescription = detail.sourceCurrency && detail.inrRate != null
    ? ` · Converted from ${detail.sourceCurrency} at ${formatINR(detail.inrRate)} per ${detail.sourceCurrency}`
    : "";
  const status = statusLabel(detail);

  return (
    <header className={styles.instrumentHead}>
      <div className={styles.instrumentTitle}>
        <div className={styles.titleLine}>
          <h1>{detail.name}</h1>
          <span className={styles.status} data-state={detail.marketState}>{status}</span>
        </div>
        <p className={styles.instrumentSymbol}>{detail.symbol} · {detail.exchange}</p>
      </div>
      <div className={styles.instrumentQuote}>
        <p className={styles.quoteValue}>{formatPrice(detail.price)}</p>
        <p className={`${styles.quoteDelta} ${up ? styles.positive : styles.negative}`}>
          {formatDelta()} ({formatPercent(detail.change)})
        </p>
      </div>
      <p className={styles.instrumentMeta}>
        {status} · {displayStamp(detail)} · {currencyDescription}
        {conversionDescription} · Delayed by 15 mins
        {detail.stale ? " · Showing last available data" : ""}
      </p>
      <div className={styles.instrumentActions}>
        <WatchlistButton slug={detail.slug} watching={watching} signedIn={signedIn} />
        <PriceAlert
          slug={detail.slug}
          price={detail.price}
          currency={detail.currency}
          alerts={alerts}
          signedIn={signedIn}
          canAlert={canAlert}
          displayRate={sourceToDisplayRate}
        />
      </div>
    </header>
  );
}
