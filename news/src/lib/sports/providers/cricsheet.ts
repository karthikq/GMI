import { createHash } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import type { MatchScore, SportsMatch } from "../types";

const MAX_ARCHIVE_BYTES = 512 * 1024 * 1024;
const MAX_MATCH_BYTES = 8 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES = 30_000;
const CRC32_TABLE = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) crc = (crc & 1) ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});
const BOWLER_CREDIT_WICKETS = new Set([
  "bowled", "caught", "caught and bowled", "hit wicket", "lbw", "stumped",
]);

type JsonRecord = Record<string, unknown>;
type BattingStats = { runs: number; balls: number; fours: number; sixes: number; dismissal?: string };
type BowlingStats = { legalBalls: number; runs: number; wickets: number };

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC32_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export type CricsheetMatchData = {
  match: SportsMatch;
  teams: Array<{ id: string; name: string }>;
  players: Array<{ id: string; name: string; teamId: string }>;
  performances: Array<{
    id: string;
    playerId: string;
    playerName: string;
    teamId: string;
    matchId: string;
    scheduledAt: string;
    batting?: BattingStats;
    bowling?: BowlingStats;
  }>;
};

function record(value: unknown): JsonRecord | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : null;
}

function string(value: unknown, fallback = ""): string {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 200) : fallback;
}

function nonNegative(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
}

function stableId(prefix: string, value: string): string {
  const slug = value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 56);
  const hash = createHash("sha256").update(value.toLowerCase()).digest("hex").slice(0, 12);
  return `${prefix}:${slug || "unknown"}:${hash}`;
}

function oversText(legalBalls: number): number {
  return Math.floor(legalBalls / 6) + (legalBalls % 6) / 10;
}

function renderDelivery(delivery: JsonRecord, over: number, ball: number): JsonRecord {
  const batter = string(delivery.batter, "Unknown batter");
  const bowler = string(delivery.bowler, "Unknown bowler");
  const runs = record(delivery.runs);
  const total = nonNegative(runs?.total);
  const batterRuns = nonNegative(runs?.batter);
  const extrasRuns = nonNegative(runs?.extras);
  const extras = record(delivery.extras) ?? {};
  const wicketList = Array.isArray(delivery.wickets) ? delivery.wickets : [];
  const wicketDescriptions = wicketList.flatMap((raw) => {
    const wicket = record(raw);
    if (!wicket) return [];
    return [`${string(wicket.player_out, "Batter")} ${string(wicket.kind, "out")}`];
  });
  const extraText = Object.entries(extras)
    .filter(([, value]) => typeof value === "number" && value > 0)
    .map(([name, value]) => `${name} ${value}`)
    .join(", ");
  const description = wicketDescriptions.length
    ? `Wicket: ${wicketDescriptions.join(", ")}`
    : total === 0
      ? "No run"
      : `${total} run${total === 1 ? "" : "s"}`;
  return {
    over: `${over}.${ball}`,
    batter,
    bowler,
    runs: total,
    batterRuns,
    extras: extrasRuns,
    ...(extraText ? { extrasBreakdown: extraText } : {}),
    description,
    ...(wicketDescriptions.length ? { wicket: wicketDescriptions } : {}),
  };
}

