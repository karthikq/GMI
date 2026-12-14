import { getCricketPlayerProfile } from "@/lib/sports/catalog";
import { sportsDataEnabled, sportsDataUnavailableResponse } from "@/lib/sports/feature";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sportsDataEnabled()) return sportsDataUnavailableResponse();
  const { id } = await params;
  const page = Number(new URL(request.url).searchParams.get("page") ?? 1);
  if (!id || id.length > 160 || !Number.isInteger(page) || page < 1) {
    return Response.json({ error: "Invalid player profile request." }, { status: 400 });
  }
  try {
    const profile = await getCricketPlayerProfile(id, page);
    if (!profile) return Response.json({ error: "Cricket player profile not found." }, { status: 404 });
    return Response.json(profile, { headers: { "Cache-Control": "public, max-age=120, stale-while-revalidate=600" } });
  } catch (error) {
    console.error("[sports] player profile query failed:", error);
    return Response.json({ error: "Player profile is temporarily unavailable." }, { status: 502 });
  }
}
