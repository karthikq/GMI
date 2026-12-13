import { collections, connect } from "../db";
import { getSportsConfig } from "./service";
import type { ProviderName, Sport, SportsMatch } from "./types";

const PAGE_SIZE = 10;

export async function getFootballStandings(competitionId?: string, season?: string) {
  await connect();
  const config = await getSportsConfig();
  if (!config.providers.openfootball.enabled) {
    return { competitions: [], selectedCompetition: null, seasons: [], standings: [], totalMatches: 0 };
  }
  const options = await collections.sportsMatches.aggregate<{
    competitionId: string;
    name: string;
    season: string;
  }>([
    { $match: { sport: "football", provider: "openfootball", state: "completed" } },
    { $group: { _id: { competitionId: "$competitionId", season: "$season" }, name: { $first: "$match.competition.name" } } },
    { $sort: { "_id.season": -1, name: 1 } },
    { $project: { _id: 0, competitionId: "$_id.competitionId", season: "$_id.season", name: 1 } },
  ]).toArray();
  const competitionNames = new Map<string, string>();
  const seasonsByCompetition = new Map<string, Set<string>>();
  for (const option of options) {
    competitionNames.set(option.competitionId, option.name);
    const seasons = seasonsByCompetition.get(option.competitionId) ?? new Set<string>();
    seasons.add(option.season);
    seasonsByCompetition.set(option.competitionId, seasons);
  }
  const selectedCompetition = competitionId && competitionNames.has(competitionId)
    ? competitionId
    : options[0]?.competitionId ?? null;
  const seasons = selectedCompetition ? [...(seasonsByCompetition.get(selectedCompetition) ?? [])].sort().reverse() : [];
  const selectedSeason = season && seasons.includes(season) ? season : seasons[0] ?? null;
  if (!selectedCompetition || !selectedSeason) {
    return {
      competitions: [...competitionNames].map(([id, name]) => ({ id, name })),
      selectedCompetition,
      selectedSeason,
      seasons,
      standings: [],
      totalMatches: 0,
    };
  }

  const matches = await collections.sportsMatches.find({
    provider: "openfootball",
    sport: "football",
    competitionId: selectedCompetition,
    season: selectedSeason,
    state: "completed",
  }, { projection: { match: 1 } }).toArray();
  const table = new Map<string, {
    teamId: string; team: string; played: number; won: number; drawn: number; lost: number;
    goalsFor: number; goalsAgainst: number; points: number;
  }>();
  let totalMatches = 0;
  for (const row of matches) {
    const match = row.match as SportsMatch;
    const home = Number(match.scores[0]?.value);
    const away = Number(match.scores[1]?.value);
    if (!Number.isInteger(home) || !Number.isInteger(away) || home < 0 || away < 0) continue;
    totalMatches += 1;
    const [homeTeam, awayTeam] = match.teams;
    const homeRow = table.get(homeTeam.id) ?? { teamId: homeTeam.id, team: homeTeam.name, played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, points: 0 };
    const awayRow = table.get(awayTeam.id) ?? { teamId: awayTeam.id, team: awayTeam.name, played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, points: 0 };
    homeRow.played += 1;
    awayRow.played += 1;
    homeRow.goalsFor += home;
    homeRow.goalsAgainst += away;
    awayRow.goalsFor += away;
    awayRow.goalsAgainst += home;
    if (home > away) {
      homeRow.won += 1;
      awayRow.lost += 1;
      homeRow.points += 3;
    } else if (away > home) {
      awayRow.won += 1;
      homeRow.lost += 1;
      awayRow.points += 3;
    } else {
      homeRow.drawn += 1;
      awayRow.drawn += 1;
      homeRow.points += 1;
      awayRow.points += 1;
    }
    table.set(homeTeam.id, homeRow);
    table.set(awayTeam.id, awayRow);
  }
  const standings = [...table.values()]
    .map((row) => ({ ...row, goalDifference: row.goalsFor - row.goalsAgainst }))
    .sort((a, b) => b.points - a.points || b.goalDifference - a.goalDifference || b.goalsFor - a.goalsFor || a.team.localeCompare(b.team));
  return {
    competitions: [...competitionNames].map(([id, name]) => ({ id, name })),
    selectedCompetition,
    selectedSeason,
    seasons,
    standings,
    totalMatches,
  };
}

