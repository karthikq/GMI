import { collections, connect, type ImportedSportsMatchDoc, type SportsSyncStateDoc } from "../db";
import { extractCricsheetJson, normalizeCricsheetMatch } from "./providers/cricsheet";
import { fetchOpenFootballDatasets } from "./providers/openfootball";

const CRICSHEET_ROOT = "https://cricsheet.org/downloads/";
const BULK_SIZE = 200;

function chunks<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size));
  return result;
}

async function downloadCricsheetArchive(name: string): Promise<Uint8Array> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8 * 60_000);
  try {
    const response = await fetch(`${CRICSHEET_ROOT}${encodeURIComponent(name)}`, {
      signal: controller.signal,
      headers: { accept: "application/zip" },
    });
    if (!response.ok) throw new Error(`Cricsheet ${name} download failed (${response.status}).`);
    const length = Number(response.headers.get("content-length") ?? 0);
    if (length > 512 * 1024 * 1024) throw new Error("Cricsheet archive exceeds the 512 MB safety limit.");
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > 512 * 1024 * 1024) throw new Error("Cricsheet archive exceeds the 512 MB safety limit.");
    return bytes;
  } finally {
    clearTimeout(timeout);
  }
}

async function writeCricsheetBatch(
  entries: Array<{ name: string; json: unknown }>,
  updatedAt: Date,
): Promise<{ matches: number; competitions: Set<string>; seasons: Set<string> }> {
  const matches: Array<{ updateOne: { filter: { _id: string }; update: { $set: ImportedSportsMatchDoc }; upsert: true } }> = [];
  const teams = new Map<string, { id: string; name: string }>();
  const players = new Map<string, { id: string; name: string }>();
  const performances = new Map<string, ReturnType<typeof normalizeCricsheetMatch>["performances"][number]>();
  const competitions = new Set<string>();
  const seasons = new Set<string>();
  for (const entry of entries) {
    const parsed = normalizeCricsheetMatch(entry.json, entry.name);
    const { match } = parsed;
    const season = match.scheduledAt.slice(0, 4);
    competitions.add(match.competition.id);
    seasons.add(season);
    matches.push({
      updateOne: {
        filter: { _id: match.id },
        update: {
          $set: {
            _id: match.id,
            sport: "cricket",
            provider: "cricsheet",
            competitionId: match.competition.id,
            season,
            state: match.state,
            scheduledAt: new Date(match.scheduledAt),
            match,
            updatedAt,
          } as ImportedSportsMatchDoc,
        },
        upsert: true,
      },
    });
    for (const team of parsed.teams) teams.set(team.id, team);
    for (const player of parsed.players) players.set(player.id, { id: player.id, name: player.name });
    for (const performance of parsed.performances) performances.set(performance.id, performance);
  }

  if (matches.length) await collections.sportsMatches.bulkWrite(matches, { ordered: false });
  if (teams.size) await collections.sportsTeams.bulkWrite([...teams.values()].map((team) => ({
    updateOne: {
      filter: { _id: team.id },
      update: { $set: { _id: team.id, sport: "cricket", name: team.name, source: "cricsheet", updatedAt } },
      upsert: true,
    },
  })), { ordered: false });
  if (players.size) await collections.sportsPlayers.bulkWrite([...players.values()].map((player) => ({
    updateOne: {
      filter: { _id: player.id },
      update: { $set: { _id: player.id, sport: "cricket", name: player.name, updatedAt } },
      upsert: true,
    },
  })), { ordered: false });
  if (performances.size) await collections.sportsPlayerPerformances.bulkWrite([...performances.values()].map((performance) => ({
    updateOne: {
      filter: { _id: performance.id },
      update: { $set: { ...performance, sport: "cricket", scheduledAt: new Date(performance.scheduledAt) } },
      upsert: true,
    },
  })), { ordered: false });
  return { matches: matches.length, competitions, seasons };
}

async function setSyncState(
  provider: "openfootball" | "cricsheet",
  values: Partial<SportsSyncStateDoc>,
): Promise<void> {
  await collections.sportsSyncStates.updateOne(
    { _id: provider },
    { $set: { ...values, updatedAt: new Date() } },
    { upsert: true },
  );
}

