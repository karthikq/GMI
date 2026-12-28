import crypto from "node:crypto";
import { Router } from "express";
import { getOrCreateSportsConfig, SPORTS, SportsConfig } from "../models/SportsConfig.js";
import { getLiveScoresWithFallback } from "../services/livescoreAdapter.js";

const DIRECT_BASE_URL = "https://sports.highlightly.net";
const DEFAULT_RAPIDAPI_HOST = "sport-highlights-api.p.rapidapi.com";
const MAX_CACHE_TTL_SECONDS = 7 * 24 * 60 * 60;
const SPORT_BY_ID = new Map(SPORTS.map((sport) => [sport.id, sport]));
const SPORTS_IDS = new Set(SPORT_BY_ID.keys());
const CACHE_TTL_FIELDS = new Set([
  "matchesSeconds",
  "highlightsSeconds",
  "standingsSeconds",
  "staticSeconds",
]);
const DEFAULT_CACHE_TTL = {
  matchesSeconds: 300,
  highlightsSeconds: 900,
  standingsSeconds: 1800,
  staticSeconds: 86400,
};
const CACHE_TTL_BY_RESOURCE = {
  matches: "matchesSeconds",
  highlights: "highlightsSeconds",
  standings: "standingsSeconds",
};
const REQUEST_TIMEOUT_MS = 15_000;

export const sportsCache = new Map();
const router = Router();

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });

function requireAdmin(req, res, next) {
  const secret = process.env.DISCOVERY_INTERNAL_SECRET || process.env.PUSH_INTERNAL_SECRET || "";
  if (!secret) {
    return res.status(503).json({ error: "Sports admin API is not configured." });
  }

  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(String(req.headers.authorization ?? ""));
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return res.status(401).json({ error: "Unauthorized." });
  }
  if (req.headers["x-actor-role"] !== "admin") {
    return res.status(403).json({ error: "Only admins can manage sports settings." });
  }
  next();
}

export function publicConfig(config) {
  return {
    enabled: config.enabled,
    sports: config.sports
      .filter((sport) => sport.enabled)
      .sort((left, right) => left.order - right.order)
      .map((sport) => ({
        id: sport.id,
        label: sport.label,
        enabled: sport.enabled,
        showInNav: sport.showInNav,
        defaultLeagueId: sport.defaultLeagueId,
        order: sport.order,
      })),
  };
}

export function configResponse(config) {
  const provider = config.provider === "direct" ? "direct" : "rapidapi";
  const activeHost = provider === "rapidapi"
    ? (process.env.RAPIDAPI_SPORTS_HOST?.trim() || DEFAULT_RAPIDAPI_HOST)
    : new URL(DIRECT_BASE_URL).host;
  return {
    config: typeof config.toObject === "function" ? config.toObject() : config,
    hasKey: provider === "rapidapi"
      ? Boolean(process.env.RAPIDAPI_SPORTS_KEY?.trim())
      : Boolean(process.env.HIGHLIGHTLY_API_KEY?.trim()),
    activeHost,
    cacheSize: sportsCache.size,
  };
}

function normalizeCacheTTL(input, current) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw badRequest("cacheTTL must be an object.");
  }
  const next = { ...current };
  for (const [field, value] of Object.entries(input)) {
    if (!CACHE_TTL_FIELDS.has(field)) continue;
    if (
      typeof value !== "number" ||
      !Number.isInteger(value) ||
      value < 0 ||
      value > MAX_CACHE_TTL_SECONDS
    ) {
      throw badRequest(`${field} must be a whole number between 0 and ${MAX_CACHE_TTL_SECONDS}.`);
    }
    next[field] = value;
  }
  if (!Object.keys(input).some((field) => CACHE_TTL_FIELDS.has(field))) {
    throw badRequest("cacheTTL must include at least one supported TTL field.");
  }
  return next;
}

export function normalizeSports(input, existingSports) {
  if (!Array.isArray(input) || input.length > SPORTS.length) {
    throw badRequest(`sports must be an array containing at most ${SPORTS.length} known sports.`);
  }

  const currentById = new Map(existingSports.map((sport) => [sport.id, sport]));
  const suppliedById = new Map();
  for (const item of input) {
    if (!item || typeof item !== "object" || Array.isArray(item) || typeof item.id !== "string") {
      throw badRequest("Each sport must be an object with a valid id.");
    }
    if (!SPORTS_IDS.has(item.id) || suppliedById.has(item.id)) {
      throw badRequest(`Unknown or duplicate sport id: ${String(item.id).slice(0, 80)}.`);
    }
    suppliedById.set(item.id, item);
  }

  return SPORTS.map((defaults) => {
    const current = currentById.get(defaults.id) ?? defaults;
    const supplied = suppliedById.get(defaults.id) ?? {};
    const value = {
      id: defaults.id,
      label: current.label ?? defaults.label,
      enabled: current.enabled ?? defaults.enabled,
      showInNav: current.showInNav ?? defaults.showInNav,
      defaultLeagueId: current.defaultLeagueId ?? "",
      order: current.order ?? defaults.order,
    };

    if (supplied.label !== undefined) {
      if (typeof supplied.label !== "string" || !supplied.label.trim() || supplied.label.trim().length > 80) {
        throw badRequest(`Invalid label for ${defaults.id}.`);
      }
      value.label = supplied.label.trim();
    }
    for (const field of ["enabled", "showInNav"]) {
      if (supplied[field] === undefined) continue;
      if (typeof supplied[field] !== "boolean") {
        throw badRequest(`${field} for ${defaults.id} must be a boolean.`);
      }
      value[field] = supplied[field];
    }
    if (supplied.defaultLeagueId !== undefined) {
      if (typeof supplied.defaultLeagueId !== "string" || supplied.defaultLeagueId.length > 100) {
        throw badRequest(`Invalid defaultLeagueId for ${defaults.id}.`);
      }
      value.defaultLeagueId = supplied.defaultLeagueId.trim();
    }
    if (supplied.order !== undefined) {
      if (!Number.isInteger(supplied.order) || supplied.order < 0 || supplied.order > 10_000) {
        throw badRequest(`Invalid order for ${defaults.id}.`);
      }
      value.order = supplied.order;
    }
    return value;
  });
}

