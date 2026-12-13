import type { SportsMatch } from "../types";

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function numeric(value: unknown): number | undefined {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

function teamId(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function normalizeCricketMatches(payload: unknown): SportsMatch[] {
  const root = record(payload);
  if (!root || root.status !== "success" || !Array.isArray(root.data)) {
    throw new Error("CricketData returned an unexpected response.");
  }

  return root.data.flatMap((item): SportsMatch[] => {
    const match = record(item);
    if (!match || typeof match.id !== "string" || !Array.isArray(match.teams) || match.teams.length < 2) {
      return [];
    }

    const names = match.teams.map((name) => text(name)).filter(Boolean);
    if (names.length < 2) return [];
    const info = Array.isArray(match.teamInfo) ? match.teamInfo.map(record) : [];
    const teams = names.slice(0, 2).map((name) => {
      const team = info.find((candidate) => text(candidate?.name) === name);
      return {
        id: text(team?.id, teamId(name)),
        name,
        shortName: text(team?.shortname, name.slice(0, 3).toUpperCase()),
        ...(typeof team?.img === "string" && /^https:\/\//.test(team.img) ? { logo: team.img } : {}),
      };
    }) as SportsMatch["teams"];

    const innings = Array.isArray(match.score) ? match.score.map(record).filter(Boolean) : [];
    const scores = innings.flatMap((entry, index) => {
      if (!entry) return [];
      const runs = numeric(entry.r);
      const wickets = numeric(entry.w);
      const overs = numeric(entry.o);
      if (runs === undefined) return [];
      return [{
        label: text(entry.inning, `Innings ${index + 1}`),
        runs,
        ...(wickets !== undefined ? { wickets } : {}),
        ...(overs !== undefined ? { overs } : {}),
      }];
    });
    const statusText = text(match.status, "Status unavailable");
    const ended = match.matchEnded === true;
    const started = match.matchStarted === true;
    const state = ended ? "completed" : started ? "live" : "upcoming";
    const winner = ended
      ? names.slice(0, 2).find((name) => statusText.toLowerCase().startsWith(`${name.toLowerCase()} won`))
      : undefined;
    const scheduledAt = text(match.dateTimeGMT, text(match.date));
    if (!scheduledAt || !Number.isFinite(Date.parse(scheduledAt))) return [];

    return [{
      id: match.id,
      provider: "cricketdata",
      sport: "cricket",
      competition: {
        id: text(match.series_id, text(match.matchType, "cricket")),
        name: text(match.series, text(match.matchType, "Cricket")),
      },
      teams,
      state,
      statusText,
      scheduledAt: new Date(scheduledAt).toISOString(),
      ...(started ? { startedAt: new Date(scheduledAt).toISOString() } : {}),
      ...(typeof match.venue === "string" ? { venue: match.venue } : {}),
      ...(winner ? { winnerTeamId: text(info.find((team) => text(team?.name) === winner)?.id, teamId(winner)) } : {}),
      scores,
      details: {
        ...(numeric(match.currentRunRate) !== undefined ? { currentRunRate: numeric(match.currentRunRate) } : {}),
        ...(numeric(match.requiredRunRate) !== undefined ? { requiredRunRate: numeric(match.requiredRunRate) } : {}),
        ...(Array.isArray(match.score) ? { scorecard: match.score } : {}),
        ...(Array.isArray(match.fallOfWickets) ? { fallOfWickets: match.fallOfWickets } : {}),
        ...(Array.isArray(match.partnerships) ? { partnerships: match.partnerships } : {}),
        ...(Array.isArray(match.commentary) ? { commentary: match.commentary } : {}),
      },
    }];
  });
}

export async function fetchCricketMatches(apiKey: string, signal: AbortSignal): Promise<SportsMatch[]> {
  const url = new URL("https://api.cricapi.com/v1/currentMatches");
  url.searchParams.set("apikey", apiKey);
  url.searchParams.set("offset", "0");
  const response = await fetch(url, { signal, headers: { accept: "application/json" } });
  if (!response.ok) throw new Error(`CricketData request failed (${response.status}).`);
  return normalizeCricketMatches(await response.json());
}
