import { getSportsMatchById } from "@/lib/sports/service";
import { isSport } from "@/lib/sports/types";
import { sportsDataEnabled, sportsDataUnavailableResponse } from "@/lib/sports/feature";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sportsDataEnabled()) return sportsDataUnavailableResponse();
  const { id } = await params;
  const sport = new URL(request.url).searchParams.get("sport") ?? "";
  if (!isSport(sport) || !id || id.length > 100) {
    return Response.json({ error: "A valid match and sport are required." }, { status: 400 });
  }
  try {
    const feed = await getSportsMatchById(id, sport);
    if (!feed) return Response.json({ error: "Match not found in the sports feed." }, { status: 404 });
    return Response.json(feed);
  } catch (error) {
    console.error("[sports] match detail failed:", error);
    return Response.json({ error: error instanceof Error ? error.message : "Match details unavailable." }, { status: 502 });
  }
}
