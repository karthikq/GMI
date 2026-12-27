"use client";

import Link from "next/link";
import { useState } from "react";
import MarketChart from "@/components/MarketChart";
import type { MarketView } from "@/lib/api";
import { MARKET_GROUPS, type MarketConfig, type MarketGroupKey } from "@/lib/layouts";
import { formatMarketQuoteValue } from "@/lib/markets";

const GROUP_NAMES: Record<MarketGroupKey, string> = {
  indian_indices: "Indian indices",
  global_markets: "Global indices",
  commodities: "Commodities",
  forex: "Currencies",
  crypto: "Crypto",
  sectors: "Sectors",
  movers: "Top gainers & losers",
};

const hasQuote = (market: MarketView) => market.price != null || market.points.length > 0;

function quoteUnitLabel(market: MarketView) {
  if (market.kind === "index") return market.convertedToInr ? "INR equivalent" : "index points";
  if (market.kind === "currency") {
    const baseCurrency = market.name.split("/")[0];
    return `${market.currency} per ${baseCurrency}`;
  }
  return market.unit
    ? `${market.currency} per ${market.unit}`
    : market.currency;
}

function marketsForGroup(markets: MarketView[], group: MarketGroupKey) {
  const available = markets.filter(hasQuote);
  switch (group) {
    case "indian_indices":
      return available.filter((market) => market.kind === "index" && market.indian);
    case "global_markets":
      return available.filter((market) => market.kind === "index" && !market.indian);
    case "commodities":
      return available.filter((market) => market.kind === "commodity");
    case "forex":
      return available.filter((market) => market.kind === "currency");
    case "movers":
      return available.filter((market) => market.change != null);
    case "crypto":
    case "sectors":
      return [];
  }
}

function formatVolume(volume: number | null) {
  if (volume == null || volume <= 0) return null;
  return new Intl.NumberFormat("en", {
    notation: volume >= 1_000_000 ? "compact" : "standard",
    maximumFractionDigits: 1,
  }).format(volume);
}

function MarketCard({
  market,
  config,
}: {
  market: MarketView;
  config: MarketConfig;
}) {
  const change = market.change;
  const range = market.high != null && market.low != null && market.high > market.low && market.price != null
    ? Math.min(100, Math.max(0, ((market.price - market.low) / (market.high - market.low)) * 100))
    : null;

  return (
    <Link href={`/markets/${market.slug}`} className="mp-card">
      <div className="mp-card-top">
        <span className="mp-card-name">{market.name}</span>
        {change == null ? (
          <span className="mp-change neutral">—</span>
        ) : (
          <span className={`mp-change ${change >= 0 ? "up" : "down"}`}>
            {change >= 0 ? "+" : ""}{change.toFixed(2)}%
          </span>
        )}
      </div>
      <strong className="mp-price tabular-nums">{market.value}</strong>
      <MarketChart points={market.points} height={56} />
      {config.showDaysRange !== false && range != null && (
        <div className="mp-range">
          <div className="mp-range-values tabular-nums">
            <span>{formatMarketQuoteValue(market.low, market.kind, market.currency, market.convertedToInr)}</span>
            <span>Day range</span>
            <span>{formatMarketQuoteValue(market.high, market.kind, market.currency, market.convertedToInr)}</span>
          </div>
          <div className="mp-range-track">
            <span style={{ left: `${range}%` }} />
          </div>
        </div>
      )}
      {config.showVolume !== false && formatVolume(market.volume) && (
        <div className="mp-volume tabular-nums">
          <span>Volume</span><span>{formatVolume(market.volume)}</span>
        </div>
      )}
      <span className="mp-exchange">{market.exchange} · {quoteUnitLabel(market)}</span>
    </Link>
  );
}

