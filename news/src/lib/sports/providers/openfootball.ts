import { createHash } from "node:crypto";
import type { SportsMatch } from "../types";

const TREE_URL = "https://api.github.com/repos/openfootball/football.json/git/trees/master?recursive=1";
const RAW_BASE = "https://raw.githubusercontent.com/openfootball/football.json/master/";
const MAX_TREE_BYTES = 20 * 1024 * 1024;
const MAX_DATASET_BYTES = 5 * 1024 * 1024;

type JsonRecord = Record<string, unknown>;

export type OpenFootballDataset = {
  path: string;
  blobSha: string;
  season: string;
  competitionId: string;
  competitionName: string;
  matches: SportsMatch[];
  teams: Array<{ id: string; name: string }>;
};

function record(value: unknown): JsonRecord | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : null;
}

function cleanText(value: unknown, limit = 160): string {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

function stableId(prefix: string, value: string): string {
  const slug = value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 64);
  const hash = createHash("sha256").update(value.toLowerCase()).digest("hex").slice(0, 12);
  return `${prefix}:${slug || "unknown"}:${hash}`;
}

function scorePair(value: unknown): [number, number] | null {
  if (!Array.isArray(value) || value.length !== 2) return null;
  const [home, away] = value;
  if (!Number.isInteger(home) || !Number.isInteger(away) || home < 0 || away < 0) return null;
  return [home, away];
}

export function normalizeOpenFootballDataset(path: string, payload: unknown): Omit<OpenFootballDataset, "blobSha"> {
  const root = record(payload);
  if (!root || !Array.isArray(root.matches)) throw new Error(`OpenFootball dataset ${path} has an invalid shape.`);
  const [season, filename] = path.split("/");
  if (!season || !filename?.endsWith(".json")) throw new Error(`OpenFootball dataset path is invalid: ${path}`);

  const competitionId = `openfootball:${filename.slice(0, -5).toLowerCase()}`;
  const competitionName = cleanText(root.name, 120) || filename.slice(0, -5);
  const teams = new Map<string, { id: string; name: string }>();
  const matches: SportsMatch[] = [];

  root.matches.forEach((value, index) => {
    const raw = record(value);
    if (!raw) return;
    const home = cleanText(raw.team1);
    const away = cleanText(raw.team2);
    const date = cleanText(raw.date, 10);
    if (!home || !away || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(`${date}T00:00:00Z`))) return;
    const homeId = stableId("openfootball-team", home);
    const awayId = stableId("openfootball-team", away);
    teams.set(homeId, { id: homeId, name: home });
    teams.set(awayId, { id: awayId, name: away });
    const score = record(raw.score);
    const fullTime = scorePair(score?.ft);
    const halfTime = scorePair(score?.ht);
    const time = /^\d{2}:\d{2}$/.test(cleanText(raw.time, 5)) ? cleanText(raw.time, 5) : "12:00";
    const scheduledAt = new Date(`${date}T${time}:00Z`);
    const state = fullTime
      ? "completed"
      : scheduledAt.getTime() < Date.now()
        ? "postponed"
        : "upcoming";
    const matchId = createHash("sha256")
      .update(`${path}|${cleanText(raw.round)}|${date}|${homeId}|${awayId}|${index}`)
      .digest("hex");
    matches.push({
      id: `openfootball:${matchId}`,
      provider: "openfootball",
      sport: "football",
      competition: { id: competitionId, name: competitionName },
      teams: [
        { id: homeId, name: home, shortName: home.slice(0, 3).toUpperCase() },
        { id: awayId, name: away, shortName: away.slice(0, 3).toUpperCase() },
      ],
      state,
      statusText: fullTime
        ? "Full Time"
        : state === "postponed"
          ? "Past fixture · result unavailable"
          : "Fixture",
      scheduledAt: scheduledAt.toISOString(),
      scores: [
        { label: "Home", ...(fullTime ? { value: String(fullTime[0]) } : {}) },
        { label: "Away", ...(fullTime ? { value: String(fullTime[1]) } : {}) },
      ],
      ...(fullTime && fullTime[0] !== fullTime[1]
        ? { winnerTeamId: fullTime[0] > fullTime[1] ? homeId : awayId }
        : {}),
      details: {
        ...(halfTime ? { statistics: { "Half-time home": halfTime[0], "Half-time away": halfTime[1] } } : {}),
        commentary: [],
        lineups: [],
      },
    });
  });

  if (!matches.length) throw new Error(`OpenFootball dataset ${path} contains no valid fixtures.`);
  return { path, season, competitionId, competitionName, matches, teams: [...teams.values()] };
}

