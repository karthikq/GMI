import { HIGHLIGHTLY_SPORTS, type HighlightlySport } from "./sportsApi.ts";

export type HighlightlyMatchCard = {
  id: string;
  sport: HighlightlySport;
  competition: string;
  homeName: string;
  homeCode: string;
  homeLogo?: string;
  homeScore: string;
  awayName: string;
  awayCode: string;
  awayLogo?: string;
  awayScore: string;
  status: string;
  state: "live" | "upcoming" | "completed";
  scheduledAt: string | null;
};

type JsonRecord = Record<string, unknown>;

function record(value: unknown): JsonRecord | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : null;
}

function text(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return "";
}

function nestedText(value: unknown, ...keys: string[]): string {
  const object = record(value);
  if (!object) return text(value);
  return text(...keys.map((key) => object[key]));
}

function first(...values: unknown[]) {
  return values.find((value) => value !== null && value !== undefined && value !== "");
}

function url(value: unknown): string | undefined {
  const candidate = text(value);
  return /^https?:\/\//i.test(candidate) ? candidate : undefined;
}

function matchDate(match: JsonRecord): string | null {
  const source = first(match.date, match.dateTime, match.date_time, match.startTime, match.start_time, match.kickoffTime, match.scheduledAt, match.timestamp);
  const value = record(source) ? first(record(source)?.utc, record(source)?.date, record(source)?.timestamp) : source;
  if (value === undefined || value === null) return null;
  const date = new Date(typeof value === "number" && value < 1_000_000_000_000 ? value * 1000 : value as string | number);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function teamsOf(match: JsonRecord): [JsonRecord, JsonRecord] {
  const group = record(match.teams);
  const list = Array.isArray(match.teams)
    ? match.teams.map((team) => record(team) ?? (typeof team === "string" ? { name: team } : null))
      .filter((team): team is JsonRecord => Boolean(team))
    : Array.isArray(match.participants)
      ? match.participants.map((team) => record(team) ?? (typeof team === "string" ? { name: team } : null))
        .filter((team): team is JsonRecord => Boolean(team))
      : [];
  const home = record(first(match.homeTeam, match.home_team, group?.home, list[0]));
  const away = record(first(match.awayTeam, match.away_team, group?.away, list[1]));
  return [home ?? {}, away ?? {}];
}

function scoreText(value: unknown): string {
  const score = record(value);
  if (!score) return text(value) || "—";

  const runs = text(score.runs, score.r, score.points, score.goals, score.total, score.current, score.value, score.score);
  if (!runs) return "—";
  const wickets = text(score.wickets, score.w, score.outs);
  const overs = text(score.overs, score.over, score.o);
  const hasRuns = score.runs !== undefined || score.r !== undefined;
  const result = hasRuns && wickets ? `${runs}/${wickets}` : runs;
  return overs ? `${result} (${overs} ov)` : result;
}

function sideScore(match: JsonRecord, team: JsonRecord, index: number): string {
  const scoreGroup = record(match.score);
  const scores = Array.isArray(match.scores)
    ? match.scores
    : Array.isArray(match.score)
      ? match.score
      : [];
  const key = index === 0 ? "home" : "away";
  const candidate = first(
    match[`${key}Score`],
    match[`${key}_score`],
    scoreGroup?.[key],
    team.score,
    team.currentScore,
    scores[index],
  );
  return scoreText(candidate);
}

function statusOf(match: JsonRecord, sport: HighlightlySport, scheduledAt: string | null) {
  const status = record(match.status);
  const state = record(match.state);
  const raw = text(
    match.statusText,
    status?.description,
    status?.longName,
    status?.shortName,
    status?.name,
    status?.code,
    state?.description,
    state?.name,
    state?.code,
    match.status,
    match.state,
  );
  const value = raw.toLowerCase().replace(/[_-]+/g, " ");

  if (/\bstumps?\b/.test(value)) return { status: "STUMPS", state: "live" as const };
  if (/\blunch\b/.test(value)) return { status: "LUNCH", state: "live" as const };
  if (/\btea\b/.test(value)) return { status: "TEA", state: "live" as const };
  if (/\blive\b|in play|in progress|first half|second half|\b1h\b|\b2h\b|\bht\b|innings/.test(value)) {
    return { status: "LIVE", state: "live" as const };
  }
  if (/\bupcoming\b|scheduled|not started|fixture|pre game|\bns\b/.test(value)) {
    return { status: "UPCOMING", state: "upcoming" as const };
  }
  if (/\bft\b|full time|finished|completed|\bfinal\b|ended|result/.test(value)) {
    const status = /\bft\b|full time/.test(value) || sport === "football" ? "FT" : "FINAL";
    return { status, state: "completed" as const };
  }
  if (scheduledAt && Date.parse(scheduledAt) < Date.now()) {
    return { status: sport === "football" ? "FT" : "FINAL", state: "completed" as const };
  }
  return { status: "UPCOMING", state: "upcoming" as const };
}

function rows(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  const root = record(payload);
  if (!root) return [];
  for (const key of ["data", "matches", "results", "response", "events", "items"]) {
    if (Array.isArray(root[key])) return root[key] as unknown[];
  }
  for (const key of ["data", "match", "result", "event"]) {
    const nested = record(root[key]);
    if (nested) {
      const result = rows(nested);
      if (result.length) return result;
    }
  }
  return root.id !== undefined || root.matchId !== undefined || root.fixtureId !== undefined ? [root] : [];
}

export function normalizeHighlightlyMatches(payload: unknown, sport: HighlightlySport): HighlightlyMatchCard[] {
  if (!(HIGHLIGHTLY_SPORTS as readonly { id: string }[]).some((item) => item.id === sport)) return [];

  return rows(payload).flatMap((item): HighlightlyMatchCard[] => {
    const match = record(item);
    if (!match) return [];
    const id = text(match.id, match.matchId, match.match_id, match.fixtureId, match.eventId);
    if (!id) return [];
    const [home, away] = teamsOf(match);
    const homeName = nestedText(home, "name", "fullName", "title") || text(match.homeTeamName, match.home_name, "Home");
    const awayName = nestedText(away, "name", "fullName", "title") || text(match.awayTeamName, match.away_name, "Away");
    const scheduledAt = matchDate(match);
    const { status, state } = statusOf(match, sport, scheduledAt);
    const league = first(match.league, match.series, match.competition, match.tournament, match.competitionName, match.seriesName);

    return [{
      id,
      sport,
      competition: nestedText(league, "shortName", "abbreviation", "code", "name", "title") || "Sports",
      homeName,
      homeCode: nestedText(home, "shortName", "short_name", "code", "abbreviation", "abbr") || homeName.slice(0, 3).toUpperCase(),
      ...(url(first(home.logo, home.image, home.crest, home.logoUrl)) ? { homeLogo: url(first(home.logo, home.image, home.crest, home.logoUrl)) } : {}),
      homeScore: sideScore(match, home, 0),
      awayName,
      awayCode: nestedText(away, "shortName", "short_name", "code", "abbreviation", "abbr") || awayName.slice(0, 3).toUpperCase(),
      ...(url(first(away.logo, away.image, away.crest, away.logoUrl)) ? { awayLogo: url(first(away.logo, away.image, away.crest, away.logoUrl)) } : {}),
      awayScore: sideScore(match, away, 1),
      status,
      state,
      scheduledAt,
    }];
  });
}

export function todayInIST() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function formatMatchTimeIST(value: string | null) {
  if (!value) return "Time TBC";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
