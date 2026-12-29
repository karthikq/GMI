import { HIGHLIGHTLY_SPORTS, type HighlightlySport } from "./sportsApi.ts";

export type HighlightlyMatchCard = {
  id: string;
  sport: HighlightlySport;
  competitionId: string;
  competition: string;
  competitionLogo?: string;
  homeTeamId: string;
  homeName: string;
  homeCode: string;
  homeLogo?: string;
  homeScore: string;
  awayTeamId: string;
  awayName: string;
  awayCode: string;
  awayLogo?: string;
  awayScore: string;
  status: string;
  statusDetail?: string;
  venue?: string;
  state: "live" | "upcoming" | "completed";
  scheduledAt: string | null;
};

export type HighlightlyPlayer = {
  id: string;
  name: string;
  position: string;
  number: string;
  image?: string;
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

function isPlaceholderScore(value: string) {
  return /^[\p{Dash_Punctuation}\u2212]+(?:\s*\/\s*[\p{Dash_Punctuation}\u2212]+)?(?:\s*\([^)]*\))?$/u.test(value.trim());
}

function url(value: unknown): string | undefined {
  const candidate = text(value);
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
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
  if (!score) {
    const raw = text(value);
    return isPlaceholderScore(raw) ? "" : raw;
  }

  const runs = text(
    score.runs,
    score.totalRuns,
    score.r,
    score.points,
    score.goals,
    score.total,
    score.current,
    score.value,
    score.scoreText,
    score.score_text,
  );
  if (!runs || isPlaceholderScore(runs)) {
    const nested = first(score.score, score.currentScore, score.current_score, score.result, score.value);
    return nested === undefined ? "" : scoreText(nested);
  }
  const wickets = text(score.wickets, score.w, score.outs);
  const overs = text(score.overs, score.over, score.o);
  const penalties = text(score.penalties, score.penalty, score.penaltyScore, score.penalty_score);
  const aggregate = text(score.aggregate, score.aggregateScore, score.aggregate_score);
  const hasRuns = score.runs !== undefined || score.r !== undefined;
  const result = hasRuns && wickets ? `${runs}/${wickets}` : runs;
  return [
    overs ? `${result} (${overs} ov)` : result,
    penalties ? `Pens ${penalties}` : "",
    aggregate ? `Agg ${aggregate}` : "",
  ].filter(Boolean).join(" · ");
}