export function normalizeCricsheetMatch(payload: unknown, filename = "cricsheet.json"): CricsheetMatchData {
  const root = record(payload);
  const info = record(root?.info);
  if (!root || !info || !Array.isArray(info.teams) || info.teams.length !== 2 ||
    !Array.isArray(info.dates) || !Array.isArray(root.innings)) {
    throw new Error(`Cricsheet match ${filename} has an invalid shape.`);
  }
  const teamNames = info.teams.map((item) => string(item));
  if (teamNames.some((name) => !name)) throw new Error(`Cricsheet match ${filename} has invalid teams.`);
  const teams = teamNames.map((name) => ({
    id: stableId("cricsheet-team", name),
    name,
    shortName: name.slice(0, 3).toUpperCase(),
  }));
  const matchId = `cricsheet:${filename.replace(/\.json$/i, "").replace(/[^a-z0-9_-]/gi, "-")}`;
  const registry = record(info.registry);
  const peopleRegistry = record(registry?.people);
  const playersByName = new Map<string, { id: string; name: string; teamId: string }>();
  const battingByName = new Map<string, BattingStats>();
  const bowlingByName = new Map<string, BowlingStats>();
  const inningsDetails: JsonRecord[] = [];
  const commentary: JsonRecord[] = [];
  const fallOfWickets: JsonRecord[] = [];
  const partnerships: JsonRecord[] = [];
  const scores: MatchScore[] = [];

  const playerId = (name: string) => {
    const registered = string(peopleRegistry?.[name]);
    return registered ? `cricsheet-player:${registered}` : stableId("player", name);
  };
  const ensurePlayer = (name: string, teamId: string) => {
    if (!playersByName.has(name)) playersByName.set(name, { id: playerId(name), name, teamId });
  };

  root.innings.forEach((rawInnings, inningsIndex) => {
    const innings = record(rawInnings);
    const battingTeam = string(innings?.team);
    const battingTeamId = teams.find((team) => team.name === battingTeam)?.id;
    if (!innings || !battingTeamId || !Array.isArray(innings.overs)) return;
    let runs = 0;
    let wickets = 0;
    let legalBalls = 0;
    let currentPartnershipRuns = 0;
    let currentPartnershipBalls = 0;
    let currentPartnershipBatters: string[] = [];
    const batting = new Map<string, BattingStats>();
    const bowling = new Map<string, BowlingStats>();
    const inningsDeliveries: JsonRecord[] = [];

    innings.overs.forEach((rawOver) => {
      const over = record(rawOver);
      if (!over || !Array.isArray(over.deliveries)) return;
      const overNumber = nonNegative(over.over);
      over.deliveries.forEach((rawDelivery, deliveryIndex) => {
        const delivery = record(rawDelivery);
        const deliveryRuns = record(delivery?.runs);
        if (!delivery || !deliveryRuns) return;
        const batterName = string(delivery.batter);
        const bowlerName = string(delivery.bowler);
        const nonStriker = string(delivery.non_striker);
        if (!batterName || !bowlerName || !nonStriker) return;
        if (!currentPartnershipBatters.length) currentPartnershipBatters = [batterName, nonStriker];
        const total = nonNegative(deliveryRuns.total);
        const batterRuns = nonNegative(deliveryRuns.batter);
        const extras = record(delivery.extras) ?? {};
        const wide = nonNegative(extras.wides) > 0;
        const noBall = nonNegative(extras.noballs) > 0;
        const legal = !wide && !noBall;
        runs += total;
        if (legal) legalBalls += 1;
        currentPartnershipRuns += total;
        if (legal) currentPartnershipBalls += 1;
        ensurePlayer(batterName, battingTeamId);
        ensurePlayer(nonStriker, battingTeamId);
        const batter = batting.get(batterName) ?? { runs: 0, balls: 0, fours: 0, sixes: 0 };
        batter.runs += batterRuns;
        if (!wide) batter.balls += 1;
        const nonBoundary = deliveryRuns.non_boundary === true;
        if (!nonBoundary && batterRuns === 4) batter.fours += 1;
        if (!nonBoundary && batterRuns === 6) batter.sixes += 1;
        batting.set(batterName, batter);

        const bowlerTeam = teams.find((team) => team.id !== battingTeamId)?.id ?? "";
        ensurePlayer(bowlerName, bowlerTeam);
        const bowler = bowling.get(bowlerName) ?? { legalBalls: 0, runs: 0, wickets: 0 };
        if (legal) bowler.legalBalls += 1;
        bowler.runs += Math.max(0,
          total - nonNegative(extras.byes) - nonNegative(extras.legbyes) - nonNegative(extras.penalty),
        );
        bowling.set(bowlerName, bowler);

        const dismissals = Array.isArray(delivery.wickets) ? delivery.wickets : [];
        for (const rawWicket of dismissals) {
          const wicket = record(rawWicket);
          if (!wicket) continue;
          wickets += 1;
          const dismissed = string(wicket.player_out);
          if (dismissed) {
            const dismissedStats = batting.get(dismissed) ?? { runs: 0, balls: 0, fours: 0, sixes: 0 };
            dismissedStats.dismissal = `${string(wicket.kind, "out")} b ${bowlerName}`;
            batting.set(dismissed, dismissedStats);
            ensurePlayer(dismissed, battingTeamId);
          }
          const kind = string(wicket.kind).toLowerCase();
          if (BOWLER_CREDIT_WICKETS.has(kind)) bowler.wickets += 1;
          fallOfWickets.push({
            innings: inningsIndex + 1,
            battingTeam,
            wicket: wickets,
            runs,
            over: `${overNumber}.${deliveryIndex + 1}`,
            batter: dismissed,
            kind,
          });
          partnerships.push({
            innings: inningsIndex + 1,
            battingTeam,
            partnership: partnerships.filter((item) => item.innings === inningsIndex + 1).length + 1,
            batters: currentPartnershipBatters,
            runs: currentPartnershipRuns,
            balls: currentPartnershipBalls,
          });
          currentPartnershipRuns = 0;
          currentPartnershipBalls = 0;
          currentPartnershipBatters = [];
        }
        bowling.set(bowlerName, bowler);
        const rendered = renderDelivery(delivery, overNumber, deliveryIndex + 1);
        inningsDeliveries.push(rendered);
        commentary.push({ innings: inningsIndex + 1, ...rendered });
      });
    });

    const battingScorecard = [...batting.entries()].map(([name, stats]) => ({
      playerId: playerId(name), player: name, ...stats,
    }));
    const bowlingScorecard = [...bowling.entries()].map(([name, stats]) => ({
      playerId: playerId(name), player: name,
      overs: oversText(stats.legalBalls),
      runs: stats.runs,
      wickets: stats.wickets,
    }));
    if (currentPartnershipBatters.length) {
      partnerships.push({
        innings: inningsIndex + 1,
        battingTeam,
        partnership: partnerships.filter((item) => item.innings === inningsIndex + 1).length + 1,
        batters: currentPartnershipBatters,
        runs: currentPartnershipRuns,
        balls: currentPartnershipBalls,
      });
    }
    inningsDetails.push({
      innings: inningsIndex + 1,
      battingTeam,
      runs,
      wickets,
      overs: oversText(legalBalls),
      batting: battingScorecard,
      bowling: bowlingScorecard,
      deliveries: inningsDeliveries,
    });
    scores.push({
      label: `${battingTeam} innings ${inningsIndex + 1}`,
      runs,
      wickets,
      overs: oversText(legalBalls),
    });
    for (const [name, stats] of batting) {
      const previous = battingByName.get(name) ?? { runs: 0, balls: 0, fours: 0, sixes: 0 };
      previous.runs += stats.runs;
      previous.balls += stats.balls;
      previous.fours += stats.fours;
      previous.sixes += stats.sixes;
      if (stats.dismissal) previous.dismissal = stats.dismissal;
      battingByName.set(name, previous);
    }
    for (const [name, stats] of bowling) {
      const previous = bowlingByName.get(name) ?? { legalBalls: 0, runs: 0, wickets: 0 };
      previous.legalBalls += stats.legalBalls;
      previous.runs += stats.runs;
      previous.wickets += stats.wickets;
      bowlingByName.set(name, previous);
    }
  });
  if (!scores.length) throw new Error(`Cricsheet match ${filename} contains no valid innings.`);

  const firstDate = string((info.dates as unknown[])[0]);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(firstDate)) throw new Error(`Cricsheet match ${filename} has an invalid date.`);
  const event = record(info.event);
  const outcome = record(info.outcome);
  const winnerName = string(outcome?.winner);
  const winnerTeamId = teams.find((team) => team.name === winnerName)?.id;
  const competitionName = string(event?.name, "International Cricket");
  const competitionId = stableId("cricsheet-competition", competitionName);
  const scheduledAt = new Date(`${firstDate}T12:00:00Z`).toISOString();
  const match: SportsMatch = {
    id: matchId,
    provider: "cricsheet",
    sport: "cricket",
    competition: { id: competitionId, name: competitionName },
    teams: [teams[0], teams[1]],
    state: "completed",
    statusText: winnerName
      ? `${winnerName} won`
      : string(outcome?.result, "Match result recorded"),
    scheduledAt,
    ...(string(info.venue) ? { venue: string(info.venue) } : {}),
    ...(winnerTeamId ? { winnerTeamId } : {}),
    scores,
    details: {
      scorecard: inningsDetails,
      commentary,
      fallOfWickets,
      partnerships,
    },
  };
  const players = [...playersByName.values()];
  const performances = players.map((player) => ({
    id: `${player.id}:${matchId}`,
    playerId: player.id,
    playerName: player.name,
    teamId: player.teamId,
    matchId,
    scheduledAt,
    ...(battingByName.has(player.name) ? { batting: battingByName.get(player.name) } : {}),
    ...(bowlingByName.has(player.name) ? { bowling: bowlingByName.get(player.name) } : {}),
  }));
  return { match, teams, players, performances };
}

