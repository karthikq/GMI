import { err, readJson, requireUser, isResponse } from "@/lib/notifications/http";
import {
  authorFollowerCounts,
  FOLLOW_TARGET_TYPES,
  followTarget,
  getFollowStatuses,
  setFollowNotifications,
  unfollowTarget,
  type FollowTargetType,
} from "@/lib/follows";

const clean = (value: unknown) =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .slice(0, 80);

// Naive per-user write throttle — follows are low-frequency actions; this
// just stops scripted hammering. In-memory is fine: worst case a deploy
// resets the window.
const writes = new Map<string, number>();
function throttled(userId: string): boolean {
  const now = Date.now();
  const bucket = Math.floor(now / 60_000);
  const key = `${userId}:${bucket}`;
  for (const [k] of writes) if (!k.endsWith(`:${bucket}`) && !k.endsWith(`:${bucket - 1}`)) writes.delete(k);
  const count = (writes.get(key) ?? 0) + 1;
  writes.set(key, count);
  return count > 60;
}

// GET /api/follows?type=author&ids=a,b,c — batch status + follower counts so
// pages never fire one request per card.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const type = clean(url.searchParams.get("type")) as FollowTargetType;
  const ids = (url.searchParams.get("ids") ?? "")
    .split(",")
    .map(clean)
    .filter(Boolean)
    .slice(0, 100);
  if (!FOLLOW_TARGET_TYPES.includes(type) || !ids.length) {
    return err("Pass ?type=desk|author&ids=slug1,slug2.");
  }
  const { getSessionUser } = await import("@/lib/auth");
  const user = await getSessionUser();
  const [statuses, counts] = await Promise.all([
    getFollowStatuses(user?.id, ids.map((id) => ({ targetType: type, targetId: id }))),
    type === "author" ? authorFollowerCounts(ids) : Promise.resolve(new Map<string, number>()),
  ]);
  return Response.json({
    status: Object.fromEntries(
      ids.map((id) => {
        const found = statuses.get(`${type}:${id}`);
        return [
          id,
          found
            ? { following: true, inApp: found.notifications.inApp, push: found.notifications.push }
            : { following: false, inApp: true, push: true },
        ];
      }),
    ),
    counts: Object.fromEntries(counts),
  });
}

// POST /api/follows — follow a desk or author.
export async function POST(request: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  if (throttled(user.id)) return err("Too many changes — slow down.", 429);
  const body = (await readJson(request)) as Record<string, unknown> | null;
  const targetType = clean(body?.targetType) as FollowTargetType;
  const targetId = clean(body?.targetId);
  const result = await followTarget(user.id, targetType, targetId);
  if ("error" in result) return err(result.error);
  return Response.json({ ok: true, status: result.status });
}

// DELETE /api/follows?type=&id= — unfollow.
export async function DELETE(request: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  if (throttled(user.id)) return err("Too many changes — slow down.", 429);
  const url = new URL(request.url);
  const targetType = clean(url.searchParams.get("type")) as FollowTargetType;
  const targetId = clean(url.searchParams.get("id"));
  const result = await unfollowTarget(user.id, targetType, targetId);
  if ("error" in result) return err(result.error);
  return Response.json({ ok: true });
}

// PATCH /api/follows — per-target notification toggles.
export async function PATCH(request: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  if (throttled(user.id)) return err("Too many changes — slow down.", 429);
  const body = (await readJson(request)) as Record<string, unknown> | null;
  const notifications = (body?.notifications ?? {}) as Record<string, unknown>;
  const result = await setFollowNotifications(user.id, clean(body?.targetType) as FollowTargetType, clean(body?.targetId), {
    ...(typeof notifications.inApp === "boolean" ? { inApp: notifications.inApp } : {}),
    ...(typeof notifications.push === "boolean" ? { push: notifications.push } : {}),
  });
  if ("error" in result) return err(result.error);
  return Response.json({ ok: true, status: result.status });
}
