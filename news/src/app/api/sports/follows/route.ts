import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";
import { isResponse, readJson, requireUser } from "@/lib/notifications/http";

type SportsFollowType = "sports-team" | "sports-competition";
const allowedTypes: SportsFollowType[] = ["sports-team", "sports-competition"];
const cleanId = (value: unknown) =>
  typeof value === "string" && value.trim().length <= 100 ? value.trim() : "";

export async function GET() {
  const user = await requireUser();
  if (isResponse(user)) return user;
  await connect();
  const rows = await collections.follows.find({
    userId: new ObjectId(user.id),
    targetType: { $in: allowedTypes },
  }).project({ targetType: 1, targetId: 1 }).toArray();
  return Response.json({
    teams: rows.filter((row) => row.targetType === "sports-team").map((row) => row.targetId),
    competitions: rows.filter((row) => row.targetType === "sports-competition").map((row) => row.targetId),
  });
}

export async function POST(request: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const body = await readJson(request);
  if (!body || typeof body !== "object") return Response.json({ error: "Follow data is required." }, { status: 400 });
  const raw = body as { type?: unknown; id?: unknown };
  const type = cleanId(raw.type) as SportsFollowType;
  const id = cleanId(raw.id);
  if (!allowedTypes.includes(type) || !id || !/^[\p{L}\p{N}_.:-]+$/u.test(id)) {
    return Response.json({ error: "Invalid sports follow target." }, { status: 400 });
  }
  await connect();
  const now = new Date();
  await collections.follows.updateOne(
    { userId: new ObjectId(user.id), targetType: type, targetId: id },
    {
      $setOnInsert: {
        userId: new ObjectId(user.id),
        targetType: type,
        targetId: id,
        notifications: { inApp: true, push: true },
        createdAt: now,
      },
      $set: { updatedAt: now },
    },
    { upsert: true },
  );
  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const url = new URL(request.url);
  const type = cleanId(url.searchParams.get("type")) as SportsFollowType;
  const id = cleanId(url.searchParams.get("id"));
  if (!allowedTypes.includes(type) || !id) {
    return Response.json({ error: "Invalid sports follow target." }, { status: 400 });
  }
  await connect();
  await collections.follows.deleteOne({
    userId: new ObjectId(user.id),
    targetType: type,
    targetId: id,
  });
  return Response.json({ ok: true });
}
