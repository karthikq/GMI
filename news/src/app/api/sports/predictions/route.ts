import { ObjectId } from "mongodb";
import { getSessionUser } from "@/lib/auth";
import { collections, connect } from "@/lib/db";
import { isResponse, readJson, requireUser } from "@/lib/notifications/http";
import { getSportsMatchById } from "@/lib/sports/service";
import { isSport } from "@/lib/sports/types";
import { sportsDataEnabled, sportsDataUnavailableResponse } from "@/lib/sports/feature";

export async function GET(request: Request) {
  if (!sportsDataEnabled()) return sportsDataUnavailableResponse();
  const url = new URL(request.url);
  const matchId = url.searchParams.get("matchId");
  await connect();
  if (matchId) {
    const sport = url.searchParams.get("sport") ?? "";
    if (!isSport(sport) || matchId.length > 100) {
      return Response.json({ error: "A valid match and sport are required." }, { status: 400 });
    }
    const user = await getSessionUser();
    const [predictions, mine, feed] = await Promise.all([
      collections.sportsPredictions.aggregate<{ _id: string; count: number }>([
        { $match: { matchId } },
        { $group: { _id: "$teamId", count: { $sum: 1 } } },
      ]).toArray(),
      user
        ? collections.sportsPredictions.findOne({ userId: new ObjectId(user.id), matchId })
        : Promise.resolve(null),
      getSportsMatchById(matchId, sport),
    ]);
    const total = predictions.reduce((sum, item) => sum + item.count, 0);
    return Response.json({
      total,
      votes: Object.fromEntries(predictions.map((item) => [
        item._id,
        { count: item.count, percentage: total ? Math.round((item.count / total) * 100) : 0 },
      ])),
      prediction: mine ? { teamId: mine.teamId, teamName: mine.teamName } : null,
      open: feed?.matches[0]?.state === "upcoming" &&
        Date.parse(feed.matches[0].scheduledAt) > Date.now(),
    });
  }

  const user = await requireUser();
  if (isResponse(user)) return user;
  const rows = await collections.sportsPredictions.find(
    { userId: new ObjectId(user.id) },
    { projection: { matchId: 1, sport: 1, teamId: 1, teamName: 1, createdAt: 1, correct: 1, settledAt: 1 } },
  ).sort({ createdAt: -1 }).limit(100).toArray();
  const cached = await collections.sportsData.find({
    _id: { $in: ["matches:cricket:all", "matches:football:all"] },
  }).toArray();
  const matchById = new Map(
    cached.flatMap((cache) =>
      (Array.isArray(cache.matches) ? cache.matches : []).map((match: { id: string; teams: Array<{ id: string; name: string }>; state: string }) =>
        [match.id, match] as const,
      ),
    ),
  );
  return Response.json({
    predictions: rows.map((row) => {
      const match = matchById.get(row.matchId);
      return {
        ...row,
        matchName: match ? match.teams.map((team) => team.name).join(" vs ") : "Match details unavailable",
        matchState: match?.state ?? "unknown",
      };
    }),
  });
}

export async function POST(request: Request) {
  if (!sportsDataEnabled()) return sportsDataUnavailableResponse();
  const user = await requireUser();
  if (isResponse(user)) return user;
  const body = await readJson(request);
  if (!body || typeof body !== "object") return Response.json({ error: "Prediction data is required." }, { status: 400 });
  const raw = body as { matchId?: unknown; sport?: unknown; teamId?: unknown };
  if (
    typeof raw.matchId !== "string" ||
    raw.matchId.length > 100 ||
    typeof raw.sport !== "string" ||
    !isSport(raw.sport) ||
    typeof raw.teamId !== "string" ||
    raw.teamId.length > 100
  ) return Response.json({ error: "Invalid prediction." }, { status: 400 });

  const feed = await getSportsMatchById(raw.matchId, raw.sport);
  const match = feed?.matches[0];
  if (!match || match.state !== "upcoming" || Date.parse(match.scheduledAt) <= Date.now()) {
    return Response.json({ error: "Predictions are closed once a match starts." }, { status: 409 });
  }
  const team = match.teams.find((item) => item.id === raw.teamId);
  if (!team) return Response.json({ error: "Choose one of the teams in this match." }, { status: 400 });

  await connect();
  try {
    await collections.sportsPredictions.insertOne({
      userId: new ObjectId(user.id),
      userName: user.name.slice(0, 80),
      matchId: match.id,
      sport: match.sport,
      teamId: team.id,
      teamName: team.name,
      createdAt: new Date(),
    });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      return Response.json({ error: "You have already predicted this match." }, { status: 409 });
    }
    throw error;
  }
  return Response.json({ ok: true, teamId: team.id, teamName: team.name }, { status: 201 });
}