function QuoteTable({ markets, compact = false }: { markets: MarketView[]; compact?: boolean }) {
  if (!markets.length) return null;
  return (
    <div className={`mp-table-wrap${compact ? " compact" : ""}`}>
      <table className="mp-table">
        <thead>
          <tr><th>Instrument</th><th>Last</th><th>Change</th></tr>
        </thead>
        <tbody>
          {markets.map((market) => (
            <tr key={market.slug}>
              <td>
                <Link href={`/markets/${market.slug}`} className="mp-table-instrument">
                  <span>{market.name}</span><small>{market.exchange} · {quoteUnitLabel(market)}</small>
                </Link>
              </td>
              <td className="tabular-nums">{market.value}</td>
              <td className={`tabular-nums ${market.change == null ? "" : market.change >= 0 ? "up" : "down"}`}>
                {market.change == null ? "—" : `${market.change >= 0 ? "+" : ""}${market.change.toFixed(2)}%`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Movers({ markets }: { markets: MarketView[] }) {
  const sorted = [...markets].sort((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity));
  const gainers = sorted.slice(0, 5);
  const losers = [...sorted].reverse().slice(0, 5);
  return (
    <div className="mp-movers">
      <div>
        <h3>Top gainers</h3>
        <QuoteTable markets={gainers} compact />
      </div>
      <div>
        <h3>Top decliners</h3>
        <QuoteTable markets={losers} compact />
      </div>
    </div>
  );
}

function DashboardOverview({
  markets,
  groups,
  config,
}: {
  markets: MarketView[];
  groups: MarketGroupKey[];
  config: MarketConfig;
}) {
  const indian = groups.includes("indian_indices")
    ? marketsForGroup(markets, "indian_indices")
    : [];
  const global = groups.includes("global_markets")
    ? marketsForGroup(markets, "global_markets")
    : [];
  const commodities = groups.includes("commodities")
    ? marketsForGroup(markets, "commodities")
    : [];
  const forex = groups.includes("forex") ? marketsForGroup(markets, "forex") : [];
  const movers = groups.includes("movers") ? marketsForGroup(markets, "movers") : [];

  return (
    <div className="mp-overview">
      {indian.length > 0 && (
        <section className="mp-overview-section">
          <h3>Indian indices</h3>
          <div className="mp-cards mp-cards-indian">
            {indian.map((market) => <MarketCard key={market.slug} market={market} config={config} />)}
          </div>
        </section>
      )}
      {(global.length > 0 || commodities.length > 0 || forex.length > 0) && (
        <div className="mp-overview-columns">
          {global.length > 0 && (
            <section className="mp-overview-section">
              <h3>Global markets</h3>
              <div className="mp-cards mp-cards-global">
                {global.map((market) => <MarketCard key={market.slug} market={market} config={config} />)}
              </div>
            </section>
          )}
          {(commodities.length > 0 || forex.length > 0) && (
            <div className="mp-overview-aside">
              {commodities.length > 0 && (
                <section className="mp-overview-section">
                  <h3>Commodities</h3>
                  <QuoteTable markets={commodities} compact={config.compactSidebarLists !== false} />
                </section>
              )}
              {forex.length > 0 && (
                <section className="mp-overview-section">
                  <h3>Forex &amp; currencies</h3>
                  <QuoteTable markets={forex} compact={config.compactSidebarLists !== false} />
                </section>
              )}
            </div>
          )}
        </div>
      )}
      {movers.length > 1 && (
        <section className="mp-overview-section">
          <h3>Top gainers &amp; losers</h3>
          <Movers markets={movers} />
        </section>
      )}
    </div>
  );
}

export default function MarketPulseDashboard({
  markets,
  config,
  newsAvailable,
}: {
  markets: MarketView[];
  config: MarketConfig;
  newsAvailable: boolean;
}) {
  const enabledGroups = [...new Set(config.groups ?? MARKET_GROUPS)];
  const availableMarkets = markets.filter(hasQuote);
  const availableGroups = enabledGroups.filter((group) => marketsForGroup(availableMarkets, group).length > 0);
  const tabs: Array<{ id: string; title: string; group?: MarketGroupKey }> = [
    { id: "overview", title: "Overview" },
    ...availableGroups.map((group) => ({ id: group, title: GROUP_NAMES[group], group })),
    ...(newsAvailable ? [{ id: "news", title: "Latest news" }] : []),
  ];
  const preferred = config.defaultTab ?? "overview";
  const initialTab = tabs.some((tab) => tab.id === preferred) ? preferred : "overview";
  const [active, setActive] = useState(initialTab);
  const fresh = availableMarkets.some((market) => !market.stale);
  const updated = availableMarkets.reduce((stamp, market) => Math.max(stamp, market.updated ?? 0), 0);

  if (!availableMarkets.length) {
    return <p className="mp-empty">Market quotes are temporarily unavailable.</p>;
  }

  const activeGroup = availableGroups.find((group) => group === active);
  const activeTitle = activeGroup ? GROUP_NAMES[activeGroup] : "";

  return (
    <div className="mp-dashboard">
      <div className="mp-dashboard-head">
        <p>Live market dashboard</p>
        {config.showLiveBadge !== false && fresh && <span className="mp-live"><i />Market live</span>}
        {updated > 0 && (
          <time className="mp-updated tabular-nums" dateTime={new Date(updated).toISOString()}>
            Updated {new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(updated)} IST
          </time>
        )}
      </div>
      <div className="mp-tabs" role="tablist" aria-label="Market dashboard">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            id={`market-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={active === tab.id}
            onClick={() => {
              setActive(tab.id);
              if (tab.id === "news") {
                document.getElementById("market-news")?.scrollIntoView({ behavior: "smooth", block: "start" });
              }
            }}
          >
            {tab.title}
          </button>
        ))}
      </div>
      {active === "overview" ? (
        <DashboardOverview markets={availableMarkets} groups={availableGroups} config={config} />
      ) : activeGroup ? (
        <section className="mp-active-group">
          <h3>{activeTitle}</h3>
          {activeGroup === "movers" ? (
            <Movers markets={marketsForGroup(availableMarkets, activeGroup)} />
          ) : (
            <QuoteTable
              markets={marketsForGroup(availableMarkets, activeGroup)}
              compact={config.compactSidebarLists !== false}
            />
          )}
        </section>
      ) : active === "news" ? (
        <p className="mp-news-hint">
          The latest market reporting is just below.{" "}
          <Link href="#market-news">Go to latest news ↓</Link>
        </p>
      ) : null}
    </div>
  );
}