export async function getSportsTeamProfile(
  teamId: string,
  sport: Sport,
  opponentTeamId?: string,
  page = 1,
) {
  await connect();
  const config = await getSportsConfig();
  const providers: ProviderName[] = [];
  if (config.providers.manual.enabled) providers.push("manual");
  if (sport === "football") {
    if (config.providers.openfootball.enabled) providers.push("openfootball");
    if (config.providers["api-football"].enabled && process.env.API_FOOTBALL_KEY &&
      process.env.API_FOOTBALL_COMMERCIAL_LICENSE_CONFIRMED === "true") providers.push("api-football");
  } else if (sport === "cricket") {
    if (config.providers.cricsheet.enabled) providers.push("cricsheet");
    if (config.providers.cricketdata.enabled && process.env.CRICKETDATA_API_KEY &&
      process.env.CRICKETDATA_COMMERCIAL_LICENSE_CONFIRMED === "true") providers.push("cricketdata");
  }
  const team = await collections.sportsTeams.findOne({ _id: teamId, sport });
  if (!team) return null;
  const query = { sport, provider: { $in: providers }, "match.teams.id": teamId };
  const totalMatches = await collections.sportsMatches.countDocuments(query);
  const totalPages = Math.ceil(totalMatches / PAGE_SIZE);
  const safePage = Math.min(Math.max(1, Math.floor(page)), Math.max(1, totalPages));
  const rows = await collections.sportsMatches.find(query)
    .sort({ scheduledAt: -1 })
    .skip((safePage - 1) * PAGE_SIZE)
    .limit(PAGE_SIZE)
    .toArray();
  const completedSummary = await collections.sportsMatches.aggregate<{
    matches: number;
    wins: number;
    losses: number;
  }>([
    { $match: { ...query, state: "completed" } },
    { $group: {
      _id: null,
      matches: { $sum: 1 },
      wins: { $sum: { $cond: [{ $eq: ["$match.winnerTeamId", teamId] }, 1, 0] } },
      losses: { $sum: { $cond: [
        { $and: [
          { $ne: [{ $ifNull: ["$match.winnerTeamId", null] }, null] },
          { $ne: ["$match.winnerTeamId", teamId] },
        ] },
        1,
        0,
      ] } },
    } },
  ]).toArray();
  let headToHead: null | {
    opponentTeamId: string; played: number; wins: number; draws: number; losses: number; matches: SportsMatch[];
  } = null;
  if (opponentTeamId && opponentTeamId !== teamId) {
    const meetingQuery = {
      sport,
      provider: { $in: providers },
      "match.teams.id": { $all: [teamId, opponentTeamId] },
      state: "completed",
    };
    const [meetingSummary, meetings] = await Promise.all([
      collections.sportsMatches.aggregate<{
        played: number; wins: number; draws: number; losses: number;
      }>([
        { $match: meetingQuery },
        { $group: {
          _id: null,
          played: { $sum: 1 },
          wins: { $sum: { $cond: [{ $eq: ["$match.winnerTeamId", teamId] }, 1, 0] } },
          losses: { $sum: { $cond: [{ $eq: ["$match.winnerTeamId", opponentTeamId] }, 1, 0] } },
          draws: { $sum: { $cond: [
            { $in: [{ $ifNull: ["$match.winnerTeamId", null] }, [null, ""]] },
            1,
            0,
          ] } },
        } },
      ]).toArray(),
      collections.sportsMatches.find(meetingQuery, {
        projection: {
          "match.id": 1,
          "match.sport": 1,
          "match.competition": 1,
          "match.teams": 1,
          "match.state": 1,
          "match.statusText": 1,
          "match.scheduledAt": 1,
          "match.scores": 1,
          "match.winnerTeamId": 1,
        },
      }).sort({ scheduledAt: -1 }).limit(PAGE_SIZE).toArray(),
    ]);
    const summary = meetingSummary[0] ?? { played: 0, wins: 0, draws: 0, losses: 0 };
    headToHead = {
      opponentTeamId,
      played: summary.played,
      wins: summary.wins,
      draws: summary.draws,
      losses: summary.losses,
      matches: meetings.map((row) => row.match as SportsMatch),
    };
  }
  return {
    team: { id: team._id, name: team.name, sport: team.sport },
    matches: rows.map((row) => row.match as SportsMatch),
    statistics: completedSummary[0] ?? { matches: 0, wins: 0, losses: 0 },
    page: safePage,
    pageSize: PAGE_SIZE,
    totalMatches,
    totalPages,
    headToHead,
  };
}