export async function syncOpenFootballData(): Promise<{ imported: number; skipped: boolean }> {
  await connect();
  const provider = "openfootball";
  const previous = await collections.sportsSyncStates.findOne({ _id: provider }) as SportsSyncStateDoc | null;
  const startedAt = new Date();
  await setSyncState(provider, { status: "running", lastAttemptAt: startedAt, error: undefined });
  try {
    const result = await fetchOpenFootballDatasets(previous?.treeSha, undefined, previous?.datasetHashes);
    if (result.unchanged) {
      await setSyncState(provider, {
        status: "success",
        lastSuccessfulAt: new Date(),
        treeSha: result.treeSha,
        datasetHashes: result.datasetHashes,
        error: undefined,
      });
      return { imported: previous?.importedMatches ?? 0, skipped: true };
    }

    let imported = 0;
    const competitionNames = new Map<string, string>();
    const seasons = new Set(previous?.importedSeasons ?? []);
    const now = new Date();
    for (const dataset of result.datasets) {
      seasons.add(dataset.season);
      competitionNames.set(dataset.competitionId, dataset.competitionName);
      for (const batch of chunks(dataset.matches, BULK_SIZE)) {
        const operations = batch.map((match) => ({
          updateOne: {
            filter: { _id: match.id },
            update: {
              $set: {
                _id: match.id,
                sport: "football" as const,
                provider: "openfootball" as const,
                competitionId: match.competition.id,
                season: dataset.season,
                state: match.state,
                scheduledAt: new Date(match.scheduledAt),
                match,
                datasetHash: dataset.blobSha,
                updatedAt: now,
              },
            },
            upsert: true,
          },
        }));
        await collections.sportsMatches.bulkWrite(operations, { ordered: false });
        imported += batch.length;
      }
      if (dataset.teams.length) {
        await collections.sportsTeams.bulkWrite(dataset.teams.map((team) => ({
          updateOne: {
            filter: { _id: team.id },
            update: { $set: { _id: team.id, sport: "football", name: team.name, source: provider, updatedAt: now } },
            upsert: true,
          },
        })), { ordered: false });
      }
    }
    const total = await collections.sportsMatches.countDocuments({ provider: "openfootball" });
    await setSyncState(provider, {
      status: "success",
      lastSuccessfulAt: now,
      importedMatches: total,
      availableCompetitions: [...new Set([...(previous?.availableCompetitions ?? []), ...competitionNames.keys()])],
      importedSeasons: [...seasons].sort(),
      treeSha: result.treeSha,
      datasetHashes: result.datasetHashes,
      error: undefined,
    });
    return { imported, skipped: false };
  } catch (error) {
    const message = error instanceof Error ? error.message : "OpenFootball synchronization failed.";
    await setSyncState(provider, { status: "error", error: message });
    throw error;
  }
}

export async function syncCricsheetData(): Promise<{ imported: number; fullImport: boolean }> {
  await connect();
  const provider = "cricsheet";
  const previous = await collections.sportsSyncStates.findOne({ _id: provider }) as SportsSyncStateDoc | null;
  const startedAt = new Date();
  await setSyncState(provider, { status: "running", lastAttemptAt: startedAt, error: undefined });
  try {
    const fullImport = !previous?.fullImportCompletedAt;
    const archiveName = fullImport ? "all_json.zip" : "recently_added_7_json.zip";
    const zip = await downloadCricsheetArchive(archiveName);
    const entries = extractCricsheetJson(zip);
    let imported = 0;
    const competitions = new Set(previous?.availableCompetitions ?? []);
    const seasons = new Set(previous?.importedSeasons ?? []);
    const now = new Date();
    for (const batch of chunks(entries, BULK_SIZE)) {
      const result = await writeCricsheetBatch(batch, now);
      imported += result.matches;
      result.competitions.forEach((value) => competitions.add(value));
      result.seasons.forEach((value) => seasons.add(value));
    }
    const total = await collections.sportsMatches.countDocuments({ provider: "cricsheet" });
    await setSyncState(provider, {
      status: "success",
      lastSuccessfulAt: now,
      importedMatches: total,
      availableCompetitions: [...competitions],
      importedSeasons: [...seasons].sort(),
      ...(fullImport ? { fullImportCompletedAt: now } : {}),
      error: undefined,
    });
    return { imported, fullImport };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Cricsheet synchronization failed.";
    await setSyncState(provider, { status: "error", error: message });
    throw error;
  }
}
