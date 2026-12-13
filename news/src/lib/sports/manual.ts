import { createHash, randomUUID } from "node:crypto";
import type { SportsMatch, Sport } from "./types";

type ManualDelivery = {
  batter: string;
  bowler: string;
  nonStriker: string;
  runs: { batter: number; extras: number; total: number };
  extras: Record<string, number>;
  wicket?: { player: string; kind: string };
};
type ManualInnings = {
  number: number;
  battingTeamId: string;
  status: "live" | "completed";
  deliveries: ManualDelivery[];
};
export type ManualMatchState = {
  version: 1;
  isVerifiedLive: boolean;
  lastVerifiedAt: string;
  createdBy: string;
  updatedBy: string;
  teamPlayers: Record<string, string[]>;
  commentary: Array<{ at: string; author: string; text: string }>;
  cricket: { innings: ManualInnings[]; currentInnings: number };
  football: { minute: number; events: Array<Record<string, unknown>> };
};

const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
const valueText = (value: unknown, max = 120) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
const stableTeamId = (name: string) =>
  `manual-team:${slug(name) || createHash("sha256").update(name.toLowerCase()).digest("hex").slice(0, 20)}`;

export function createManualMatch(
  input: {
    sport: unknown;
    competition: unknown;
    scheduledAt: unknown;
    venue: unknown;
    teams: unknown;
    maxOvers?: unknown;
  },
  actorId: string,
): { match: SportsMatch; manualData: ManualMatchState } | { error: string } {
  if (input.sport !== "cricket" && input.sport !== "football") return { error: "Choose Cricket or Football." };
  if (!Array.isArray(input.teams) || input.teams.length !== 2) return { error: "Exactly two teams are required." };
  const teams = input.teams.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const team = raw as { name?: unknown; players?: unknown };
    const name = valueText(team.name, 80);
    if (!name) return [];
    const id = stableTeamId(name);
    return [{
      id,
      name,
      shortName: name.slice(0, 3).toUpperCase(),
    }];
  });
  if (teams.length !== 2 || teams[0].name.toLowerCase() === teams[1].name.toLowerCase()) {
    return { error: "Enter two different team names." };
  }
  const competition = valueText(input.competition, 100);
  const scheduledAt = valueText(input.scheduledAt, 40);
  if (!competition || !Number.isFinite(Date.parse(scheduledAt))) {
    return { error: "Competition and a valid match date are required." };
  }
  const matchId = `manual:${randomUUID()}`;
  const now = new Date().toISOString();
  const teamPlayers: Record<string, string[]> = {};
  if (Array.isArray(input.teams)) {
    input.teams.forEach((raw, index) => {
      if (!raw || typeof raw !== "object") return;
      const source = raw as { players?: unknown };
      teamPlayers[teams[index].id] = Array.isArray(source.players)
        ? source.players.map((name) => valueText(name, 80)).filter(Boolean).slice(0, 40)
        : [];
    });
  }
  const match: SportsMatch = {
    id: matchId,
    provider: "manual",
    sport: input.sport as Sport,
    competition: { id: `manual:${input.sport}:${slug(competition)}`, name: competition },
    teams: [teams[0], teams[1]],
    state: "upcoming",
    statusText: "Scheduled",
    scheduledAt: new Date(scheduledAt).toISOString(),
    ...(valueText(input.venue, 120) ? { venue: valueText(input.venue, 120) } : {}),
    scores: [],
    details: {},
  };
  return {
    match,
    manualData: {
      version: 1,
      isVerifiedLive: false,
      lastVerifiedAt: now,
      createdBy: actorId,
      updatedBy: actorId,
      teamPlayers,
      commentary: [],
      cricket: { innings: [], currentInnings: -1 },
      football: { minute: 0, events: [] },
    },
  };
}

