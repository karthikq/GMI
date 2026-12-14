import { getSportsTeamProfile } from "@/lib/sports/catalog";
import { isSport } from "@/lib/sports/types";
import { sportsDataEnabled, sportsDataUnavailableResponse } from "@/lib/sports/feature";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sportsDataEnabled()) return sportsDataUnavailableResponse();
  const { id } = await params;
  const url = new URL(request.url);
  const sport = url.searchParams.get("sport") ?? "";
  const opponent = url.searchParams.get("opponent") ?? undefined;
  const page = Number(url.searchParams.get("page") ?? 1);
  if (!id || id.length > 160 || !isSport(sport) || !Number.isInteger(page) || page < 1 ||
    (opponent && opponent.length > 160)) {
    return Response.json({ error: "Invalid team profile request." }, { status: 400 });
  }
  try {
    const profile = await getSportsTeamProfile(id, sport, opponent, page);
    if (!profile) return Response.json({ error: "Team profile not found." }, { status: 404 });
    return Response.json(profile, { headers: { "Cache-Control": "public, max-age=120, stale-while-revalidate=600" } });
  } catch (error) {
    console.error("[sports] team profile query failed:", error);
    return Response.json({ error: "Team profile is temporarily unavailable." }, { status: 502 });
  }
}
