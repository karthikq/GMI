import { collections, connect, type SportsCacheDoc, type SportsUsageDoc } from "../db";
import { MongoServerError, ObjectId } from "mongodb";
import { randomUUID } from "node:crypto";
import {
  DEFAULT_SPORTS_CONFIG,
  type MatchState,
  type ProviderName,
  type Sport,
  type SportsConfig,
  type SportsFeed,
  type SportsMatch,
} from "./types";
import { fetchCricketMatches } from "./providers/cricket";
import { fetchFootballMatches } from "./providers/football";
import { syncCricsheetData, syncOpenFootballData } from "./sync";
import { sportsDataEnabled } from "./feature";

type LegacyProvider = "cricketdata" | "api-football";
const cache = collections.sportsData;
const configCollection = collections.sportsSettings;
const usage = collections.sportsUsage;
const locks = collections.sportsLocks;
const inFlight = new Map<string, Promise<SportsFeed>>();
const nextAllowedAt = new Map<LegacyProvider, number>();
const retryAttempt = new Map<LegacyProvider, number>();

const providerFor = (sport: Sport): LegacyProvider | null =>
  sport === "cricket" ? "cricketdata" : sport === "football" ? "api-football" : null;
const apiKeyFor = (provider: LegacyProvider) =>
  provider === "cricketdata" ? process.env.CRICKETDATA_API_KEY : process.env.API_FOOTBALL_KEY;
const commercialLicenseConfirmed = (provider: LegacyProvider) =>
  (provider === "cricketdata"
    ? process.env.CRICKETDATA_COMMERCIAL_LICENSE_CONFIRMED
    : process.env.API_FOOTBALL_COMMERCIAL_LICENSE_CONFIRMED) === "true";
const dailyLimitFor = (provider: LegacyProvider) => {
  const providerLimit = provider === "cricketdata"
    ? process.env.CRICKETDATA_DAILY_REQUEST_LIMIT
    : process.env.API_FOOTBALL_DAILY_REQUEST_LIMIT;
  return Math.min(10000, Math.max(1, Number(providerLimit) || Number(process.env.SPORTS_PROVIDER_MAX_REQUESTS_PER_DAY) || 100));
};

export async function getSportsConfig(): Promise<SportsConfig> {
  await connect();
  const saved = await configCollection.findOne({ _id: "sports-config" });
  return sanitizeSportsConfig(saved?.value);
}

function sanitizeSportsConfig(value: unknown): SportsConfig {
  if (!value || typeof value !== "object") return structuredClone(DEFAULT_SPORTS_CONFIG);
  const raw = value as Partial<SportsConfig>;
  const enabledSports = Array.isArray(raw.enabledSports)
    ? raw.enabledSports.filter((sport): sport is Sport =>
        ["cricket", "football", "tennis", "formula-1", "badminton", "kabaddi"].includes(String(sport)),
      )
    : DEFAULT_SPORTS_CONFIG.enabledSports;
  const providers = Object.fromEntries(
    (Object.keys(DEFAULT_SPORTS_CONFIG.providers) as ProviderName[]).map((provider) => [
      provider,
      { enabled: raw.providers?.[provider]?.enabled ?? DEFAULT_SPORTS_CONFIG.providers[provider].enabled },
    ]),
  ) as SportsConfig["providers"];
  const competitions = Array.isArray(raw.competitions)
    ? raw.competitions.flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const competition = item as SportsConfig["competitions"][number];
        if (
          typeof competition.id !== "string" ||
          typeof competition.name !== "string" ||
          !["cricket", "football", "tennis", "formula-1", "badminton", "kabaddi"].includes(competition.sport)
        ) return [];
        return [{
          id: competition.id.slice(0, 100),
          name: competition.name.slice(0, 100),
          sport: competition.sport,
          enabled: competition.enabled !== false,
        }];
      })
    : [];
  const intervals = raw.refreshIntervals;
  const clamp = (input: unknown, fallback: number, min: number, max: number) => {
    const value = Number(input);
    return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.floor(value))) : fallback;
  };
  return {
    homepageSections: {
      showOnFieldToday: raw.homepageSections?.showOnFieldToday !== false,
      showFootballHighlights: raw.homepageSections?.showFootballHighlights !== false,
    },
    enabledSports: [...new Set(enabledSports)],
    providers,
    competitions,
    refreshIntervals: {
      live: clamp(intervals?.live, 30, 15, 300),
      upcoming: clamp(intervals?.upcoming, 300, 60, 3600),
      results: clamp(intervals?.results, 900, 60, 86400),
    },
    automaticSync: {
      enabled: raw.automaticSync?.enabled !== false,
      intervalHours: clamp(raw.automaticSync?.intervalHours, 6, 1, 24),
    },
  };
}