function computeCricket(match: SportsMatch, innings: ManualInnings[]) {
  const scorecard: Array<Record<string, unknown>> = [];
  const allBalls: Array<Record<string, unknown>> = [];
  const falls: Array<Record<string, unknown>> = [];
  const partnerships: Array<Record<string, unknown>> = [];
  const scores: SportsMatch["scores"] = [];

  innings.forEach((entry) => {
    let runs = 0;
    let wickets = 0;
    let legalBalls = 0;
    let pairRuns = 0;
    let pairBalls = 0;
    let pairNumber = 1;
    const batters = new Map<string, { runs: number; balls: number; fours: number; sixes: number; dismissal?: string }>();
    const bowlers = new Map<string, { balls: number; runs: number; wickets: number }>();
    entry.deliveries.forEach((delivery, index) => {
      const { extras, runs: deliveryRuns } = delivery;
      const wide = (extras.wides ?? 0) > 0;
      const noBall = (extras.noballs ?? 0) > 0;
      const legal = !wide && !noBall;
      runs += deliveryRuns.total;
      if (legal) legalBalls += 1;
      pairRuns += deliveryRuns.total;
      if (legal) pairBalls += 1;
      const batter = batters.get(delivery.batter) ?? { runs: 0, balls: 0, fours: 0, sixes: 0 };
      batter.runs += deliveryRuns.batter;
      if (!wide) batter.balls += 1;
      if (deliveryRuns.batter === 4) batter.fours += 1;
      if (deliveryRuns.batter === 6) batter.sixes += 1;
      batters.set(delivery.batter, batter);
      const bowler = bowlers.get(delivery.bowler) ?? { balls: 0, runs: 0, wickets: 0 };
      if (legal) bowler.balls += 1;
      bowler.runs += Math.max(0,
        deliveryRuns.total - (extras.byes ?? 0) - (extras.legbyes ?? 0),
      );
      if (delivery.wicket) {
        wickets += 1;
        const dismissed = batters.get(delivery.wicket.player) ?? { runs: 0, balls: 0, fours: 0, sixes: 0 };
        dismissed.dismissal = `${delivery.wicket.kind} b ${delivery.bowler}`;
        batters.set(delivery.wicket.player, dismissed);
        if (["bowled", "caught", "caught and bowled", "hit wicket", "lbw", "stumped"].includes(delivery.wicket.kind)) {
          bowler.wickets += 1;
        }
        falls.push({ innings: entry.number, wicket: wickets, runs, over: overString(legalBalls), batter: delivery.wicket.player, kind: delivery.wicket.kind });
        partnerships.push({ innings: entry.number, partnership: pairNumber, runs: pairRuns, balls: pairBalls });
        pairNumber += 1;
        pairRuns = 0;
        pairBalls = 0;
      }
      bowlers.set(delivery.bowler, bowler);
      allBalls.push({
        innings: entry.number,
        over: `${Math.floor(index / 6) + 1}.${(index % 6) + 1}`,
        batter: delivery.batter,
        bowler: delivery.bowler,
        runs: deliveryRuns.total,
        description: delivery.wicket
          ? `Wicket: ${delivery.wicket.player} ${delivery.wicket.kind}`
          : deliveryRuns.total ? `${deliveryRuns.total} run${deliveryRuns.total === 1 ? "" : "s"}` : "No run",
      });
    });
    if (pairRuns || pairBalls) partnerships.push({ innings: entry.number, partnership: pairNumber, runs: pairRuns, balls: pairBalls });
    const bat = [...batters].map(([player, stats]) => ({ player, ...stats }));
    const bowl = [...bowlers].map(([player, stats]) => ({
      player, overs: oversNumber(stats.balls), runs: stats.runs, wickets: stats.wickets,
    }));
    scorecard.push({ innings: entry.number, battingTeam: teamName(match, entry.battingTeamId), runs, wickets, overs: oversNumber(legalBalls), batting: bat, bowling: bowl });
    scores.push({
      label: `${teamName(match, entry.battingTeamId)} innings ${entry.number}`,
      runs, wickets, overs: oversNumber(legalBalls),
    });
  });
  return {
    scores,
    details: {
      scorecard,
      commentary: allBalls.slice(-100),
      fallOfWickets: falls,
      partnerships,
    },
  };
}

