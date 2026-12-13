import { collections, connect } from "@/lib/db";
import { isResponse, requireSportsEditor } from "@/lib/notifications/http";
import { isSport } from "@/lib/sports/types";

export async function GET(request: Request) {
  const user = await requireSportsEditor();
  if (isResponse(user)) return user;
  const sport = new URL(request.url).searchParams.get("sport") ?? "";
  if (sport !== "cricket" && sport !== "football" || !isSport(sport)) {
    return Response.json({ error: "Choose Cricket or Football." }, { status: 400 });
  }
  await connect();
  const teams = await collections.sportsTeams.find({ sport }, { projection: { _id: 1, name: 1 } })
    .sort({ name: 1 })
    .limit(1000)
    .toArray();
  return Response.json({ teams: teams.map((team) => ({ id: team._id, name: team.name })) });
}
