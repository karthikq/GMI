// Shared by server queries and pages. Keep free of server-only imports.

export type MarketKind = "index" | "commodity" | "currency";

export type MarketConstituent = {
  symbol: string; // Yahoo symbol
  name: string;
  sector: string;
};

export type MarketInstrument = {
  name: string;
  slug: string;
  symbol: string; // Yahoo chart symbol
  kind: MarketKind;
  exchange: string; // display label
  currency: string; // denomination (provider may override per quote)
  unit?: string;
  timeZone: string; // IANA zone used for timestamps and session labels
  // Indian instruments format dates in IST and report to an Indian desk.
  indian?: boolean;
  // Index members, maintained by hand — membership can lag index reviews.
  constituents?: MarketConstituent[];
};

export type MarketPoint = {
  t: number; // epoch ms
  o: number | null;
  h: number | null;
  l: number | null;
  c: number;
  v: number | null;
};

export type MarketState = "open" | "pre-market" | "closed" | "holiday";

const NIFTY50: MarketConstituent[] = [
  { symbol: "RELIANCE.NS", name: "Reliance Industries", sector: "Energy" },
  { symbol: "HDFCBANK.NS", name: "HDFC Bank", sector: "Financials" },
  { symbol: "ICICIBANK.NS", name: "ICICI Bank", sector: "Financials" },
  { symbol: "INFY.NS", name: "Infosys", sector: "Technology" },
  { symbol: "TCS.NS", name: "Tata Consultancy Services", sector: "Technology" },
  { symbol: "BHARTIARTL.NS", name: "Bharti Airtel", sector: "Telecom" },
  { symbol: "LT.NS", name: "Larsen & Toubro", sector: "Industrials" },
  { symbol: "ITC.NS", name: "ITC", sector: "Consumer Staples" },
  { symbol: "SBIN.NS", name: "State Bank of India", sector: "Financials" },
  { symbol: "AXISBANK.NS", name: "Axis Bank", sector: "Financials" },
  { symbol: "KOTAKBANK.NS", name: "Kotak Mahindra Bank", sector: "Financials" },
  { symbol: "HINDUNILVR.NS", name: "Hindustan Unilever", sector: "Consumer Staples" },
  { symbol: "BAJFINANCE.NS", name: "Bajaj Finance", sector: "Financials" },
  { symbol: "MARUTI.NS", name: "Maruti Suzuki", sector: "Automobiles" },
  { symbol: "SUNPHARMA.NS", name: "Sun Pharmaceutical", sector: "Healthcare" },
  { symbol: "TITAN.NS", name: "Titan Company", sector: "Consumer" },
  { symbol: "NTPC.NS", name: "NTPC", sector: "Utilities" },
  { symbol: "ONGC.NS", name: "Oil & Natural Gas", sector: "Energy" },
  { symbol: "ULTRACEMCO.NS", name: "UltraTech Cement", sector: "Materials" },
  { symbol: "TATAMOTORS.NS", name: "Tata Motors", sector: "Automobiles" },
  { symbol: "POWERGRID.NS", name: "Power Grid Corporation", sector: "Utilities" },
  { symbol: "M&M.NS", name: "Mahindra & Mahindra", sector: "Automobiles" },
  { symbol: "ADANIENT.NS", name: "Adani Enterprises", sector: "Industrials" },
  { symbol: "ADANIPORTS.NS", name: "Adani Ports & SEZ", sector: "Industrials" },
  { symbol: "COALINDIA.NS", name: "Coal India", sector: "Energy" },
  { symbol: "HDFCLIFE.NS", name: "HDFC Life Insurance", sector: "Financials" },
  { symbol: "BAJAJ-AUTO.NS", name: "Bajaj Auto", sector: "Automobiles" },
  { symbol: "HINDALCO.NS", name: "Hindalco Industries", sector: "Materials" },
  { symbol: "GRASIM.NS", name: "Grasim Industries", sector: "Materials" },
  { symbol: "JSWSTEEL.NS", name: "JSW Steel", sector: "Materials" },
  { symbol: "TECHM.NS", name: "Tech Mahindra", sector: "Technology" },
  { symbol: "NESTLEIND.NS", name: "Nestlé India", sector: "Consumer Staples" },
  { symbol: "WIPRO.NS", name: "Wipro", sector: "Technology" },
  { symbol: "TATASTEEL.NS", name: "Tata Steel", sector: "Materials" },
  { symbol: "HCLTECH.NS", name: "HCL Technologies", sector: "Technology" },
  { symbol: "ASIANPAINT.NS", name: "Asian Paints", sector: "Materials" },
  { symbol: "BAJAJFINSV.NS", name: "Bajaj Finserv", sector: "Financials" },
  { symbol: "SBILIFE.NS", name: "SBI Life Insurance", sector: "Financials" },
  { symbol: "BRITANNIA.NS", name: "Britannia Industries", sector: "Consumer Staples" },
  { symbol: "CIPLA.NS", name: "Cipla", sector: "Healthcare" },
  { symbol: "DRREDDY.NS", name: "Dr. Reddy's Laboratories", sector: "Healthcare" },
  { symbol: "EICHERMOT.NS", name: "Eicher Motors", sector: "Automobiles" },
  { symbol: "APOLLOHOSP.NS", name: "Apollo Hospitals", sector: "Healthcare" },
  { symbol: "SHRIRAMFIN.NS", name: "Shriram Finance", sector: "Financials" },
  { symbol: "TRENT.NS", name: "Trent", sector: "Consumer" },
  { symbol: "BEL.NS", name: "Bharat Electronics", sector: "Industrials" },
  { symbol: "HEROMOTOCO.NS", name: "Hero MotoCorp", sector: "Automobiles" },
  { symbol: "TATACONSUM.NS", name: "Tata Consumer Products", sector: "Consumer Staples" },
  { symbol: "ETERNAL.NS", name: "Eternal", sector: "Consumer" },
  { symbol: "JIOFIN.NS", name: "Jio Financial Services", sector: "Financials" },
];

