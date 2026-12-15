import { getFootballStandings } from "@/lib/sports/catalog";
import { sportsDataEnabled, sportsDataUnavailableResponse } from "@/lib/sports/feature";

export async function GET(request: Request) {
  if (!sportsDataEnabled()) return sportsDataUnavailableResponse();
  const url = new URL(request.url);
  const competition = url.searchParams.get("competition") ?? undefined;
  const season = url.searchParams.get("season") ?? undefined;
  if ((competition && competition.length > 120) || (season && !/^\d{4}(?:[-/]\d{2,4})?$/.test(season))) {
    return Response.json({ error: "Invalid competition or season." }, { status: 400 });
  }
  try {
    return Response.json(await getFootballStandings(competition, season), {
      headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=900" },
    });
  } catch (error) {
    console.error("[sports] standings query failed:", error);
    return Response.json({ error: "Standings are temporarily unavailable." }, { status: 502 });
  }
}
