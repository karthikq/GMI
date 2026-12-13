import { collections, connect } from "@/lib/db";
import { readJson, requireSportsEditor, isResponse, audit } from "@/lib/notifications/http";
import { createManualMatch } from "@/lib/sports/manual";

export async function GET(request: Request) {
  const user = await requireSportsEditor();
  if (isResponse(user)) return user;
  await connect();
  const url = new URL(request.url);
  const page = Math.min(1_000_000, Math.max(1, Math.floor(Number(url.searchParams.get("page")) || 1)));
  const pageSize = 10;
  const query = { provider: "manual" as const };
  const [matches, totalMatches] = await Promise.all([
    collections.sportsMatches.find(query)
      .sort({ scheduledAt: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .toArray(),
    collections.sportsMatches.countDocuments(query),
  ]);
  return Response.json({ matches, page, pageSize, totalMatches, totalPages: Math.ceil(totalMatches / pageSize) });
}

export async function POST(request: Request) {
  const user = await requireSportsEditor();
  if (isResponse(user)) return user;
  const body = await readJson(request);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "Match details are required." }, { status: 400 });
  }
  const created = createManualMatch(body as Parameters<typeof createManualMatch>[0], user.id);
  if ("error" in created) return Response.json({ error: created.error }, { status: 400 });

  await connect();
  const now = new Date();
  await collections.sportsMatches.insertOne({
    _id: created.match.id,
    sport: created.match.sport,
    provider: "manual",
    competitionId: created.match.competition.id,
    state: created.match.state,
    scheduledAt: new Date(created.match.scheduledAt),
    match: created.match,
    manualData: created.manualData as unknown as Record<string, unknown>,
    updatedAt: now,
  });
  const teams = created.match.teams;
  await collections.sportsTeams.bulkWrite(teams.map((team) => ({
    updateOne: {
      filter: { _id: team.id },
      update: { $set: { _id: team.id, sport: created.match.sport, name: team.name, source: "manual", updatedAt: now } },
      upsert: true,
    },
  })), { ordered: false });
  for (const [teamId, playerNames] of Object.entries(created.manualData.teamPlayers)) {
    if (!playerNames.length) continue;
    await collections.sportsPlayers.bulkWrite(playerNames.map((name) => {
      const id = `manual-player:${name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || teamId}`;
      return {
        updateOne: {
          filter: { _id: id },
          update: { $set: { _id: id, sport: created.match.sport, name, updatedAt: now }, $setOnInsert: { teamId } },
          upsert: true,
        },
      };
    }), { ordered: false });
  }
  await audit(user, "sports.manual.create", created.match.id, created.match.sport);
  return Response.json({ match: created.match }, { status: 201 });
}