export async function getCricketPlayerProfile(playerId: string, page = 1) {
  await connect();
  const config = await getSportsConfig();
  if (!config.providers.cricsheet.enabled) return null;
  const player = await collections.sportsPlayers.findOne({ _id: playerId, sport: "cricket" });
  if (!player) return null;
  const count = await collections.sportsPlayerPerformances.countDocuments({ playerId, sport: "cricket" });
  const totalPages = Math.ceil(count / PAGE_SIZE);
  const safePage = Math.min(Math.max(1, Math.floor(page)), Math.max(1, totalPages));
  const [summaryRows, performances] = await Promise.all([
    collections.sportsPlayerPerformances.aggregate<{
      matches: string[];
      runs: number;
      balls: number;
      fours: number;
      sixes: number;
      wickets: number;
      bowlingRuns: number;
      legalBalls: number;
    }>([
      { $match: { playerId, sport: "cricket" } },
      { $group: {
        _id: null,
        matches: { $addToSet: "$matchId" },
        runs: { $sum: { $ifNull: ["$batting.runs", 0] } },
        balls: { $sum: { $ifNull: ["$batting.balls", 0] } },
        fours: { $sum: { $ifNull: ["$batting.fours", 0] } },
        sixes: { $sum: { $ifNull: ["$batting.sixes", 0] } },
        wickets: { $sum: { $ifNull: ["$bowling.wickets", 0] } },
        bowlingRuns: { $sum: { $ifNull: ["$bowling.runs", 0] } },
        legalBalls: { $sum: { $ifNull: ["$bowling.legalBalls", 0] } },
      } },
    ]).toArray(),
    collections.sportsPlayerPerformances.find({ playerId, sport: "cricket" })
      .sort({ scheduledAt: -1 })
      .skip((safePage - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE)
      .toArray(),
  ]);
  const summary = summaryRows[0] ?? { matches: [], runs: 0, balls: 0, fours: 0, sixes: 0, wickets: 0, bowlingRuns: 0, legalBalls: 0 };
  return {
    player: { id: player._id, name: player.name },
    statistics: {
      matches: summary.matches.length,
      runs: summary.runs,
      balls: summary.balls,
      fours: summary.fours,
      sixes: summary.sixes,
      wickets: summary.wickets,
      bowlingRuns: summary.bowlingRuns,
      legalBalls: summary.legalBalls,
    },
    performances,
    page: safePage,
    pageSize: PAGE_SIZE,
    totalMatches: count,
    totalPages,
  };
}

export async function getCricketPlayerRankings() {
  await connect();
  const config = await getSportsConfig();
  if (!config.providers.cricsheet.enabled) return { batting: [], bowling: [] };
  const pipeline = [
    { $match: { sport: "cricket" } },
    { $group: {
      _id: { id: "$playerId", name: "$playerName" },
      matches: { $addToSet: "$matchId" },
      runs: { $sum: { $ifNull: ["$batting.runs", 0] } },
      wickets: { $sum: { $ifNull: ["$bowling.wickets", 0] } },
      balls: { $sum: { $ifNull: ["$batting.balls", 0] } },
    } },
    { $project: {
      _id: 0,
      playerId: "$_id.id",
      name: "$_id.name",
      matches: { $size: "$matches" },
      runs: 1,
      wickets: 1,
      balls: 1,
    } },
  ];
  const [batting, bowling] = await Promise.all([
    collections.sportsPlayerPerformances.aggregate([...pipeline, { $sort: { runs: -1, matches: -1, name: 1 } }, { $limit: 10 }]).toArray(),
    collections.sportsPlayerPerformances.aggregate([...pipeline, { $sort: { wickets: -1, matches: -1, name: 1 } }, { $limit: 10 }]).toArray(),
  ]);
  return { batting, bowling };
}