export async function fetchOpenFootballDatasets(
  knownTreeSha?: string,
  signal?: AbortSignal,
  knownDatasetHashes: Record<string, string> = {},
): Promise<{ treeSha: string; unchanged: boolean; datasetHashes: Record<string, string>; datasets: OpenFootballDataset[] }> {
  const treeResponse = await fetch(TREE_URL, {
    signal,
    headers: { accept: "application/vnd.github+json", "user-agent": "GoodMorningIndian-SportsCentre" },
  });
  if (!treeResponse.ok) throw new Error(`OpenFootball catalog request failed (${treeResponse.status}).`);
  const contentLength = Number(treeResponse.headers.get("content-length") ?? 0);
  if (contentLength > MAX_TREE_BYTES) throw new Error("OpenFootball catalog exceeds the configured size limit.");
  const tree = record(await treeResponse.json());
  if (typeof tree?.sha !== "string" || !Array.isArray(tree.tree)) throw new Error("OpenFootball catalog response is invalid.");
  if (tree.truncated === true) throw new Error("OpenFootball catalog was truncated; no partial import was applied.");
  if (tree.sha === knownTreeSha) {
    return { treeSha: tree.sha, unchanged: true, datasetHashes: knownDatasetHashes, datasets: [] };
  }

  const files = tree.tree.flatMap((entry) => {
    const item = record(entry);
    return typeof item?.path === "string" &&
      /^\d{4}(?:-\d{2})?\/[^/]+\.json$/.test(item.path) &&
      item.type === "blob" && typeof item.sha === "string"
      ? [{ path: item.path, sha: item.sha }]
      : [];
  });
  if (!files.length || files.length > 5000) throw new Error("OpenFootball catalog has an unexpected dataset count.");
  const datasetHashes = Object.fromEntries(files.map(({ path, sha }) => [path, sha]));
  const changedFiles = files.filter(({ path, sha }) => knownDatasetHashes[path] !== sha);

  const datasets: OpenFootballDataset[] = [];
  const batchSize = 4;
  for (let index = 0; index < changedFiles.length; index += batchSize) {
    const batch = await Promise.all(changedFiles.slice(index, index + batchSize).map(async ({ path, sha }) => {
      const response = await fetch(`${RAW_BASE}${path.split("/").map(encodeURIComponent).join("/")}`, {
        signal,
        headers: { accept: "application/json" },
      });
      if (!response.ok) throw new Error(`OpenFootball dataset ${path} request failed (${response.status}).`);
      const size = Number(response.headers.get("content-length") ?? 0);
      if (size > MAX_DATASET_BYTES) throw new Error(`OpenFootball dataset ${path} exceeds the size limit.`);
      const text = await response.text();
      if (Buffer.byteLength(text, "utf8") > MAX_DATASET_BYTES) throw new Error(`OpenFootball dataset ${path} exceeds the size limit.`);
      return { ...normalizeOpenFootballDataset(path, JSON.parse(text) as unknown), blobSha: sha };
    }));
    datasets.push(...batch);
  }
  return { treeSha: tree.sha, unchanged: changedFiles.length === 0, datasetHashes, datasets };
}