export async function saveSportsConfig(input: unknown): Promise<SportsConfig> {
  await connect();
  const value = sanitizeSportsConfig(input);
  await configCollection.updateOne(
    { _id: "sports-config" },
    { $set: { value, updatedAt: new Date() } },
    { upsert: true },
  );
  return value;
}

function cacheKey(sport: Sport, state: MatchState | "all"): string {
  return `matches:${sport}:${state}`;
}

function periodFor(state: MatchState, config: SportsConfig): number {
  const seconds = state === "live"
    ? config.refreshIntervals.live
    : state === "upcoming"
      ? config.refreshIntervals.upcoming
      : config.refreshIntervals.results;
  return seconds * 1000;
}

function filterMatches(matches: SportsMatch[], state: MatchState | "all"): SportsMatch[] {
  return matches.filter((match) => state === "all" || match.state === state);
}

function scoreFingerprint(match: SportsMatch): string {
  return match.sport === "football"
    ? match.scores.map((score) => score.value ?? "").join("-")
    : match.scores.map((score) => `${score.runs ?? ""}/${score.wickets ?? ""}`).join("-");
}

function eventChanges(previous: SportsMatch[], current: SportsMatch[]) {
  const priorById = new Map(previous.map((match) => [match.id, match]));
  const events: Array<{ match: SportsMatch; type: "start" | "goal" | "wicket" | "result" }> = [];
  for (const match of current) {
    const prior = priorById.get(match.id);
    if (!prior) continue;
    if (prior.state !== "live" && match.state === "live") events.push({ match, type: "start" });
    if (match.state === "live" && scoreFingerprint(prior) !== scoreFingerprint(match)) {
      if (match.sport === "football") {
        events.push({ match, type: "goal" });
      } else {
        const oldWickets = prior.scores.reduce((sum, score) => sum + (score.wickets ?? 0), 0);
        const newWickets = match.scores.reduce((sum, score) => sum + (score.wickets ?? 0), 0);
        if (newWickets > oldWickets) events.push({ match, type: "wicket" });
      }
    }
    if (prior.state !== "completed" && match.state === "completed") events.push({ match, type: "result" });
  }
  return events;
}

