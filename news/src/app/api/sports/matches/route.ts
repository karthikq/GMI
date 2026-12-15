import { getSportsMatches } from "@/lib/sports/service";
import { sportsDataEnabled, sportsDataUnavailableResponse } from "@/lib/sports/feature";
import { isSport, type MatchState } from "@/lib/sports/types";

const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

export async function GET(request: Request) {
  if (!sportsDataEnabled()) return sportsDataUnavailableResponse();
  const url = new URL(request.url);
  const sport = url.searchParams.get("sport") ?? "cricket";
  if (!isSport(sport)) return Response.json({ error: "Unknown sport." }, { status: 400 });

  const rawState = url.searchParams.get("status") ?? "live";
  const state = rawState === "results" ? "completed" : rawState;
  if (!["live", "upcoming", "completed", "all"].includes(state)) {
    return Response.json({ error: "Unknown match status." }, { status: 400 });
  }
  const competition = url.searchParams.get("competition") ?? undefined;
  const date = url.searchParams.get("date") ?? undefined;
  if (date && !isDate(date)) return Response.json({ error: "Date must use YYYY-MM-DD." }, { status: 400 });
  const rawPage = Number(url.searchParams.get("page") ?? 1);
  if (!Number.isInteger(rawPage) || rawPage < 1) return Response.json({ error: "Page must be a positive integer." }, { status: 400 });
  const teamIds = (url.searchParams.get("teamIds") ?? "")
    .split(",")
    .map((id) => id.trim().slice(0, 100))
    .filter(Boolean)
    .slice(0, 25);
  const competitionIds = (url.searchParams.get("competitionIds") ?? "")
    .split(",")
    .map((id) => id.trim().slice(0, 100))
    .filter(Boolean)
    .slice(0, 25);

  try {
    const feed = await getSportsMatches({
      sport,
      state: state as MatchState | "all",
      ...(competition ? { competition: competition.slice(0, 100) } : {}),
      ...(date ? { date } : {}),
      ...(teamIds.length ? { teamIds } : {}),
      ...(competitionIds.length ? { competitionIds } : {}),
      page: Math.min(rawPage, 1_000_000),
    });
    if (feed.error && !feed.matches.length && !feed.stale) {
      return Response.json(feed, { status: 503 });
    }
    return Response.json(feed, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("[sports] match feed failed:", error);
    return Response.json(
      { error: error instanceof Error ? error.message : "Sports data is temporarily unavailable." },
      { status: 502 },
    );
  }
}