export function cacheTTLForPath(config, endpointSegments) {
  const resource = ["highlights", "standings", "matches"]
    .find((candidate) => endpointSegments.some((segment) => segment.toLowerCase() === candidate));
  const field = resource ? CACHE_TTL_BY_RESOURCE[resource] : "staticSeconds";
  const value = config.cacheTTL?.[field];
  return Number.isInteger(value) && value >= 0 ? value : DEFAULT_CACHE_TTL[field];
}

export function buildQuery(query) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query).sort(([left], [right]) => left.localeCompare(right))) {
    const values = Array.isArray(value) ? value : [value];
    for (const item of values) {
      if (typeof item === "string" || typeof item === "number" || typeof item === "boolean") {
        params.append(key, String(item));
      }
    }
  }
  return params;
}

function recordStat(field) {
  void SportsConfig.updateOne({ key: "default" }, { $inc: { [`stats.${field}`]: 1 } })
    .catch((error) => console.error(`[sports] Could not update ${field} statistic:`, error));
}

function persistQuota(response) {
  const limit = Number(response.headers.get("x-ratelimit-requests-limit"));
  const remaining = Number(response.headers.get("x-ratelimit-requests-remaining"));
  const update = {};
  if (Number.isInteger(limit) && limit >= 0) update["quota.limit"] = limit;
  if (Number.isInteger(remaining) && remaining >= 0) update["quota.remaining"] = remaining;
  if (!Object.keys(update).length) return;
  update["quota.lastUpdated"] = new Date();
  void SportsConfig.updateOne({ key: "default" }, { $set: update })
    .catch((error) => console.error("[sports] Could not persist provider quota:", error));
}

router.get("/config/public", async (_req, res) => {
  const config = await getOrCreateSportsConfig();
  res.json(publicConfig(config));
});

router.use("/admin", requireAdmin);

router.get("/admin/config", async (_req, res) => {
  const config = await getOrCreateSportsConfig();
  res.json(configResponse(config));
});

router.put("/admin/config", async (req, res) => {
  const config = await getOrCreateSportsConfig();
  const input = req.body ?? {};
  const update = {};

  if (input.enabled !== undefined) {
    if (typeof input.enabled !== "boolean") throw badRequest("enabled must be a boolean.");
    update.enabled = input.enabled;
  }
  if (input.provider !== undefined) {
    if (!["direct", "rapidapi"].includes(input.provider)) {
      throw badRequest("provider must be direct or rapidapi.");
    }
    update.provider = input.provider;
  }
  if (input.cacheTTL !== undefined) update.cacheTTL = normalizeCacheTTL(input.cacheTTL, { ...config.cacheTTL });
  if (input.sports !== undefined) update.sports = normalizeSports(input.sports, config.sports);
  if (!Object.keys(update).length) throw badRequest("Choose a sports setting to update.");

  const updated = await SportsConfig.findOneAndUpdate(
    { key: "default" },
    { $set: update },
    { returnDocument: "after", runValidators: true },
  );
  res.json(configResponse(updated));
});

router.post("/admin/cache/clear", (req, res) => {
  const sport = req.body?.sport;
  if (sport !== undefined && (typeof sport !== "string" || !SPORTS_IDS.has(sport))) {
    return res.status(400).json({ error: "Choose a supported sport to clear its cache." });
  }

  let cleared = 0;
  for (const key of sportsCache.keys()) {
    if (sport === undefined || key.startsWith(`${sport}|`)) {
      sportsCache.delete(key);
      cleared += 1;
    }
  }
  res.json({ ok: true, cleared, cacheSize: sportsCache.size });
});