async function notifySportsFollowers(
  match: SportsMatch,
  type: "start" | "goal" | "wicket" | "result",
): Promise<void> {
  const targetIds = [...match.teams.map((team) => team.id), match.competition.id];
  const followers = await collections.follows.find({
    targetType: { $in: ["sports-team", "sports-competition"] },
    targetId: { $in: targetIds },
    $or: [{ "notifications.inApp": true }, { "notifications.push": true }],
  }).project({ userId: 1 }).toArray();
  const userIds = [...new Set(followers
    .map((follow) => String(follow.userId))
    .filter((id) => ObjectId.isValid(id)))];
  if (!userIds.length) return;

  const fingerprint = type === "start" ? "start" : type === "result"
    ? `result-${scoreFingerprint(match)}-${match.winnerTeamId ?? "draw"}`
    : `${type}-${scoreFingerprint(match)}`;
  const eventKey = `sports:${match.sport}:${match.id}:${fingerprint}`;
  const existing = await collections.notificationCampaigns.findOne({ "meta.sportsEventKey": eventKey });
  if (existing) {
    if (["DRAFT", "PENDING_APPROVAL", "SCHEDULED"].includes(existing.status)) {
      const { queueCampaign } = await import("../notifications/engine");
      const result = await queueCampaign(String(existing._id), new Date());
      if ("error" in result) throw new Error(result.error);
    }
    return;
  }

  const title = type === "start" ? `Match started: ${match.teams[0].name} vs ${match.teams[1].name}`
    : type === "goal" ? `Goal: ${match.teams[0].name} vs ${match.teams[1].name}`
      : type === "wicket" ? `Wicket: ${match.teams[0].name} vs ${match.teams[1].name}`
        : `Result: ${match.teams[0].name} vs ${match.teams[1].name}`;
  const scoreText = match.sport === "football"
    ? `${match.teams[0].shortName} ${match.scores[0]?.value ?? "—"} – ${match.scores[1]?.value ?? "—"} ${match.teams[1].shortName}`
    : match.scores.map((score) => `${score.runs ?? "—"}/${score.wickets ?? "—"}${score.overs === undefined ? "" : ` (${score.overs})`}`).join(" · ");
  const { createCampaign, queueCampaign, sanitizeCampaignInput } = await import("../notifications/engine");
  const clean = sanitizeCampaignInput({
    name: title,
    type: "LIVE_COVERAGE",
    priority: "HIGH",
    content: {
      title,
      body: `${scoreText} · ${match.competition.name}`,
      url: `/sports/match/${encodeURIComponent(match.id)}?sport=${match.sport}`,
    },
    audience: { kind: "users", userIds },
    channels: ["IN_APP", "WEB_PUSH"],
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    timeZone: "Asia/Kolkata",
  });
  if ("error" in clean) throw new Error(clean.error);
  clean.meta = { sportsEventKey: eventKey, sportsMatchId: match.id, sportsEventType: type };
  const created = await createCampaign(clean, {
    id: "sports-system",
    email: "sports-system@gmi.local",
    name: "Sports Centre",
  });
  if ("error" in created) throw new Error(created.error);
  const queued = await queueCampaign(created.id, new Date());
  if ("error" in queued) throw new Error(queued.error);
}

async function trackRequest(provider: LegacyProvider): Promise<void> {
  const date = new Date().toISOString().slice(0, 10);
  const maxDaily = dailyLimitFor(provider);
  try {
    const result = await usage.updateOne(
      { _id: `${provider}:${date}`, requests: { $lt: maxDaily } },
      { $setOnInsert: { provider, date }, $inc: { requests: 1 } },
      { upsert: true },
    );
    if (!result.modifiedCount && !result.upsertedCount) {
      throw new Error(`${provider} daily request limit reached.`);
    }
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) {
      const current = await usage.findOne({ _id: `${provider}:${date}` });
      if ((current?.requests ?? 0) < maxDaily) return trackRequest(provider);
      throw new Error(`${provider} daily request limit reached.`);
    }
    throw error;
  }
}

async function requestProvider(provider: LegacyProvider): Promise<SportsMatch[]> {
  const key = apiKeyFor(provider);
  if (!key) throw new Error(`${provider} API key is not configured.`);
  const delay = Math.max(0, (nextAllowedAt.get(provider) ?? 0) - Date.now());
  if (delay) await new Promise((resolve) => setTimeout(resolve, delay));

  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await trackRequest(provider);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    try {
      const matches = provider === "cricketdata"
        ? await fetchCricketMatches(key, controller.signal)
        : await fetchFootballMatches(key, controller.signal);
      retryAttempt.delete(provider);
      nextAllowedAt.set(provider, Date.now() + 1000);
      return matches;
    } catch (error) {
      lastError = error;
      if (error instanceof Error && /request failed \(4\d\d\)/.test(error.message)) break;
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
    } finally {
      clearTimeout(timeout);
    }
  }
  const backoff = Math.min(5 * 60_000, 1000 * 2 ** (retryAttempt.get(provider) ?? 0));
  retryAttempt.set(provider, Math.min(8, (retryAttempt.get(provider) ?? 0) + 1));
  nextAllowedAt.set(provider, Date.now() + backoff);
  throw lastError instanceof Error ? lastError : new Error("Sports provider request failed.");
}