function overString(legalBalls: number) {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}
function oversNumber(legalBalls: number) {
  return Math.floor(legalBalls / 6) + (legalBalls % 6) / 10;
}
function teamName(match: SportsMatch, id: string) {
  return match.teams.find((team) => team.id === id)?.name ?? "Team";
}

export function updateManualMatch(
  currentMatch: SportsMatch,
  currentData: ManualMatchState,
  input: unknown,
  actorId: string,
): { match: SportsMatch; manualData: ManualMatchState } | { error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { error: "An action is required." };
  const body = input as Record<string, unknown>;
  const action = valueText(body.action, 32);
  const match = structuredClone(currentMatch);
  const data = structuredClone(currentData);
  const now = new Date().toISOString();
  data.updatedBy = actorId;
  data.lastVerifiedAt = now;
  const teamId = valueText(body.teamId, 120);
  if (teamId && !match.teams.some((team) => team.id === teamId)) return { error: "Choose a team in this match." };

  if (action === "start") {
    if (match.state !== "upcoming") return { error: "Only a scheduled match can be started." };
    match.state = "live";
    match.startedAt = now;
    match.statusText = "Live";
    data.isVerifiedLive = true;
  } else if (action === "start-innings") {
    if (match.sport !== "cricket" || match.state !== "live" || !teamId || data.cricket.currentInnings >= 0) {
      return { error: "Start a live cricket match and select its batting team." };
    }
    data.cricket.innings.push({ number: data.cricket.innings.length + 1, battingTeamId: teamId, status: "live", deliveries: [] });
    data.cricket.currentInnings = data.cricket.innings.length - 1;
    match.statusText = `${teamName(match, teamId)} batting`;
  } else if (action === "delivery") {
    const innings = data.cricket.innings[data.cricket.currentInnings];
    if (match.sport !== "cricket" || match.state !== "live" || !innings || innings.status !== "live") {
      return { error: "Start an innings before recording a delivery." };
    }
    const batter = valueText(body.batter, 80);
    const bowler = valueText(body.bowler, 80);
    const nonStriker = valueText(body.nonStriker, 80);
    const batterRuns = Number(body.runs);
    const extraType = valueText(body.extraType, 16);
    const extraRuns = Number(body.extraRuns ?? 0);
    const allowedExtras = new Set(["", "wide", "noball", "byes", "legbyes"]);
    if (!batter || !bowler || !nonStriker || ![0, 1, 2, 3, 4, 5, 6].includes(batterRuns) ||
      !allowedExtras.has(extraType) || !Number.isInteger(extraRuns) || extraRuns < 0 || extraRuns > 6) {
      return { error: "Enter valid batter, bowler, runs and extras." };
    }
    const extras: Record<string, number> = extraType ? { [extraType === "noball" ? "noballs" : extraType]: extraRuns || 1 } : {};
    const total = batterRuns + (extraType ? extraRuns || 1 : 0);
    let wicket: ManualDelivery["wicket"];
    if (body.wicket === true) {
      const player = valueText(body.dismissedPlayer, 80);
      const kind = valueText(body.wicketKind, 32).toLowerCase();
      if (!player || !["bowled", "caught", "caught and bowled", "hit wicket", "lbw", "stumped", "run out", "retired hurt"].includes(kind)) {
        return { error: "Enter a valid dismissal and dismissed player." };
      }
      wicket = { player, kind };
    }
    innings.deliveries.push({
      batter, bowler, nonStriker,
      runs: { batter: batterRuns, extras: total - batterRuns, total },
      extras,
      ...(wicket ? { wicket } : {}),
    });
    const computed = computeCricket(match, data.cricket.innings);
    match.scores = computed.scores;
    match.details = { ...match.details, ...computed.details };
    match.statusText = `${teamName(match, innings.battingTeamId)} ${computed.scores.at(-1)?.runs ?? 0}/${computed.scores.at(-1)?.wickets ?? 0}`;
  } else if (action === "undo-delivery") {
    const innings = data.cricket.innings[data.cricket.currentInnings];
    if (!innings?.deliveries.length) return { error: "There is no delivery to undo." };
    innings.deliveries.pop();
    const computed = computeCricket(match, data.cricket.innings);
    match.scores = computed.scores;
    match.details = { ...match.details, ...computed.details };
  } else if (action === "end-innings") {
    const innings = data.cricket.innings[data.cricket.currentInnings];
    if (!innings || innings.status !== "live") return { error: "There is no active innings." };
    innings.status = "completed";
    data.cricket.currentInnings = -1;
    match.statusText = `${teamName(match, innings.battingTeamId)} innings complete`;
  } else if (action === "minute") {
    const minute = Number(body.minute);
    if (match.sport !== "football" || match.state !== "live" || !Number.isInteger(minute) || minute < 0 || minute > 130) {
      return { error: "Enter a valid match minute for a live football match." };
    }
    data.football.minute = minute;
    match.minute = minute;
    match.statusText = `${minute}'`;
  } else if (action === "football-event") {
    if (match.sport !== "football" || match.state !== "live" || !teamId) return { error: "Start the football match and select a team." };
    const type = valueText(body.type, 24).toLowerCase();
    const minute = Number(body.minute);
    const description = valueText(body.description, 240);
    const player = valueText(body.player, 80);
    const assist = valueText(body.assist, 80);
    if (!["goal", "yellow-card", "red-card", "substitution"].includes(type) ||
      !Number.isInteger(minute) || minute < 0 || minute > 130 || !description) {
      return { error: "Enter a valid event, minute and description." };
    }
    data.football.minute = minute;
    data.football.events.push({
      minute, type, description, team: teamName(match, teamId), teamId,
      ...(player ? { player } : {}),
      ...(assist ? { assist } : {}),
      at: now,
    });
    if (type === "goal") {
      const existing = match.scores.length ? match.scores : match.teams.map((team, index) => ({
        label: index === 0 ? "Home" : "Away", value: "0",
      }));
      const index = match.teams.findIndex((team) => team.id === teamId);
      const previous = Number(existing[index]?.value ?? 0);
      match.scores = existing.map((score, scoreIndex) =>
        scoreIndex === index ? { ...score, value: String(previous + 1) } : score,
      );
    }
    match.minute = minute;
    match.details = {
      ...match.details,
      events: data.football.events as SportsMatch["details"] extends { events?: infer E } ? E : never,
    };
  } else if (action === "commentary") {
    const text = valueText(body.text, 500);
    if (!text) return { error: "Commentary text is required." };
    data.commentary.push({ at: now, author: valueText(body.author, 80) || actorId, text });
    data.commentary = data.commentary.slice(-500);
    match.details = {
      ...match.details,
      commentary: data.commentary,
    };
  } else if (action === "half-time") {
    if (match.sport !== "football" || match.state !== "live") return { error: "Only a live football match can enter half-time." };
    match.statusText = "Half Time";
  } else if (action === "finish") {
    if (match.state !== "live") return { error: "Only a live match can be completed." };
    const winnerTeamId = valueText(body.winnerTeamId, 120);
    if (winnerTeamId && !match.teams.some((team) => team.id === winnerTeamId)) return { error: "Choose a valid winning team." };
    match.state = "completed";
    match.statusText = valueText(body.result, 160) || "Full Time";
    if (winnerTeamId) match.winnerTeamId = winnerTeamId;
    else delete match.winnerTeamId;
    data.isVerifiedLive = false;
  } else {
    return { error: "Unsupported match action." };
  }

  return { match, manualData: data };
}