router.get("/:sport/*endpoint", async (req, res) => {
  const sport = req.params.sport;
  if (!SPORTS_IDS.has(sport)) return res.status(404).json({ error: "Unknown sport." });

  const config = await getOrCreateSportsConfig();
  const configuredSport = config.sports.find((item) => item.id === sport);
  if (!config.enabled || !configuredSport?.enabled) {
    return res.status(403).json({ error: "Sport disabled by admin" });
  }

  const endpointValue = req.params.endpoint;
  const endpointSegments = (Array.isArray(endpointValue) ? endpointValue : [endpointValue])
    .filter(Boolean)
    .map((segment) => String(segment));
  if (endpointSegments.some((segment) => segment === "." || segment === ".." || !/^[\w.~+-]+$/.test(segment))) {
    return res.status(400).json({ error: "Invalid sports endpoint." });
  }

  const provider = config.provider === "direct" ? "direct" : "rapidapi";
  const rapidApiHost = process.env.RAPIDAPI_SPORTS_HOST?.trim() || DEFAULT_RAPIDAPI_HOST;
  const baseUrl = provider === "rapidapi" ? `https://${rapidApiHost}` : DIRECT_BASE_URL;
  const bypassCache = req.query.refresh === "1";
  const upstreamQuery = { ...req.query };
  delete upstreamQuery.refresh;
  const query = buildQuery(upstreamQuery);
  const path = [sport, ...endpointSegments].map(encodeURIComponent).join("/");
  const url = new URL(`/${path}`, baseUrl);
  url.search = query.toString();
  const liveStatus = String(req.query.status ?? req.query.state ?? "").toLowerCase();
  const isLiveScoreRequest =
    endpointSegments.some((segment) => segment.toLowerCase() === "matches") &&
    (liveStatus === "live" || req.query.live === "true");

  const cacheKey = `${sport}|${provider}|${path}|${query.toString()}`;
  const ttlMilliseconds = cacheTTLForPath(config, endpointSegments) * 1000;
  const cached = sportsCache.get(cacheKey);
  if (isLiveScoreRequest) {
    try {
      const liveScores = await getLiveScoresWithFallback(
        sport,
        async () => {
          const apiKey = provider === "rapidapi"
            ? process.env.RAPIDAPI_SPORTS_KEY?.trim()
            : process.env.HIGHLIGHTLY_API_KEY?.trim();
          if (!apiKey) throw new Error("The selected sports provider API key is not configured.");
          recordStat("apiCalls");
          const response = await fetch(url, {
            method: "GET",
            headers: {
              accept: "application/json",
              "x-rapidapi-key": apiKey,
              ...(provider === "rapidapi" ? { "x-rapidapi-host": rapidApiHost } : {}),
            },
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          });
          persistQuota(response);
          return response;
        },
        { bypassCache },
      );
      if (liveScores.cached) recordStat("cacheHits");
      res.set("X-Cache", liveScores.cached ? "HIT" : "MISS");
      return res.json(liveScores);
    } catch (error) {
      const upstreamStatus = Number(error?.status ?? error?.statusCode);
      const status = Number.isInteger(upstreamStatus) && upstreamStatus >= 400 && upstreamStatus < 500
        ? upstreamStatus
        : 502;
      const message = status === 401
        ? "Sports provider rejected the API key."
        : status === 403
          ? "Sports provider denied this request."
          : status === 429
            ? "Sports provider rate limit reached."
            : "Sports provider rejected the request.";
      return res.status(status).json({
        error: message,
        ...(upstreamStatus ? { upstreamStatus } : {}),
      });
    }
  }

  if (!bypassCache && cached && ttlMilliseconds > 0 && Date.now() - cached.timestamp < ttlMilliseconds) {
    recordStat("cacheHits");
    res.set("X-Cache", "HIT");
    return res.json(cached.data);
  }

  const apiKey = provider === "rapidapi"
    ? process.env.RAPIDAPI_SPORTS_KEY?.trim()
    : process.env.HIGHLIGHTLY_API_KEY?.trim();
  if (!apiKey) return res.status(503).json({ error: "The selected sports provider API key is not configured." });

  const headers = {
    accept: "application/json",
    "x-rapidapi-key": apiKey,
  };
  if (provider === "rapidapi") headers["x-rapidapi-host"] = rapidApiHost;
  recordStat("apiCalls");

  let response;
  try {
    response = await fetch(url, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    const timedOut = error?.name === "TimeoutError" || error?.name === "AbortError";
    return res.status(timedOut ? 504 : 502).json({
      error: timedOut ? "Sports provider timed out." : "Sports provider could not be reached.",
    });
  }

  persistQuota(response);
  if (!response.ok) {
    const status = response.status >= 500 ? 502 : response.status;
    const message = response.status === 401
      ? "Sports provider rejected the API key."
      : response.status === 403
        ? "Sports provider denied this request."
        : response.status === 429
          ? "Sports provider rate limit reached."
          : response.status >= 500
            ? "Sports provider is temporarily unavailable."
            : "Sports provider rejected the request.";
    return res.status(status).json({ error: message, upstreamStatus: response.status });
  }

  let data;
  try {
    data = JSON.parse(await response.text());
  } catch {
    return res.status(502).json({ error: "Sports provider returned invalid JSON." });
  }

  if (ttlMilliseconds > 0) {
    sportsCache.set(cacheKey, { data, timestamp: Date.now() });
  }
  res.set("X-Cache", "MISS");
  return res.json(data);
});

export default router;
