import { getCricketPlayerRankings } from "@/lib/sports/catalog";
import { sportsDataEnabled, sportsDataUnavailableResponse } from "@/lib/sports/feature";

export async function GET(request: Request) {
  if (!sportsDataEnabled()) return sportsDataUnavailableResponse();
  const sport = new URL(request.url).searchParams.get("sport");
  if (sport !== "cricket") return Response.json({ error: "Cricket rankings are not available for that sport." }, { status: 400 });
  try {
    return Response.json(await getCricketPlayerRankings(), {
      headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=900" },
    });
  } catch (error) {
    console.error("[sports] rankings query failed:", error);
    return Response.json({ error: "Player rankings are temporarily unavailable." }, { status: 502 });
  }
}