const SENSEX: MarketConstituent[] = [
  { symbol: "RELIANCE.NS", name: "Reliance Industries", sector: "Energy" },
  { symbol: "HDFCBANK.NS", name: "HDFC Bank", sector: "Financials" },
  { symbol: "ICICIBANK.NS", name: "ICICI Bank", sector: "Financials" },
  { symbol: "INFY.NS", name: "Infosys", sector: "Technology" },
  { symbol: "TCS.NS", name: "Tata Consultancy Services", sector: "Technology" },
  { symbol: "BHARTIARTL.NS", name: "Bharti Airtel", sector: "Telecom" },
  { symbol: "LT.NS", name: "Larsen & Toubro", sector: "Industrials" },
  { symbol: "ITC.NS", name: "ITC", sector: "Consumer Staples" },
  { symbol: "SBIN.NS", name: "State Bank of India", sector: "Financials" },
  { symbol: "AXISBANK.NS", name: "Axis Bank", sector: "Financials" },
  { symbol: "KOTAKBANK.NS", name: "Kotak Mahindra Bank", sector: "Financials" },
  { symbol: "HINDUNILVR.NS", name: "Hindustan Unilever", sector: "Consumer Staples" },
  { symbol: "BAJFINANCE.NS", name: "Bajaj Finance", sector: "Financials" },
  { symbol: "MARUTI.NS", name: "Maruti Suzuki", sector: "Automobiles" },
  { symbol: "SUNPHARMA.NS", name: "Sun Pharmaceutical", sector: "Healthcare" },
  { symbol: "TITAN.NS", name: "Titan Company", sector: "Consumer" },
  { symbol: "NTPC.NS", name: "NTPC", sector: "Utilities" },
  { symbol: "ULTRACEMCO.NS", name: "UltraTech Cement", sector: "Materials" },
  { symbol: "TATAMOTORS.NS", name: "Tata Motors", sector: "Automobiles" },
  { symbol: "POWERGRID.NS", name: "Power Grid Corporation", sector: "Utilities" },
  { symbol: "M&M.NS", name: "Mahindra & Mahindra", sector: "Automobiles" },
  { symbol: "ADANIPORTS.NS", name: "Adani Ports & SEZ", sector: "Industrials" },
  { symbol: "BAJAJFINSV.NS", name: "Bajaj Finserv", sector: "Financials" },
  { symbol: "TECHM.NS", name: "Tech Mahindra", sector: "Technology" },
  { symbol: "NESTLEIND.NS", name: "Nestlé India", sector: "Consumer Staples" },
  { symbol: "HCLTECH.NS", name: "HCL Technologies", sector: "Technology" },
  { symbol: "ASIANPAINT.NS", name: "Asian Paints", sector: "Materials" },
  { symbol: "TATASTEEL.NS", name: "Tata Steel", sector: "Materials" },
  { symbol: "ETERNAL.NS", name: "Eternal", sector: "Consumer" },
  { symbol: "TRENT.NS", name: "Trent", sector: "Consumer" },
];

