const CACHE_TTL_MS = 60 * 1000;
const DEFAULT_HOST = "free-livescore-api.p.rapidapi.com";
const cache = new Map();

function record(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}

function text(...values) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return "";
}

function first(...values) {
  return values.find((value) => value !== null && value !== undefined && value !== "");
}

function rows(payload) {
  if (Array.isArray(payload)) return payload;
  const root = record(payload);
  if (!root) return [];
  for (const key of ["matches", "data", "results", "response", "events", "items", "livescore"]) {
    if (Array.isArray(root[key])) return root[key];
    if (record(root[key])) {
      const nested = rows(root[key]);
      if (nested.length) return nested;
    }
  }
  return root.id !== undefined || root.matchId !== undefined || root.match_id !== undefined
    ? [root]
    : [];
}

function normalizeTeam(value, fallback, sport, side, index) {
  const team = record(value);
  const name = text(
    team?.name,
    team?.teamName,
    team?.team_name,
    team?.fullName,
    team?.full_name,
    team?.title,
    value,
    fallback,
  );
  return {
    id: text(team?.id, team?.teamId, team?.team_id) || `${sport}-${side}-${index}`,
    name,
    shortName: text(team?.shortName, team?.short_name, team?.code, team?.abbreviation) || name,
    ...(text(team?.logo, team?.image, team?.badge, team?.teamLogo) ? {
      logo: text(team?.logo, team?.image, team?.badge, team?.teamLogo),
    } : {}),
  };
}

function teamValue(match, side, index) {
  const teams = record(match.teams);
  const list = Array.isArray(match.teams) ? match.teams : [];
  return first(
    match[`${side}Team`],
    match[`${side}_team`],
    match[`${side}TeamName`],
    match[`${side}_team_name`],
    teams?.[side],
    list[index],
    index === 0 ? match.localteam : match.visitorteam,
    index === 0 ? match.team1 : match.team2,
  );
}

function scoreValue(match, team, side, index) {
  const scores = Array.isArray(match.scores) ? match.scores : [];
  const scoreGroup = record(match.score);
  const value = first(
    match[`${side}Score`],
    match[`${side}_score`],
    record(scoreGroup)?.[side],
    record(team)?.score,
    scores[index],
  );
  if (typeof value === "string" || typeof value === "number") return value;
  const score = record(value);
  if (!score) return "";
  const normalized = {};
  for (const key of ["runs", "wickets", "overs", "goals", "points", "score", "value", "penalties", "aggregate"]) {
    if (typeof score[key] === "string" || typeof score[key] === "number") normalized[key] = score[key];
  }
  return normalized;
}

function normalizeStartTime(value) {
  const raw = text(value);
  if (!raw) return "";
  const parsed = new Date(typeof value === "number" && value < 1_000_000_000_000 ? value * 1000 : raw);
  return Number.isNaN(parsed.getTime()) ? raw : parsed.toISOString();
}

function normalizeFallbackMatch(value, sport, index) {
  const match = record(value);
  if (!match) return null;
  const homeValue = teamValue(match, "home", 0);
  const awayValue = teamValue(match, "away", 1);
  const homeTeam = normalizeTeam(homeValue, "Home", sport, "home", index);
  const awayTeam = normalizeTeam(awayValue, "Away", sport, "away", index);
  const rawLeague = first(match.league, match.competition, match.tournament, match.leagueName, match.league_name);
  const leagueRecord = record(rawLeague);
  const leagueName = text(leagueRecord?.name, leagueRecord?.title, rawLeague) || "Football";
  const statusValue = record(match.status);
  const status = text(
    statusValue?.description,
    statusValue?.name,
    statusValue?.shortName,
    statusValue?.code,
    match.status,
    match.state,
    match.matchStatus,
  ) || "LIVE";
  const startTime = normalizeStartTime(first(
    match.startTime,
    match.start_time,
    match.dateTime,
    match.date_time,
    match.date,
    match.timestamp,
  ));
  const id = text(match.id, match.matchId, match.match_id, match.fixtureId, match.eventId) ||
    `${sport}-${startTime || "live"}-${index}`;

  return {
    id,
    sport,
    league: {
      id: text(leagueRecord?.id, leagueRecord?.leagueId, leagueRecord?.league_id),
      name: leagueName,
      ...(text(leagueRecord?.logo, leagueRecord?.image, leagueRecord?.badge) ? {
        logo: text(leagueRecord?.logo, leagueRecord?.image, leagueRecord?.badge),
      } : {}),
    },
    status,
    homeTeam,
    awayTeam,
    homeScore: scoreValue(match, homeValue, "home", 0),
    awayScore: scoreValue(match, awayValue, "away", 1),
    startTime,
    provider: "free-livescore-api",
  };
}

function normalizeFallbackMatches(payload, sport) {
  return rows(payload)
    .map((item, index) => normalizeFallbackMatch(item, sport, index))
    .filter(Boolean);
}

function failureStatus(error) {
  const status = Number(error?.status ?? error?.statusCode);
  return Number.isInteger(status) ? status : 0;
}

function shouldFallbackForStatus(status) {
  return status === 403 || status === 429 || status >= 500;
}

async function highlightlyPayload(result) {
  if (result && typeof result === "object" && typeof result.ok === "boolean" && Number.isInteger(result.status)) {
    if (!result.ok) {
      const error = new Error("Highlightly request failed.");
      error.status = result.status;
      throw error;
    }
    if (typeof result.json === "function") return result.json();
    if ("data" in result) return result.data;
    if ("payload" in result) return result.payload;
  }
  return result;
}

function fallbackSourceName(source) {
  return source === "highlightly" ? "highlightly-stale" : "free-livescore-api-stale";
}

async function fetchFallback(sport) {
  const apiKey = process.env.RAPIDAPI_KEY?.trim();
  if (!apiKey) throw new Error("RapidAPI live-score key is not configured.");
  const host = process.env.RAPIDAPI_LIVESCORE_HOST?.trim() || DEFAULT_HOST;
  const url = new URL(`https://${host}/livescore`);
  url.searchParams.set("sportname", sport);
  const response = await fetch(url, {
    headers: {
      accept: "application/json",
      "X-RapidAPI-Key": apiKey,
      "X-RapidAPI-Host": host,
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Free LiveScore API returned ${response.status}.`);
  return response.json();
}

export function clearLiveScoreCache() {
  cache.clear();
}

export async function getLiveScoresWithFallback(sport, fetchHighlightlyFn, { bypassCache = false } = {}) {
  const cached = cache.get(sport);
  if (!bypassCache && cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return { source: cached.source, cached: true, matches: cached.matches };
  }

  try {
    const payload = await highlightlyPayload(await fetchHighlightlyFn());
    const matches = rows(payload);
    const result = { source: "highlightly", cached: false, matches };
    cache.set(sport, { ...result, timestamp: Date.now() });
    return result;
  } catch (highlightlyError) {
    const status = failureStatus(highlightlyError);
    if (status && !shouldFallbackForStatus(status)) throw highlightlyError;
  }

  try {
    const payload = await fetchFallback(sport);
    const matches = normalizeFallbackMatches(payload, sport);
    const result = { source: "free-livescore-api", cached: false, matches };
    cache.set(sport, { ...result, timestamp: Date.now() });
    return result;
  } catch {
    const stale = cache.get(sport);
    if (stale) {
      return {
        source: fallbackSourceName(stale.source),
        cached: true,
        matches: stale.matches,
      };
    }
    return { source: "none", cached: false, matches: [] };
  }
}