async function loadAndCache(
  sport: Sport,
  state: MatchState | "all",
  provider: LegacyProvider,
  config: SportsConfig,
): Promise<SportsFeed> {
  const key = `${provider}:${sport}`;
  const existing = inFlight.get(key);
  if (existing) {
    const feed = await existing;
    return { ...feed, matches: filterMatches(feed.matches, state) };
  }

  const task = (async (): Promise<SportsFeed> => {
    const lockId = `${provider}:${sport}`;
    const token = randomUUID();
    const startedAt = Date.now();
    let ownsLock = false;
    try {
      try {
        const result = await locks.updateOne(
          { _id: lockId, $or: [{ leaseExpiresAt: { $lte: new Date() } }, { leaseExpiresAt: { $exists: false } }] },
          {
            $set: { token, leaseExpiresAt: new Date(Date.now() + 30_000) },
            $setOnInsert: { createdAt: new Date() },
          },
          { upsert: true },
        );
        ownsLock = result.modifiedCount === 1 || result.upsertedCount === 1;
      } catch (error) {
        if (!(error instanceof MongoServerError) || error.code !== 11000) throw error;
      }

      if (!ownsLock) {
        for (let attempt = 0; attempt < 40; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 250));
          const shared = await cache.findOne({ _id: cacheKey(sport, "all") }) as SportsCacheDoc | null;
          if (shared && shared.updatedAt.getTime() >= startedAt) {
            return {
              matches: filterMatches(shared.matches, state),
              lastUpdated: shared.updatedAt.toISOString(),
              stale: false,
              provider,
              refreshIntervalSeconds: config.refreshIntervals.live,
            };
          }
        }
        throw new Error("Another server is refreshing this sports feed. Try again shortly.");
      }

      const matches = await requestProvider(provider);
      const now = new Date();
      const cachedBefore = await cache.findOne({ _id: cacheKey(sport, "all") }) as SportsCacheDoc | null;
      const warnings: string[] = [];
      if (cachedBefore) {
        for (const event of eventChanges(cachedBefore.matches, matches)) {
          try {
            await notifySportsFollowers(event.match, event.type);
          } catch (error) {
            const warning = error instanceof Error ? error.message : "Sports notification could not be queued.";
            warnings.push(warning);
            console.error("[sports] follower notification failed:", warning);
          }
        }
      }
      await cache.updateOne(
        { _id: cacheKey(sport, "all") },
        { $set: { matches, updatedAt: now, provider } },
        { upsert: true },
      );
      if (matches.length) {
        await collections.sportsMatches.bulkWrite(matches.map((match) => ({
          updateOne: {
            filter: { _id: match.id },
            update: {
              $set: {
                _id: match.id,
                sport: match.sport,
                provider,
                competitionId: match.competition.id,
                state: match.state,
                scheduledAt: new Date(match.scheduledAt),
                match,
                updatedAt: now,
              },
            },
            upsert: true,
          },
        })), { ordered: false });
      }
      await settlePredictionWinners(matches);
      const disabledCompetitions = new Set(
        config.competitions
          .filter((competition) => competition.sport === sport && !competition.enabled)
          .map((competition) => competition.id),
      );
      const availableMatches = matches.filter((match) => !disabledCompetitions.has(match.competition.id));
      return {
        matches: filterMatches(availableMatches, state),
        lastUpdated: now.toISOString(),
        stale: false,
        provider,
        ...(warnings.length ? { warnings } : {}),
        refreshIntervalSeconds: config.refreshIntervals.live,
      };
    } finally {
      if (ownsLock) await locks.deleteOne({ _id: lockId, token });
    }
  })();
  inFlight.set(key, task);
  try {
    return await task;
  } finally {
    inFlight.delete(key);
  }
}

