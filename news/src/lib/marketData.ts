// Central market data service — the only place that talks to the quote
// provider (Yahoo Finance's public chart endpoint). The header ticker, the
// markets pages and the instrument sidebar all read through here so caching,
// stale handling and provider quirks live in one module.
//
// Data handling notes:
//  - Requests go through Next's fetch cache (`revalidate: 300`), so every
//    route that asks for the same symbol/range shares one upstream call per
//    five minutes — that is also the provider's practical rate-limit margin.
//  - Each successful response is mirrored in-process; when the provider
//    rate-limits or fails, the last good copy is served with `stale: true`
//    rather than fabricating numbers.
//  - No API credentials are involved — nothing here may reach the client.
import { ObjectId } from "mongodb";
import { io } from "next/cache";
import { collections, connect } from "./db";
import {
  MARKET_INSTRUMENTS,
  MARKET_RANGES,
  marketCurrencyToInrRate,
  instrumentBySlug,
  marketQuoteForDisplay,
  type MarketInrRates,
  type MarketInstrument,
  type MarketPoint,
  type MarketRange,
  type MarketState,
} from "./markets";

const num = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? n : null);

export type Snapshot = {
  price: number | null;
  previousClose: number | null;
  delta: number | null;
  change: number | null; // percent vs previous close
  meta: Record<string, unknown>;
  points: MarketPoint[];
  stale: boolean;
};

export type HistoryResult = {
  points: MarketPoint[];
  stale: boolean;
  error?: string;
};

export type ConstituentQuote = {
  symbol: string;
  name: string;
  sector: string;
  price: number | null;
  change: number | null;
};

export type ConstituentBlock = {
  quotes: ConstituentQuote[];
  sectors: { sector: string; change: number }[];
  fetched: number;
  missing: number;
  updated: number;
  stale: boolean;
};

export type PerformanceRow = { label: string; value: number | null };

export type MarketAlertRow = {
  id: string;
  slug: string;
  symbol: string;
  direction: "above" | "below" | "crosses";
  price: number;
  lastPrice: number | null;
  triggered: boolean;
  status: "active" | "triggered" | "paused";
  repeat: boolean;
  channels: { inApp: boolean; push: boolean; email: boolean };
  createdAt: string;
};

// ── Provider fetch ───────────────────────────────────────────────────────

type YahooResult = { meta: Record<string, unknown>; points: MarketPoint[] };

// Last-good copy per request, used only when the provider fails outright.
const staleStore = new Map<string, { data: YahooResult; at: number }>();