function sideScore(match: JsonRecord, team: JsonRecord, index: number): string {
  const scoreGroup = record(match.score);
  const scoresGroup = record(match.scores);
  const resultGroup = record(match.result);
  const stateTeams = record(record(match.state)?.teams);
  const stateTeam = record(stateTeams?.[index === 0 ? "home" : "away"]);
  const liveScoreGroup = record(first(match.currentScore, match.current_score, match.liveScore, match.live_score));
  const scoreboard = record(match.scoreboard);
  const scores = Array.isArray(match.scores)
    ? match.scores
    : Array.isArray(match.score)
      ? match.score
      : [];
  const key = index === 0 ? "home" : "away";
  const teamId = text(team.id, team.teamId, team.team_id);
  const teamName = nestedText(team, "name", "fullName", "title").toLowerCase();
  const keyedScore = scores.find((value) => {
    const entry = record(value);
    if (!entry) return false;
    const scoreTeam = record(first(entry.team, entry.participant));
    const entryTeamId = text(
      entry.teamId,
      entry.team_id,
      entry.participantId,
      entry.participant_id,
      scoreTeam?.id,
    );
    const entryTeamName = nestedText(scoreTeam, "name", "shortName", "code") ||
      text(entry.teamName, entry.team_name, entry.participantName);
    const entrySide = text(entry.side, entry.location, entry.participant).toLowerCase();
    return Boolean(
      (teamId && entryTeamId === teamId) ||
      (teamName && entryTeamName.toLowerCase() === teamName) ||
      entrySide === key,
    );
  });
  const keyedScoreRecord = record(keyedScore);
  const positionalScoreRecord = record(scores[index]);
  const sideRecord = record(match[key]);
  const candidate = first(
    match[`${key}Score`],
    match[`${key}_score`],
    match[`${key}TeamScore`],
    match[`${key}_team_score`],
    scoreGroup?.[key],
    scoreGroup?.[`${key}Score`],
    scoreGroup?.[`${key}_score`],
    scoreGroup?.[`${key}Team`],
    scoreGroup?.[`${key}TeamScore`],
    scoresGroup?.[key],
    scoresGroup?.[`${key}Score`],
    scoresGroup?.[`${key}_score`],
    resultGroup?.[key],
    resultGroup?.[`${key}Score`],
    stateTeam?.score,
    liveScoreGroup?.[key],
    scoreboard?.[key],
    scoreboard?.[`${key}Team`],
    positionalScoreRecord?.[key],
    positionalScoreRecord?.[`${key}Score`],
    sideRecord?.score,
    sideRecord?.currentScore,
    sideRecord?.current_score,
    sideRecord?.goals,
    keyedScoreRecord?.score,
    keyedScoreRecord?.value,
    keyedScore,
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
  const isFuture = Boolean(scheduledAt && Date.parse(scheduledAt) > Date.now());
  const minute = text(
    match.minute,
    match.elapsed,
    status?.elapsed,
    status?.minute,
    state?.minute,
  );
  const period = text(
    status?.period,
    status?.periodName,
    state?.period,
  );
  const statusDetail = [
    minute ? (/^\d+$/.test(minute) ? `${minute}'` : minute) : "",
    period,
  ].filter(Boolean).join(" · ") || undefined;

  if (/\bstumps?\b/.test(value)) return { status: "STUMPS", state: "live" as const, statusDetail };
  if (/\blunch\b/.test(value)) return { status: "LUNCH", state: "live" as const, statusDetail };
  if (/\btea\b/.test(value)) return { status: "TEA", state: "live" as const, statusDetail };
  if (/\blive\b|in play|in progress|first half|second half|\b1h\b|\b2h\b|\bht\b|innings/.test(value)) {
    return { status: "LIVE", state: "live" as const, statusDetail };
  }
  if (/\bupcoming\b|scheduled|not started|fixture|pre game|\bns\b/.test(value)) {
    return isFuture
      ? { status: "UPCOMING", state: "upcoming" as const, statusDetail: undefined }
      : { status: "TBC", state: "upcoming" as const, statusDetail: undefined };
  }
  if (/\bft\b|full time|finished|completed|\bfinal\b|ended|result/.test(value)) {
    const status = /\bft\b|full time/.test(value) || sport === "football" ? "FT" : "FINAL";
    return { status, state: "completed" as const, statusDetail: undefined };
  }
  return isFuture
    ? { status: "UPCOMING", state: "upcoming" as const, statusDetail: undefined }
    : { status: "TBC", state: "upcoming" as const, statusDetail: undefined };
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

function playerRows(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  const root = record(payload);
  if (!root) return [];
  for (const key of ["players", "squad", "roster", "data", "results", "response", "items"]) {
    const value = root[key];
    if (Array.isArray(value)) return value;
    if (record(value)) {
      const nested = playerRows(value);
      if (nested.length) return nested;
    }
  }
  return root.id !== undefined || root.playerId !== undefined ? [root] : [];
}

export function normalizeHighlightlyPlayers(payload: unknown): HighlightlyPlayer[] {
  return playerRows(payload).flatMap((item, index): HighlightlyPlayer[] => {
    const player = record(item);
    if (!player) return [];
    const name = nestedText(player, "name", "fullName", "full_name", "playerName", "displayName");
    if (!name) return [];
    const position = nestedText(player.position, "name", "shortName") ||
      text(player.positionName, player.position_name, player.role);
    const number = text(player.number, player.shirtNumber, player.shirt_number, player.jerseyNumber, player.jersey_number);
    const image = url(first(player.photo, player.image, player.headshot, player.picture, player.imageUrl, player.image_url));
    return [{
      id: text(player.id, player.playerId, player.player_id) || `${name}:${index}`,
      name,
      position,
      number,
      ...(image ? { image } : {}),
    }];
  });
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
    const homeTeamId = text(home.id, home.teamId, home.team_id, match.homeTeamId, match.home_team_id);
    const awayTeamId = text(away.id, away.teamId, away.team_id, match.awayTeamId, match.away_team_id);
    const scheduledAt = matchDate(match);
    const { status, state, statusDetail } = statusOf(match, sport, scheduledAt);
    const leagueCandidates = [match.league, match.series, match.competition, match.tournament];
    const league = leagueCandidates.find((candidate) => record(candidate)) ??
      first(...leagueCandidates, match.competitionName, match.seriesName);
    const leagueRecord = record(league);
    const competitionId = text(
      leagueRecord?.id,
      leagueRecord?.leagueId,
      leagueRecord?.league_id,
      match.leagueId,
      match.league_id,
      match.seriesId,
      match.series_id,
      match.competitionId,
    );
    const competitionLogo = url(first(
      leagueRecord?.logo,
      leagueRecord?.logoUrl,
      leagueRecord?.logo_url,
      leagueRecord?.image,
      leagueRecord?.imageUrl,
      leagueRecord?.image_url,
      leagueRecord?.crest,
      leagueRecord?.badge,
      leagueRecord?.emblem,
      match.leagueLogo,
      match.league_logo,
      match.seriesLogo,
      match.series_logo,
    ));
    const competition = nestedText(match.league, "name", "title", "shortName", "abbreviation", "code") ||
      nestedText(league, "name", "title", "shortName", "abbreviation", "code") ||
      text(match.leagueName, match.league_name, match.seriesName, match.series_name, match.competitionName);

    return [{
      id,
      sport,
      competitionId,
      competition: competition || "Sports",
      ...(competitionLogo ? { competitionLogo } : {}),
      homeTeamId,
      homeName,
      homeCode: nestedText(home, "shortName", "code", "short_name") || homeName.slice(0, 3).toUpperCase(),
      ...(url(first(home.logo, home.logoUrl, home.logo_url, home.image, home.imageUrl, home.image_url, home.crest, home.crestUrl)) ? { homeLogo: url(first(home.logo, home.logoUrl, home.logo_url, home.image, home.imageUrl, home.image_url, home.crest, home.crestUrl)) } : {}),
      homeScore: sideScore(match, home, 0),
      awayTeamId,
      awayName,
      awayCode: nestedText(away, "shortName", "code", "short_name") || awayName.slice(0, 3).toUpperCase(),
      ...(url(first(away.logo, away.logoUrl, away.logo_url, away.image, away.imageUrl, away.image_url, away.crest, away.crestUrl)) ? { awayLogo: url(first(away.logo, away.logoUrl, away.logo_url, away.image, away.imageUrl, away.image_url, away.crest, away.crestUrl)) } : {}),
      awayScore: sideScore(match, away, 1),
      status,
      ...(statusDetail ? { statusDetail } : {}),
      ...(text(
        match.venue,
        record(match.venue)?.name,
        match.venueName,
        match.stadium,
        match.location,
      ) ? { venue: text(match.venue, record(match.venue)?.name, match.venueName, match.stadium, match.location) } : {}),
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
  return `${new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value))} IST`;
}