async function settlePredictionWinners(matches: SportsMatch[]): Promise<void> {
  for (const match of matches) {
    if (match.state !== "completed" || !match.winnerTeamId) continue;
    await collections.sportsPredictions.updateMany(
      { matchId: match.id, settledAt: { $exists: false } },
      {
        $set: {
          correct: false,
          settledAt: new Date(),
          winnerTeamId: match.winnerTeamId,
        },
      },
    );
    await collections.sportsPredictions.updateMany(
      { matchId: match.id, teamId: match.winnerTeamId, settledAt: { $exists: true } },
      { $set: { correct: true } },
    );
    const winners = await collections.sportsPredictions.find(
      { matchId: match.id, teamId: match.winnerTeamId, correct: true },
      { projection: { userId: 1 } },
    ).toArray();
    await Promise.all(winners.map((prediction) =>
      collections.users.updateOne(
        { _id: prediction.userId instanceof ObjectId ? prediction.userId : new ObjectId(String(prediction.userId)) },
        { $addToSet: { sportsPredictionBadges: match.id } },
      ),
    ));
  }
}

export async function getSportsMatches(options: {
  sport: Sport;
  state: MatchState | "all";
  competition?: string;
  date?: string;
  teamIds?: string[];
  competitionIds?: string[];
  page?: number;
}): Promise<SportsFeed> {
  if (!sportsDataEnabled()) throw new Error("Public sports data is disabled.");
  await connect();
  const config = await getSportsConfig();
  if (!config.enabledSports.includes(options.sport)) {
    return {
      matches: [],
      lastUpdated: new Date().toISOString(),
      stale: false,
      provider: "disabled",
      error: "This sport is not currently enabled.",
      refreshIntervalSeconds: config.refreshIntervals.live,
    };
  }

  const allowedProviders: ProviderName[] = [];
  if (config.providers.manual.enabled) allowedProviders.push("manual");
  if (options.sport === "football" && config.providers.openfootball.enabled) allowedProviders.push("openfootball");
  if (options.sport === "cricket" && config.providers.cricsheet.enabled) allowedProviders.push("cricsheet");
  const legacyProvider = providerFor(options.sport);
  if (
    legacyProvider &&
    config.providers[legacyProvider].enabled &&
    commercialLicenseConfirmed(legacyProvider) &&
    apiKeyFor(legacyProvider)
  ) {
    allowedProviders.push(legacyProvider);
  }
  if (!allowedProviders.length) {
    return {
      matches: [],
      competitions: [],
      lastUpdated: new Date().toISOString(),
      stale: false,
      provider: "none",
      refreshIntervalSeconds: config.refreshIntervals.live,
      page: Math.max(1, options.page ?? 1),
      pageSize: 10,
      totalMatches: 0,
      totalPages: 0,
    };
  }

  const page = Math.min(1_000_000, Math.max(1, Math.floor(options.page ?? 1)));
  const pageSize = 10;
  const query: Record<string, unknown> = {
    sport: options.sport,
    provider: { $in: allowedProviders },
    ...(options.state !== "all" ? { state: options.state } : {}),
    ...(options.date ? {
      scheduledAt: {
        $gte: new Date(`${options.date}T00:00:00.000Z`),
        $lt: new Date(new Date(`${options.date}T00:00:00.000Z`).getTime() + 86_400_000),
      },
    } : {}),
  };
  const disabledCompetitions = new Set(
    config.competitions
      .filter((competition) => competition.sport === options.sport && !competition.enabled)
      .map((competition) => competition.id),
  );
  const constraints: Record<string, unknown>[] = [];
  if (disabledCompetitions.size) constraints.push({ competitionId: { $nin: [...disabledCompetitions] } });
  if (options.competition) constraints.push({ competitionId: options.competition });
  if (constraints.length) query.$and = constraints;
  if (options.teamIds?.length || options.competitionIds?.length) {
    const ors: Record<string, unknown>[] = [];
    if (options.teamIds?.length) ors.push({ "match.teams.id": { $in: options.teamIds } });
    if (options.competitionIds?.length) ors.push({ competitionId: { $in: options.competitionIds } });
    query.$or = ors;
  }
  if (options.state === "live") {
    constraints.push({
      $or: [
        { provider: "manual", updatedAt: { $gte: new Date(Date.now() - 3 * 60 * 60 * 1000) } },
        { provider: { $in: ["cricketdata", "api-football"] }, updatedAt: { $gte: new Date(Date.now() - 5 * 60 * 1000) } },
      ],
    });
    query.$and = constraints;
  }
  const sort = options.state === "completed" ? { scheduledAt: -1 as const } : { scheduledAt: 1 as const };
  const [totalMatches, rows, competitionRows] = await Promise.all([
    collections.sportsMatches.countDocuments(query),
    collections.sportsMatches.find(query).sort(sort).skip((page - 1) * pageSize).limit(pageSize).toArray(),
    collections.sportsMatches.aggregate<{ _id: string; name: string }>([
      { $match: { sport: options.sport, provider: { $in: allowedProviders }, competitionId: { $nin: [...disabledCompetitions] } } },
      { $group: { _id: "$competitionId", name: { $first: "$match.competition.name" } } },
      { $sort: { name: 1 } },
      { $limit: 500 },
    ]).toArray(),
  ]);
  const matches = rows.map((row) => {
    const liveMaxAge = row.provider === "manual" ? 3 * 60 * 60 * 1000 : 5 * 60 * 1000;
    return row.match.state === "live" && Date.now() - row.updatedAt.getTime() > liveMaxAge
      ? { ...row.match, state: "postponed" as const, statusText: "Live coverage update is no longer current" }
      : row.match;
  });
  const updatedAt = rows.reduce<Date | null>((latest, row) =>
    !latest || row.updatedAt > latest ? row.updatedAt : latest, null,
  );
  return {
    matches,
    competitions: competitionRows.map((row) => ({ id: row._id, name: row.name })),
    lastUpdated: updatedAt?.toISOString() ?? new Date().toISOString(),
    stale: false,
    provider: allowedProviders.join(","),
    refreshIntervalSeconds: config.refreshIntervals.live,
    page,
    pageSize,
    totalMatches,
    totalPages: Math.ceil(totalMatches / pageSize),
  };
}

