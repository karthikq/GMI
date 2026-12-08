import type { MarketAlertRow, MarketDetail } from "@/lib/api";
import { formatAmount, formatPercent, formatSigned } from "@/lib/markets";
import WatchlistButton from "./WatchlistButton";
import PriceAlert from "./PriceAlert";

const KIND_LABEL = { index: "Index", commodity: "Commodity", currency: "Currency" } as const;

export default function InstrumentHeader({
  detail,
  watching,
  alerts,
  signedIn,
  canAlert,
}: {
  detail: MarketDetail;
  watching: boolean;
  alerts: MarketAlertRow[];
  signedIn: boolean;
  canAlert: boolean;
}) {
  const up = detail.delta >= 0;
  const stamp = new Intl.DateTimeFormat("en-GB", {
    timeZone: detail.timeZone,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(detail.updated);

  return (
    <header className="instrument-head">
      <div className="instrument-title">
        <div className="instrument-tags">
          <span className="kicker muted">{KIND_LABEL[detail.kind]}</span>
          <span className="instrument-chip">{detail.exchange}</span>
          <span className="instrument-chip">{detail.currency}</span>
        </div>
        <h1>{detail.name}</h1>
        <p className="instrument-symbol">{detail.symbol}</p>
      </div>
      <div className="instrument-quote">
        <p className="quote-value">{formatAmount(detail.price)}</p>
        <p className={`quote-delta ${up ? "up" : "down"}`}>
          {formatSigned(detail.delta)} ({formatPercent(detail.change)})
        </p>
        <p className="instrument-meta">
          <span className={`mkt-status ${detail.marketState}`}>{detail.marketStatus}</span>
          {detail.sessionWindow && <span className="instrument-session">Session {detail.sessionWindow}</span>}
          <span className="instrument-updated">
            As of {stamp}
            {detail.stale ? " · delayed — showing last available data" : ""}
          </span>
        </p>
      </div>
      <div className="instrument-actions">
        <WatchlistButton slug={detail.slug} watching={watching} signedIn={signedIn} />
        <PriceAlert
          slug={detail.slug}
          price={detail.price}
          currency={detail.currency}
          alerts={alerts}
          signedIn={signedIn}
          canAlert={canAlert}
        />
      </div>
    </header>
  );
}