const NIFTYBANK: MarketConstituent[] = [
  { symbol: "HDFCBANK.NS", name: "HDFC Bank", sector: "Financials" },
  { symbol: "ICICIBANK.NS", name: "ICICI Bank", sector: "Financials" },
  { symbol: "SBIN.NS", name: "State Bank of India", sector: "Financials" },
  { symbol: "KOTAKBANK.NS", name: "Kotak Mahindra Bank", sector: "Financials" },
  { symbol: "AXISBANK.NS", name: "Axis Bank", sector: "Financials" },
  { symbol: "INDUSINDBK.NS", name: "IndusInd Bank", sector: "Financials" },
  { symbol: "BANKBARODA.NS", name: "Bank of Baroda", sector: "Financials" },
  { symbol: "PNB.NS", name: "Punjab National Bank", sector: "Financials" },
  { symbol: "FEDERALBNK.NS", name: "Federal Bank", sector: "Financials" },
  { symbol: "IDFCFIRSTB.NS", name: "IDFC First Bank", sector: "Financials" },
  { symbol: "AUBANK.NS", name: "AU Small Finance Bank", sector: "Financials" },
  { symbol: "BANDHANBNK.NS", name: "Bandhan Bank", sector: "Financials" },
];

// The tracked instruments live in code, not in Mongo — values always come
// from the live quote call, so a missing/empty database can't show stale
// figures as if they were fresh.
export const MARKET_INSTRUMENTS: MarketInstrument[] = [
  {
    name: "Nifty 50",
    slug: "nifty-50",
    symbol: "^NSEI",
    kind: "index",
    exchange: "NSE",
    currency: "INR",
    timeZone: "Asia/Kolkata",
    indian: true,
    constituents: NIFTY50,
  },
  {
    name: "Sensex",
    slug: "sensex",
    symbol: "^BSESN",
    kind: "index",
    exchange: "BSE",
    currency: "INR",
    timeZone: "Asia/Kolkata",
    indian: true,
    constituents: SENSEX,
  },
  {
    name: "Nifty Bank",
    slug: "nifty-bank",
    symbol: "^NSEBANK",
    kind: "index",
    exchange: "NSE",
    currency: "INR",
    timeZone: "Asia/Kolkata",
    indian: true,
    constituents: NIFTYBANK,
  },
  {
    name: "S&P 500",
    slug: "s-p-500",
    symbol: "^GSPC",
    kind: "index",
    exchange: "NYSE",
    currency: "USD",
    timeZone: "America/New_York",
  },
  {
    name: "Nasdaq 100",
    slug: "nasdaq-100",
    symbol: "^NDX",
    kind: "index",
    exchange: "Nasdaq",
    currency: "USD",
    timeZone: "America/New_York",
  },
  {
    name: "FTSE 100",
    slug: "ftse-100",
    symbol: "^FTSE",
    kind: "index",
    exchange: "LSE",
    currency: "GBX",
    timeZone: "Europe/London",
  },
  {
    name: "Brent crude",
    slug: "brent-crude",
    symbol: "BZ=F",
    kind: "commodity",
    exchange: "ICE",
    currency: "USD",
    unit: "barrel",
    timeZone: "America/New_York",
  },
  {
    name: "Gold",
    slug: "gold",
    symbol: "GC=F",
    kind: "commodity",
    exchange: "COMEX",
    currency: "USD",
    unit: "troy ounce",
    timeZone: "America/New_York",
  },
  {
    name: "USD/INR",
    slug: "usd-inr",
    symbol: "INR=X",
    kind: "currency",
    exchange: "Forex",
    currency: "INR",
    timeZone: "Asia/Kolkata",
    indian: true,
  },
  {
    name: "EUR/INR",
    slug: "eur-inr",
    symbol: "EURINR=X",
    kind: "currency",
    exchange: "Forex",
    currency: "INR",
    timeZone: "Asia/Kolkata",
    indian: true,
  },
];