export async function getSportsMatchById(id: string, sport: Sport): Promise<SportsFeed | null> {
  if (!sportsDataEnabled()) return null;
  await connect();
  const config = await getSportsConfig();
  if (!config.enabledSports.includes(sport)) return null;
  const row = await collections.sportsMatches.findOne({ _id: id, sport });
  const allowed = (provider: ProviderName) =>
    config.providers[provider].enabled &&
    (provider !== "cricketdata" && provider !== "api-football" ||
      commercialLicenseConfirmed(provider) && Boolean(apiKeyFor(provider)));
  if (row && !allowed(row.provider)) return null;
  if (!row) {
    const saved = await cache.findOne({ _id: cacheKey(sport, "all") }) as SportsCacheDoc | null;
    const match = saved?.matches.find((item) => item.id === id);
    const legacyProvider = providerFor(sport);
    if (!match || !legacyProvider || !allowed(legacyProvider)) return null;
    const stale = match.state === "live" && Date.now() - (saved?.updatedAt.getTime() ?? 0) > 5 * 60 * 1000;
    return {
      matches: [stale ? { ...match, state: "postponed", statusText: "Live coverage update is no longer current" } : match],
      lastUpdated: saved?.updatedAt.toISOString() ?? new Date().toISOString(),
      stale,
      provider: match.provider,
      refreshIntervalSeconds: 60,
      page: 1,
      pageSize: 10,
      totalMatches: 1,
      totalPages: 1,
    };
  }
  const match = row.match;
  const liveMaxAge = row.provider === "manual" ? 3 * 60 * 60 * 1000 : 5 * 60 * 1000;
  const staleLive = match.state === "live" && Date.now() - row.updatedAt.getTime() > liveMaxAge;
  const visibleMatch = staleLive
    ? { ...match, state: "postponed" as const, statusText: "Live coverage update is no longer current" }
    : match;
  return {
    matches: [visibleMatch],
    lastUpdated: row.updatedAt.toISOString(),
    stale: staleLive,
    provider: row.provider,
    refreshIntervalSeconds: 60,
    page: 1,
    pageSize: 10,
    totalMatches: 1,
    totalPages: 1,
  };
}