async function yahoo(
  symbol: string,
  range: string,
  interval: string,
): Promise<{ result: YahooResult | null; stale: boolean; error?: string }> {
  const key = `${symbol}:${range}:${interval}`;
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}`;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0" },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`provider responded ${res.status}`);
    const raw = (await res.json()).chart?.result?.[0];
    const meta = raw?.meta;
    if (!meta || (num(meta.regularMarketPrice) == null && num(meta.chartPreviousClose) == null))
      throw new Error("provider returned no quote");
    const q = raw.indicators?.quote?.[0] ?? {};
    const points: MarketPoint[] = (raw.timestamp ?? []).flatMap((t: number, i: number) =>
      typeof q.close?.[i] === "number"
        ? [
            {
              t: t * 1000,
              o: num(q.open?.[i]),
              h: num(q.high?.[i]),
              l: num(q.low?.[i]),
              c: q.close[i] as number,
              v: num(q.volume?.[i]),
            },
          ]
        : [],
    );
    const result = { meta, points };
    staleStore.set(key, { data: result, at: Date.now() });
    return { result, stale: false };
  } catch (error) {
    const stale = staleStore.get(key);
    if (stale)
      return {
        result: stale.data,
        stale: true,
        error: error instanceof Error ? error.message : "provider unavailable",
      };
    return {
      result: null,
      stale: false,
      error: error instanceof Error ? error.message : "provider unavailable",
    };
  }
}

async function currentMarketInrRates(
  currencies: string[],
  knownSnapshots?: ReadonlyMap<string, Snapshot | null>,
): Promise<MarketInrRates> {
  const wantsUsd = currencies.includes("USD") || currencies.includes("GBP") || currencies.includes("GBX");
  const wantsGbp = currencies.includes("GBP") || currencies.includes("GBX");
  const wantsEur = currencies.includes("EUR");
  const quote = async (symbol: string) => {
    if (knownSnapshots?.has(symbol)) return knownSnapshots.get(symbol)?.price ?? null;
    const { result } = await yahoo(symbol, "1d", "5m");
    return result
      ? num(result.meta.regularMarketPrice) ?? result.points.at(-1)?.c ?? null
      : null;
  };
  const [usdInr, gbpUsd, eurInr] = await Promise.all([
    wantsUsd ? quote("INR=X") : null,
    wantsGbp ? quote("GBPUSD=X") : null,
    wantsEur ? quote("EURINR=X") : null,
  ]);
  return {
    USD: usdInr,
    GBP: usdInr != null && gbpUsd != null ? usdInr * gbpUsd : null,
    EUR: eurInr,
  };
}

async function recentAverageVolume(symbol: string): Promise<number | null> {
  const { result } = await yahoo(symbol, "3mo", "1d");
  const volumes = result?.points.slice(-20)
    .map((point) => point.v)
    .filter((volume): volume is number => volume != null && volume > 0) ?? [];
  return volumes.length
    ? volumes.reduce((total, volume) => total + volume, 0) / volumes.length
    : null;
}

// ── Alerts ───────────────────────────────────────────────────────────────
// Evaluated whenever a fresh (non-stale) price lands for a tracked symbol —
// at most once per minute per symbol so list pages don't stampede the write
// path. Failures are swallowed: alerting must never break a page render.
const alertChecks = new Map<string, number>();

async function evaluateAlerts(symbol: string, price: number) {
  const last = alertChecks.get(symbol) ?? 0;
  if (Date.now() - last < 60_000) return;
  alertChecks.set(symbol, Date.now());
  try {
    await connect();
    const pending = await collections.marketAlerts
      .find({ symbol, triggeredAt: { $exists: false } })
      .toArray();
    const hit = pending.filter((a) =>
      a.direction === "above" ? price >= a.price : price <= a.price,
    );
    if (hit.length) {
      await collections.marketAlerts.updateMany(
        { _id: { $in: hit.map((a) => a._id) } },
        { $set: { triggeredAt: new Date(), lastPrice: price } },
      );
    }
    await collections.marketAlerts.updateMany(
      { symbol, triggeredAt: { $exists: false } },
      { $set: { lastPrice: price } },
    );
  } catch {}
}

// ── Quotes ───────────────────────────────────────────────────────────────

export async function snapshot(inst: MarketInstrument, range = "1d", interval = "5m"): Promise<Snapshot | null> {
  const { result, stale } = await yahoo(inst.symbol, range, interval);
  if (!result) return null;
  const m = result.meta;
  const lastPoint = result.points.at(-1)?.c ?? null;
  const price = num(m.regularMarketPrice) ?? lastPoint;
  const previousClose =
    num(m.chartPreviousClose) ?? num(m.previousClose) ?? result.points.at(-2)?.c ?? null;
  const delta = price != null && previousClose != null ? price - previousClose : null;
  const change =
    delta != null && previousClose ? (delta / previousClose) * 100 : null;
  if (price != null && !stale) void evaluateAlerts(inst.symbol, price);
  return {
    price,
    previousClose,
    delta,
    change,
    meta: m,
    points: result.points,
    stale,
  };
}

// One request per instrument covers the cards, the ticker and the sidebar:
// the 3-month daily series carries both the sparkline and the latest quote.
export async function marketViews(): Promise<MarketView[]> {
  await io();
  const snapshots = await Promise.all(
    MARKET_INSTRUMENTS.map((inst) => snapshot(inst, "3mo", "1d")),
  );
  const knownSnapshots = new Map(
    MARKET_INSTRUMENTS.map((inst, index) => [inst.symbol, snapshots[index]]),
  );
  const rates = await currentMarketInrRates(
    MARKET_INSTRUMENTS.map((inst) => inst.currency),
    knownSnapshots,
  );
  return MARKET_INSTRUMENTS.map((inst, index) => {
    const snap = snapshots[index];
    const m = snap?.meta ?? {};
    const quote = marketQuoteForDisplay(
      snap?.price ?? null,
      inst.kind,
      inst.currency,
      rates,
    );
    const scale = (value: number | null) =>
      value == null ? null : value * quote.conversionRate;
    // The 3-month chart's chartPreviousClose predates the whole window —
    // the day's change must be measured against the previous daily close.
    const prevClose =
      num(m.regularMarketPreviousClose) ??
      snap?.points.at(-2)?.c ??
      num(m.previousClose) ??
      null;
    const change =
      snap?.price != null && prevClose ? ((snap.price - prevClose) / prevClose) * 100 : null;
    const delta =
      snap?.price != null && prevClose != null
        ? (snap.price - prevClose) * quote.conversionRate
        : null;
    return {
      name: inst.name,
      value: quote.value,
      price: quote.price,
      delta,
      // Never fabricate movement: null renders as an em dash downstream.
      change,
      high: scale(num(m.regularMarketDayHigh)),
      low: scale(num(m.regularMarketDayLow)),
      volume: num(m.regularMarketVolume),
      stale: snap?.stale ?? false,
      slug: inst.slug,
      kind: inst.kind,
      commodity: inst.kind === "commodity",
      exchange: inst.exchange,
      currency: quote.currency,
      unit: inst.unit,
      convertedToInr: quote.convertedToInr,
      indian: Boolean(inst.indian),
      updated: num(snap?.meta?.regularMarketTime)
        ? (snap?.meta?.regularMarketTime as number) * 1000
        : 0,
      points: snap?.points.map((p) => ({
        t: p.t,
        c: p.c * quote.conversionRate,
      })) ?? [],
    };
  });
}

export type MarketView = {
  name: string;
  value: string;
  price: number | null;
  delta: number | null;
  change: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  // True when the provider failed and last-good cached quotes were served.
  stale: boolean;
  slug: string;
  kind: "index" | "commodity" | "currency";
  commodity: boolean;
  exchange: string;
  currency: string;
  unit?: string;
  convertedToInr: boolean;
  indian: boolean;
  updated: number;
  points: { t: number; c: number }[];
};

// ── Market status ────────────────────────────────────────────────────────

const dayStamp = (tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz });
const weekdayName = (tz: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" });

type Session = { state: MarketState; label: string; window: string | null };

export function marketSession(meta: Record<string, unknown>, inst: MarketInstrument): Session {
  const tz =
    typeof meta.exchangeTimezoneName === "string" ? meta.exchangeTimezoneName : inst.timeZone;
  const tp = meta.currentTradingPeriod as
    | { pre?: { start?: number; end?: number }; regular?: { start?: number; end?: number } }
    | undefined;
  const regular = tp?.regular;
  const now = Date.now() / 1000;

  let window: string | null = null;
  if (regular && num(regular.start) != null && num(regular.end) != null && regular.start! < regular.end!) {
    const f = new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      hour: "2-digit",
      minute: "2-digit",
      timeZoneName: "short",
    });
    window = `${f.format(regular.start! * 1000)} – ${f.format(regular.end! * 1000)}`;
  }

  if (regular && num(regular.start) != null && num(regular.end) != null) {
    if (now >= regular.start! && now <= regular.end!) {
      return { state: "open", label: "Market open", window };
    }
    const pre = tp?.pre;
    if (pre && num(pre.start) != null && num(pre.end) != null && pre.start! < pre.end!) {
      if (now >= pre.start! && now < regular.start!) {
        return { state: "pre-market", label: "Pre-market", window };
      }
    }
  }

  // Closed — a weekday with no session today is very likely a market holiday
  // (the provider reports the previous session's window).
  if (regular?.start) {
    const sessionDay = dayStamp(tz).format(regular.start * 1000);
    const today = dayStamp(tz).format(Date.now());
    const dow = weekdayName(tz).format(Date.now());
    if (sessionDay !== today && dow !== "Sat" && dow !== "Sun") {
      return { state: "holiday", label: "Closed — market holiday", window };
    }
  }
  return { state: "closed", label: "Market closed", window };
}

// ── Instrument detail ────────────────────────────────────────────────────

export type InstrumentDetail = {
  name: string;
  slug: string;
  symbol: string;
  kind: "index" | "commodity" | "currency";
  commodity: boolean;
  currency: string;
  sourceCurrency?: string;
  exchange: string;
  timeZone: string;
  indian: boolean;
  price: number;
  delta: number;
  change: number | null;
  previousClose: number;
  open: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  averageVolume: number | null;
  week52High: number | null;
  week52Low: number | null;
  updated: number;
  range: MarketRange;
  points: MarketPoint[];
  inrRate: number | null;
  marketState: MarketState;
  marketStatus: string;
  sessionWindow: string | null;
  stale: boolean;
};

export async function marketDetail(slug: string, range: MarketRange): Promise<InstrumentDetail | null> {
  await io();
  const inst = instrumentBySlug(slug);
  if (!inst) return null;
  const { range: span, interval } = MARKET_RANGES[range];
  const [today, series] = await Promise.all([
    snapshot(inst, "1d", "5m"),
    yahoo(inst.symbol, span, interval),
  ]);
  if (!today || !series.result) return null;
  const m = today.meta;
  const price = today.price;
  if (price == null || today.previousClose == null) return null;
  const currency =
    (typeof m.currency === "string" && m.currency) || inst.currency;
  const reportedAverageVolume =
    num(m.averageDailyVolume10Day) ?? num(m.averageDailyVolume3Month);
  const [rates, volumeFallback] = await Promise.all([
    currency === "INR" ? Promise.resolve({}) : currentMarketInrRates([currency]),
    reportedAverageVolume != null
      ? Promise.resolve(null)
      : recentAverageVolume(inst.symbol),
  ]);
  const inrRate = marketCurrencyToInrRate(currency, rates);
  const session = marketSession(m, inst);
  return {
    name: inst.name,
    slug,
    symbol: inst.symbol,
    kind: inst.kind,
    commodity: inst.kind === "commodity",
    currency,
    exchange:
      (typeof m.fullExchangeName === "string" && m.fullExchangeName) || inst.exchange,
    timeZone:
      typeof m.exchangeTimezoneName === "string" ? m.exchangeTimezoneName : inst.timeZone,
    indian: Boolean(inst.indian),
    price,
    delta: today.delta ?? 0,
    change: today.change,
    previousClose: today.previousClose,
    open: num(m.regularMarketOpen) ?? today.points[0]?.o ?? null,
    high: num(m.regularMarketDayHigh),
    low: num(m.regularMarketDayLow),
    volume: num(m.regularMarketVolume) || null,
    averageVolume: reportedAverageVolume ?? volumeFallback,
    week52High: num(m.fiftyTwoWeekHigh),
    week52Low: num(m.fiftyTwoWeekLow),
    updated: num(m.regularMarketTime) ? (m.regularMarketTime as number) * 1000 : Date.now(),
    range,
    points: series.result.points,
    inrRate,
    marketState: session.state,
    marketStatus: session.label,
    sessionWindow: session.window,
    stale: today.stale || series.stale,
  };
}

// ── Daily history + derived performance ──────────────────────────────────

export async function marketDaily(inst: MarketInstrument): Promise<HistoryResult> {
  await io();
  const { result, stale, error } = await yahoo(inst.symbol, "5y", "1d");
  if (!result) return { points: [], stale: false, error };
  if (inst.currency === "INR") return { points: result.points, stale, error };
  const rates = await currentMarketInrRates([inst.currency]);
  const inrRate = marketCurrencyToInrRate(inst.currency, rates);
  const points = inrRate == null
    ? result.points
    : result.points.map((point) => ({
        ...point,
        o: point.o == null ? null : point.o * inrRate,
        h: point.h == null ? null : point.h * inrRate,
        l: point.l == null ? null : point.l * inrRate,
        c: point.c * inrRate,
      }));
  return { points, stale, error };
}

// Period returns computed from actual daily closes — nothing is estimated.
export function performanceFromDaily(points: MarketPoint[]): PerformanceRow[] {
  const closes = points.filter((p) => p.c != null).map((p) => ({ t: p.t, c: p.c }));
  const last = closes.at(-1)?.c;
  if (last == null || closes.length < 2) return [];
  const back = (bars: number) =>
    closes.length > bars ? ((last - closes[closes.length - 1 - bars].c) / closes[closes.length - 1 - bars].c) * 100 : null;
  const yearStart = new Date(closes.at(-1)!.t).getFullYear();
  const prevYear = [...closes].reverse().find((p) => new Date(p.t).getFullYear() < yearStart);
  const ytd = prevYear ? ((last - prevYear.c) / prevYear.c) * 100 : null;
  return [
    { label: "1D", value: back(1) },
    { label: "1W", value: back(5) },
    { label: "1M", value: back(21) },
    { label: "3M", value: back(63) },
    { label: "6M", value: back(126) },
    { label: "YTD", value: ytd },
    { label: "1Y", value: back(252) },
    { label: "5Y", value: ((last - closes[0].c) / closes[0].c) * 100 },
  ];
}

// ── Index constituents ───────────────────────────────────────────────────

// Runs a promise list with bounded concurrency so a 50-stock index doesn't
// fire 50 simultaneous upstream requests.
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const i = cursor++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

export async function marketConstituents(inst: MarketInstrument): Promise<ConstituentBlock | null> {
  await io();
  if (!inst.constituents?.length) return null;
  let stale = false;
  const quotes = await mapLimit(inst.constituents, 6, async (member) => {
    const { result, stale: s } = await yahoo(member.symbol, "5d", "1d");
    if (s) stale = true;
    if (!result) return { symbol: member.symbol, name: member.name, sector: member.sector, price: null, change: null };
    const m = result.meta;
    const price = num(m.regularMarketPrice) ?? result.points.at(-1)?.c ?? null;
    const prev = num(m.chartPreviousClose) ?? num(m.previousClose) ?? result.points.at(-2)?.c ?? null;
    const change = price != null && prev ? ((price - prev) / prev) * 100 : null;
    return { symbol: member.symbol, name: member.name, sector: member.sector, price, change };
  });
  const fetched = quotes.filter((q) => q.price != null);
  // Sector performance: simple average of member changes that we actually
  // have — no weights are published by the provider, so none are implied.
  const bySector = new Map<string, number[]>();
  for (const q of fetched) {
    if (q.change == null) continue;
    bySector.set(q.sector, [...(bySector.get(q.sector) ?? []), q.change]);
  }
  const sectors = [...bySector.entries()]
    .map(([sector, values]) => ({
      sector,
      change: values.reduce((a, b) => a + b, 0) / values.length,
    }))
    .sort((a, b) => b.change - a.change);
  return {
    quotes,
    sectors,
    fetched: fetched.length,
    missing: quotes.length - fetched.length,
    updated: Date.now(),
    stale,
  };
}

// ── Watchlist + alerts (storage) ─────────────────────────────────────────

export async function isWatching(userId: string, slug: string): Promise<boolean> {
  await connect();
  await io();
  const hit = await collections.marketWatchlist.findOne(
    { userId: new ObjectId(userId), slug },
    { projection: { _id: 1 } },
  );
  return Boolean(hit);
}

export async function listAlerts(userId: string, slug?: string): Promise<MarketAlertRow[]> {
  await connect();
  await io();
  const docs = await collections.marketAlerts
    .find({ userId: new ObjectId(userId), ...(slug ? { slug } : {}) })
    .sort({ createdAt: -1 })
    .limit(20)
    .toArray();
  return docs.map((d) => ({
    id: String(d._id),
    slug: d.slug,
    symbol: d.symbol,
    direction: d.condition ?? d.direction,
    price: d.targetPrice ?? d.price,
    lastPrice: d.lastEvaluatedPrice ?? d.lastPrice ?? null,
    triggered: d.status === "triggered" || Boolean(d.triggeredAt),
    status: d.status ?? (d.triggeredAt ? "triggered" : "active"),
    repeat: d.repeat ?? false,
    channels: d.channels ?? { inApp: true, push: true, email: false },
    createdAt: d.createdAt.toISOString(),
  }));
}
