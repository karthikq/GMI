import type { SportsMatch } from "../types";

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function normalizeFootballMatches(payload: unknown): SportsMatch[] {
  const root = record(payload);
  if (!root || !Array.isArray(root.response)) {
    throw new Error("API-Football returned an unexpected response.");
  }

  return root.response.flatMap((item): SportsMatch[] => {
    const match = record(item);
    const fixture = record(match?.fixture);
    const league = record(match?.league);
    const teams = record(match?.teams);
    const home = record(teams?.home);
    const away = record(teams?.away);
    const status = record(fixture?.status);
    const goals = record(match?.goals);
    const fixtureId = fixture?.id;
    const date = text(fixture?.date);
    if (
      !match ||
      !fixture ||
      typeof fixtureId !== "number" ||
      !home ||
      !away ||
      !date ||
      !Number.isFinite(Date.parse(date)) ||
      typeof home.name !== "string" ||
      typeof away.name !== "string"
    ) return [];

    const short = text(status?.short);
    const state = ["1H", "HT", "2H", "ET", "P", "LIVE"].includes(short)
      ? "live"
      : ["FT", "AET", "PEN"].includes(short)
        ? "completed"
        : ["PST", "CANC", "ABD", "AWD", "WO"].includes(short)
          ? "postponed"
          : "upcoming";
    const homeScore = numberOrNull(goals?.home);
    const awayScore = numberOrNull(goals?.away);
    const minute = numberOrNull(status?.elapsed);
    const asTeam = (team: Record<string, unknown>) => ({
      id: String(team.id ?? team.name),
      name: text(team.name),
      shortName: text(team.code, text(team.name).slice(0, 3).toUpperCase()),
      ...(typeof team.logo === "string" && /^https:\/\//.test(team.logo) ? { logo: team.logo } : {}),
    });

    return [{
      id: String(fixtureId),
      provider: "api-football",
      sport: "football",
      competition: {
        id: String(league?.id ?? "football"),
        name: text(league?.name, "Football"),
      },
      teams: [asTeam(home), asTeam(away)],
      state,
      statusText: text(status?.long, state === "live" ? "In progress" : state),
      scheduledAt: new Date(date).toISOString(),
      ...(state === "live" ? { minute: minute ?? undefined, startedAt: new Date(date).toISOString() } : {}),
      ...(state === "completed" && homeScore !== null && awayScore !== null && homeScore !== awayScore
        ? { winnerTeamId: homeScore > awayScore ? String(home.id ?? home.name) : String(away.id ?? away.name) }
        : {}),
      ...(typeof fixture.venue === "object" && fixture.venue
        ? { venue: text(record(fixture.venue)?.name) }
        : {}),
      scores: [
        { label: "Home", ...(homeScore !== null ? { value: String(homeScore) } : {}) },
        { label: "Away", ...(awayScore !== null ? { value: String(awayScore) } : {}) },
      ],
      details: {
        ...(Array.isArray(match.events) ? { events: match.events.flatMap((rawEvent) => {
          const event = record(rawEvent);
          const time = record(event?.time);
          const team = record(event?.team);
          const player = record(event?.player);
          if (!event) return [];
          return [{
            ...(numberOrNull(time?.elapsed) !== null ? { minute: numberOrNull(time?.elapsed) ?? undefined } : {}),
            type: text(event.type, "Event"),
            description: text(event.detail, text(event.type, "Match event")),
            ...(typeof team?.name === "string" ? { team: team.name } : {}),
            ...(typeof player?.name === "string" ? { player: player.name } : {}),
          }];
        }) } : {}),
        ...(Array.isArray(match.statistics) ? { statistics: Object.fromEntries(
          match.statistics.flatMap((entry) => {
            const stat = record(entry);
            return typeof stat?.type === "string" && (typeof stat.value === "number" || typeof stat.value === "string")
              ? [[stat.type, stat.value]]
              : [];
          }),
        ) } : {}),
        ...(Array.isArray(match.lineups) ? { lineups: match.lineups } : {}),
      },
    }];
  });
}

export async function fetchFootballMatches(apiKey: string, signal: AbortSignal): Promise<SportsMatch[]> {
  const response = await fetch("https://v3.football.api-sports.io/fixtures?live=all", {
    signal,
    headers: { accept: "application/json", "x-apisports-key": apiKey },
  });
  if (!response.ok) throw new Error(`API-Football request failed (${response.status}).`);
  return normalizeFootballMatches(await response.json());
}