export async function syncSportsData(force = false): Promise<{ synchronized: number; errors: string[]; skipped?: boolean }> {
  if (!sportsDataEnabled() && !force) return { synchronized: 0, errors: [], skipped: true };
  await connect();
  const config = await getSportsConfig();
  if (!force && !config.automaticSync.enabled) return { synchronized: 0, errors: [], skipped: true };

  const token = randomUUID();
  const lockId = "sports-data-sync";
  let ownsLock = false;
  try {
    const result = await locks.updateOne(
      { _id: lockId, $or: [{ leaseExpiresAt: { $lte: new Date() } }, { leaseExpiresAt: { $exists: false } }] },
      { $set: { token, leaseExpiresAt: new Date(Date.now() + 90 * 60 * 1000) }, $setOnInsert: { createdAt: new Date() } },
      { upsert: true },
    );
    ownsLock = result.modifiedCount === 1 || result.upsertedCount === 1;
  } catch (error) {
    if (!(error instanceof MongoServerError) || error.code !== 11000) throw error;
  }
  if (!ownsLock) return { synchronized: 0, errors: ["A sports data synchronization is already running."], skipped: true };

  let synchronized = 0;
  const errors: string[] = [];
  const intervalMs = config.automaticSync.intervalHours * 60 * 60 * 1000;
  const due = (lastSuccessfulAt?: Date) => force || !lastSuccessfulAt || Date.now() - lastSuccessfulAt.getTime() >= intervalMs;
  try {
    if (config.providers.openfootball.enabled) {
      const state = await collections.sportsSyncStates.findOne({ _id: "openfootball" });
      if (due(state?.lastSuccessfulAt)) {
        try {
          await syncOpenFootballData();
          synchronized += 1;
        } catch (error) {
          errors.push(`OpenFootball: ${error instanceof Error ? error.message : "Synchronization failed."}`);
        }
      }
    }
    if (config.providers.cricsheet.enabled) {
      const state = await collections.sportsSyncStates.findOne({ _id: "cricsheet" });
      if (due(state?.lastSuccessfulAt)) {
        try {
          await syncCricsheetData();
          synchronized += 1;
        } catch (error) {
          errors.push(`Cricsheet: ${error instanceof Error ? error.message : "Synchronization failed."}`);
        }
      }
    }

    for (const sport of config.enabledSports) {
      const provider = providerFor(sport);
      if (!provider || !config.providers[provider].enabled) continue;
      if (!commercialLicenseConfirmed(provider)) {
        errors.push(`${provider}: commercial publication license has not been confirmed.`);
        continue;
      }
      if (!apiKeyFor(provider)) {
        errors.push(`${provider}: API key is not configured.`);
        continue;
      }
      const saved = await cache.findOne({ _id: cacheKey(sport, "all") }) as SportsCacheDoc | null;
      const newestState = saved?.matches.some((match) => match.state === "live") ? "live" :
        saved?.matches.some((match) => match.state === "upcoming") ? "upcoming" : "completed";
      if (saved && Date.now() - saved.updatedAt.getTime() < periodFor(newestState, config)) continue;
      try {
        const feed = await loadAndCache(sport, "all", provider, config);
        if (feed.warnings?.length) errors.push(...feed.warnings.map((warning) => `${provider}: ${warning}`));
        synchronized += 1;
      } catch (error) {
        errors.push(`${provider}: ${error instanceof Error ? error.message : "Synchronization failed."}`);
      }
    }
  } finally {
    await locks.deleteOne({ _id: lockId, token });
  }

  await configCollection.updateOne(
    { _id: "sports-config" },
    { $set: { lastSync: { at: new Date(), synchronized, errors } } },
    { upsert: true },
  );
  return { synchronized, errors };
}