export const instrumentBySlug = (slug: string) =>
  MARKET_INSTRUMENTS.find((i) => i.slug === slug);

export const instrumentBySymbol = (symbol: string) =>
  MARKET_INSTRUMENTS.find((i) => i.symbol === symbol);

// Back-compatible lookups used by the header ticker and older call sites.
export const MARKET_SYMBOLS: Record<string, string> = Object.fromEntries(
  MARKET_INSTRUMENTS.map((i) => [i.name, i.symbol]),
);

export const COMMODITIES = new Set(
  MARKET_INSTRUMENTS.filter((i) => i.kind === "commodity").map((i) => i.name),
);

export const MARKET_RANGES = {
  "1D": { range: "1d", interval: "5m" },
  "5D": { range: "5d", interval: "15m" },
  "1M": { range: "1mo", interval: "1d" },
  "3M": { range: "3mo", interval: "1d" },
  "6M": { range: "6mo", interval: "1d" },
  YTD: { range: "ytd", interval: "1d" },
  "1Y": { range: "1y", interval: "1d" },
  "5Y": { range: "5y", interval: "1wk" },
  Max: { range: "max", interval: "1mo" },
} as const;

export type MarketRange = keyof typeof MARKET_RANGES;

export const isMarketRange = (value: string): value is MarketRange =>
  value in MARKET_RANGES;

export const formatAmount = (n: number | null) =>
  n == null ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const INR_CURRENCY_FORMAT = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});
const USD_CURRENCY_FORMAT = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const formatINR = (value: number | null) =>
  value == null ? "—" : INR_CURRENCY_FORMAT.format(value);

export function formatMarketQuoteValue(
  value: number | null,
  kind: MarketKind,
  currency: string,
  convertedToInr = false,
): string {
  if (value == null) return "—";
  if (kind === "index" && !convertedToInr) return formatAmount(value);
  if (currency === "INR") return formatINR(value);
  if (currency === "USD") return USD_CURRENCY_FORMAT.format(value);
  return `${formatAmount(value)} ${currency}`;
}

export type MarketInrRates = {
  USD?: number | null;
  GBP?: number | null;
  EUR?: number | null;
};

export function marketCurrencyToInrRate(
  currency: string,
  rates: MarketInrRates,
): number | null {
  if (currency === "INR") return 1;
  if (currency === "GBX" || currency === "GBp") {
    const gbpRate = rates.GBP;
    return typeof gbpRate === "number" && Number.isFinite(gbpRate) && gbpRate > 0
      ? gbpRate / 100
      : null;
  }
  const rate =
    currency === "USD" ? rates.USD :
    currency === "GBP" ? rates.GBP :
    currency === "EUR" ? rates.EUR :
    null;
  return typeof rate === "number" && Number.isFinite(rate) && rate > 0
    ? rate
    : null;
}

export function marketQuoteForDisplay(
  price: number | null,
  kind: MarketKind,
  sourceCurrency: string,
  rates: MarketInrRates,
): {
  price: number | null;
  currency: string;
  conversionRate: number;
  convertedToInr: boolean;
  value: string;
} {
  const shouldConvert =
    (kind === "index" || kind === "commodity") && sourceCurrency !== "INR";
  const rate = shouldConvert ? marketCurrencyToInrRate(sourceCurrency, rates) : null;
  const convertedToInr = rate != null;
  const conversionRate = rate ?? 1;
  const displayCurrency = convertedToInr ? "INR" : sourceCurrency;
  const displayPrice = price == null ? null : price * conversionRate;
  return {
    price: displayPrice,
    currency: displayCurrency,
    conversionRate,
    convertedToInr,
    value: formatMarketQuoteValue(displayPrice, kind, displayCurrency, convertedToInr),
  };
}

export const formatSigned = (n: number | null) =>
  n == null ? "—" : `${n >= 0 ? "+" : ""}${formatAmount(n)}`;

export const formatPercent = (n: number | null) =>
  n == null ? "—" : `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
export const formatVolume = (n: number | null) => (n ? compact.format(n) : "—");

export const marketSlug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// Plan tiers — paid plans inherit the privileges below them.
export const PAID_PLANS = new Set(["premium", "premium-plus"]);
export const planAtLeast = (plan: string | undefined, need: "premium" | "premium-plus") =>
  need === "premium-plus" ? plan === "premium-plus" : PAID_PLANS.has(plan ?? "");