export function extractCricsheetJson(zip: Uint8Array): Array<{ name: string; json: unknown }> {
  const archive = Buffer.from(zip);
  if (archive.length > MAX_ARCHIVE_BYTES) throw new Error("Cricsheet archive exceeds the 512 MB safety limit.");
  if (archive.length < 22) throw new Error("Cricsheet archive is too short to contain a ZIP directory.");
  const eocdSignature = 0x06054b50;
  const minimumOffset = Math.max(0, archive.length - 65_557);
  let eocd = -1;
  for (let offset = archive.length - 22; offset >= minimumOffset; offset -= 1) {
    if (archive.readUInt32LE(offset) === eocdSignature) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) throw new Error("Cricsheet archive is missing its ZIP directory.");
  const commentLength = archive.readUInt16LE(eocd + 20);
  if (eocd + 22 + commentLength > archive.length ||
    archive.readUInt16LE(eocd + 4) !== 0 ||
    archive.readUInt16LE(eocd + 6) !== 0 ||
    archive.readUInt16LE(eocd + 8) !== archive.readUInt16LE(eocd + 10)) {
    throw new Error("Cricsheet archive uses an unsupported multi-disk or malformed ZIP directory.");
  }
  const diskEntryCount = archive.readUInt16LE(eocd + 8);
  const entryCount = archive.readUInt16LE(eocd + 10);
  const directorySize = archive.readUInt32LE(eocd + 12);
  const directoryOffset = archive.readUInt32LE(eocd + 16);
  if (entryCount === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff ||
    entryCount > MAX_ARCHIVE_ENTRIES || diskEntryCount > MAX_ARCHIVE_ENTRIES ||
    directoryOffset > eocd || directorySize > eocd - directoryOffset) {
    throw new Error("Cricsheet archive directory is invalid or too large.");
  }
  const entries: Array<{ name: string; json: unknown }> = [];
  const directoryEnd = directoryOffset + directorySize;
  let cursor = directoryOffset;
  for (let index = 0; index < entryCount; index += 1) {
    if (cursor + 46 > directoryEnd || archive.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error("Cricsheet archive entry is malformed.");
    }
    const flags = archive.readUInt16LE(cursor + 8);
    const method = archive.readUInt16LE(cursor + 10);
    const expectedCrc = archive.readUInt32LE(cursor + 16);
    const compressedSize = archive.readUInt32LE(cursor + 20);
    const uncompressedSize = archive.readUInt32LE(cursor + 24);
    const nameLength = archive.readUInt16LE(cursor + 28);
    const extraLength = archive.readUInt16LE(cursor + 30);
    const commentLength = archive.readUInt16LE(cursor + 32);
    const diskNumber = archive.readUInt16LE(cursor + 34);
    const localOffset = archive.readUInt32LE(cursor + 42);
    const nextCursor = cursor + 46 + nameLength + extraLength + commentLength;
    if (nextCursor > directoryEnd) throw new Error("Cricsheet archive entry directory is truncated.");
    const name = archive.subarray(cursor + 46, cursor + 46 + nameLength).toString("utf8");
    cursor = nextCursor;
    if (diskNumber !== 0 || compressedSize === 0xffffffff || uncompressedSize === 0xffffffff ||
      localOffset === 0xffffffff || (flags & 1) !== 0) {
      throw new Error(`Cricsheet entry ${name} uses an unsupported ZIP feature.`);
    }
    if (!name.toLowerCase().endsWith(".json") || name.endsWith("/")) continue;
    if (uncompressedSize > MAX_MATCH_BYTES || localOffset + 30 > directoryOffset) {
      throw new Error(`Cricsheet entry ${name} exceeds the per-match size limit.`);
    }
    if (archive.readUInt32LE(localOffset) !== 0x04034b50) throw new Error(`Cricsheet entry ${name} has no local header.`);
    const localFlags = archive.readUInt16LE(localOffset + 6);
    const localMethod = archive.readUInt16LE(localOffset + 8);
    const localNameLength = archive.readUInt16LE(localOffset + 26);
    const localExtraLength = archive.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    const localName = archive.subarray(localOffset + 30, localOffset + 30 + localNameLength).toString("utf8");
    if (localName !== name || localMethod !== method || (localFlags & 1) !== 0 ||
      dataStart > directoryOffset || dataEnd > directoryOffset) {
      throw new Error(`Cricsheet entry ${name} has inconsistent or truncated local data.`);
    }
    const compressed = archive.subarray(dataStart, dataEnd);
    let decoded: Buffer;
    try {
      if (method === 0) decoded = compressed;
      else if (method === 8) decoded = inflateRawSync(compressed, { maxOutputLength: MAX_MATCH_BYTES });
      else throw new Error("unsupported method");
    } catch {
      throw new Error(`Cricsheet entry ${name} could not be decompressed.`);
    }
    if (decoded.byteLength !== uncompressedSize) throw new Error(`Cricsheet entry ${name} has an invalid uncompressed size.`);
    if (crc32(decoded) !== expectedCrc) throw new Error(`Cricsheet entry ${name} failed its ZIP checksum.`);
    try {
      entries.push({ name, json: JSON.parse(decoded.toString("utf8")) as unknown });
    } catch {
      throw new Error(`Cricsheet entry ${name} is not valid JSON.`);
    }
  }
  if (!entries.length) throw new Error("Cricsheet archive contains no JSON matches.");
  return entries;
}