export async function getSportsAdminStatus() {
  await connect();
  const config = await getSportsConfig();
  const savedConfig = await configCollection.findOne({ _id: "sports-config" });
  const today = new Date().toISOString().slice(0, 10);
  const [cricketUsage, footballUsage, cricketCache, footballCache, syncStates, sourceStats, competitions] = await Promise.all([
    usage.findOne({ _id: `cricketdata:${today}` }) as Promise<SportsUsageDoc | null>,
    usage.findOne({ _id: `api-football:${today}` }) as Promise<SportsUsageDoc | null>,
    cache.findOne({ _id: cacheKey("cricket", "all") }) as Promise<SportsCacheDoc | null>,
    cache.findOne({ _id: cacheKey("football", "all") }) as Promise<SportsCacheDoc | null>,
    collections.sportsSyncStates.find({}).toArray(),
    collections.sportsMatches.aggregate<{
      _id: string;
      matches: number;
      live: number;
      competitions: string[];
      seasons: string[];
    }>([
      { $group: {
        _id: "$provider",
        matches: { $sum: 1 },
        live: { $sum: { $cond: [{ $eq: ["$state", "live"] }, 1, 0] } },
        competitions: { $addToSet: "$competitionId" },
        seasons: { $addToSet: "$season" },
      } },
    ]).toArray(),
    collections.sportsMatches.aggregate<{ _id: string; name: string; sport: Sport }>([
      { $group: { _id: "$competitionId", name: { $first: "$match.competition.name" }, sport: { $first: "$sport" } } },
      { $sort: { name: 1 } },
      { $limit: 1000 },
    ]).toArray(),
  ]);
  const statsByProvider = new Map(sourceStats.map((row) => [row._id, row]));
  const syncByProvider = new Map(syncStates.map((row) => [row._id, row]));
  const dataProviderStatus = (id: "openfootball" | "cricsheet" | "manual", name: string, source: string, license: string) => {
    const stats = statsByProvider.get(id);
    const sync = syncByProvider.get(id);
    return {
      id,
      name,
      source,
      license,
      configured: true,
      licensed: true,
      enabled: config.providers[id].enabled,
      status: id === "manual" ? "editor-managed" : sync?.status ?? "never-synced",
      totalImportedMatches: stats?.matches ?? 0,
      activeMatches: stats?.live ?? 0,
      availableCompetitions: stats?.competitions ?? [],
      importedSeasons: (stats?.seasons ?? []).filter((season): season is string => typeof season === "string").sort(),
      lastSuccessfulSync: sync?.lastSuccessfulAt?.toISOString() ?? null,
      synchronizationError: sync?.error ?? null,
    };
  };
  const legacyStatus = (
    id: LegacyProvider,
    name: string,
    requestsToday: number,
    dailyLimit: number,
    saved: SportsCacheDoc | null,
  ) => {
    const stats = statsByProvider.get(id);
    return {
      id,
      name,
      source: id === "cricketdata" ? "CricketData current-match API" : "API-Football live fixtures API",
      license: "Commercial plan; operator confirmation required",
      configured: Boolean(apiKeyFor(id)),
      licensed: commercialLicenseConfirmed(id),
      enabled: config.providers[id].enabled,
      status: !apiKeyFor(id) ? "missing-credentials" : commercialLicenseConfirmed(id) ? "configured" : "license-confirmation-required",
      requestsToday,
      dailyLimit,
      totalImportedMatches: stats?.matches ?? 0,
      activeMatches: saved?.matches.filter((match) => match.state === "live").length ?? 0,
      availableCompetitions: stats?.competitions ?? [],
      importedSeasons: [],
      lastSuccessfulSync: saved?.updatedAt?.toISOString() ?? null,
      synchronizationError: null,
    };
  };
  return {
    config,
    lastSync: savedConfig?.lastSync ? {
      at: savedConfig.lastSync.at.toISOString(),
      synchronized: savedConfig.lastSync.synchronized,
      errors: savedConfig.lastSync.errors,
    } : null,
    competitions: competitions.map((row) => ({ id: row._id, name: row.name, sport: row.sport })),
    providers: [
      dataProviderStatus("openfootball", "OpenFootball", "football.json datasets", "Public domain"),
      dataProviderStatus("cricsheet", "Cricsheet", "Cricsheet JSON ball-by-ball datasets", "ODC Attribution 1.0"),
      dataProviderStatus("manual", "Manual Match Manager", "Editor-entered live coverage", "Original reporting"),
      legacyStatus("cricketdata", "CricketData", cricketUsage?.requests ?? 0, dailyLimitFor("cricketdata"), cricketCache),
      legacyStatus("api-football", "API-Football", footballUsage?.requests ?? 0, dailyLimitFor("api-football"), footballCache),
    ],
  };
}
