export const HIGHLIGHTLY_SPORTS = [
  { id: "cricket", label: "Cricket" },
  { id: "football", label: "Football" },
  { id: "basketball", label: "Basketball" },
  { id: "nba", label: "NBA" },
  { id: "american-football", label: "American Football" },
  { id: "hockey", label: "Hockey" },
  { id: "nhl", label: "NHL" },
  { id: "baseball", label: "Baseball" },
  { id: "rugby", label: "Rugby" },
  { id: "volleyball", label: "Volleyball" },
  { id: "handball", label: "Handball" },
] as const;

export type HighlightlySport = (typeof HIGHLIGHTLY_SPORTS)[number]["id"];
export type SportsProvider = "direct" | "rapidapi";
export type SportsCacheTTL = {
  matchesSeconds: number;
  highlightsSeconds: number;
  standingsSeconds: number;
  staticSeconds: number;
};

export type SportsConfigItem = {
  id: HighlightlySport;
  label: string;
  enabled: boolean;
  showInNav: boolean;
  defaultLeagueId: string;
  order: number;
};

export type SportsApiConfig = {
  enabled: boolean;
  provider: SportsProvider;
  cacheTTL: SportsCacheTTL;
  sports: SportsConfigItem[];
  quota: { limit: number; remaining: number; lastUpdated: string | null };
  stats: { cacheHits: number; apiCalls: number };
};

export type SportsAdminSnapshot = {
  config: SportsApiConfig;
  hasKey: boolean;
  activeHost: string;
  cacheSize: number;
};

export type SportsPublicConfig = {
  enabled: boolean;
  sports: SportsConfigItem[];
};

export type SportDataResult<T> = {
  ok: boolean;
  status: number;
  cache: "HIT" | "MISS" | null;
  responseTimeMs: number;
  data: T;
};

export type SportQueryParams =
  | URLSearchParams
  | Record<string, string | number | boolean | null | undefined | Array<string | number | boolean>>;

function queryString(params?: SportQueryParams) {
  if (!params) return "";
  const search = params instanceof URLSearchParams ? new URLSearchParams(params) : new URLSearchParams();
  if (!(params instanceof URLSearchParams)) {
    for (const [key, value] of Object.entries(params)) {
      if (value === null || value === undefined) continue;
      for (const item of Array.isArray(value) ? value : [value]) search.append(key, String(item));
    }
  }
  const serialized = search.toString();
  return serialized ? `?${serialized}` : "";
}

export async function fetchPublicSportsConfig(signal?: AbortSignal): Promise<SportsPublicConfig> {
  const baseUrl = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/+$/, "");
  const response = await fetch(`${baseUrl}/api/sports/config/public`, {
    headers: { accept: "application/json" },
    cache: "no-store",
    signal,
  });
  const payload = await response.json() as SportsPublicConfig & { error?: string };
  if (!response.ok) throw new Error(payload.error || `Sports configuration request failed (${response.status}).`);
  return payload;
}

export async function fetchSportData<T = unknown>(
  sport: HighlightlySport,
  endpoint: string,
  params?: SportQueryParams,
  options: { signal?: AbortSignal } = {},
): Promise<SportDataResult<T>> {
  const segments = endpoint.trim().split("/").filter(Boolean);
  if (
    !segments.length ||
    segments.some((segment) => segment === "." || segment === ".." || !/^[\w.~+-]+$/.test(segment))
  ) {
    throw new Error("Enter a valid sports API endpoint.");
  }

  const baseUrl = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/+$/, "");
  const path = [sport, ...segments].map(encodeURIComponent).join("/");
  const startedAt = performance.now();
  const response = await fetch(`${baseUrl}/api/sports/${path}${queryString(params)}`, {
    headers: { accept: "application/json" },
    cache: "no-store",
    signal: options.signal,
  });
  const data = await response.json() as T;
  const responseTimeMs = Math.round(performance.now() - startedAt);

  return {
    ok: response.ok,
    status: response.status,
    cache: response.headers.get("x-cache")?.toUpperCase() === "HIT"
      ? "HIT"
      : response.headers.get("x-cache")?.toUpperCase() === "MISS"
        ? "MISS"
        : null,
    responseTimeMs,
    data,
  };
}
