import { getSessionUser } from "@/lib/auth";
import { err, readJson, verifiedIdentity } from "@/lib/notifications/http";
import { getPreferences, savePreferences } from "@/lib/notifications/preferences";

function prefKey(identity: { userId?: { toString(): string }; anonId?: string }): string | null {
  if (identity.userId) return `user:${String(identity.userId)}`;
  if (identity.anonId) return `anon:${identity.anonId}`;
  return null;
}

// GET /api/notification-preferences
export async function GET(request: Request) {
  const identity = await verifiedIdentity(request);
  const key = identity && prefKey(identity);
  if (!identity || !key) return err("Sign in or subscribe first.", 401);
  return Response.json({ preferences: await getPreferences(key) });
}

// PUT /api/notification-preferences
export async function PUT(request: Request) {
  const identity = await verifiedIdentity(request);
  const key = identity && prefKey(identity);
  if (!identity || !key) return err("Sign in or subscribe first.", 401);
  const body = await readJson(request);
  if (!body || typeof body !== "object") return err("Invalid preferences payload.");
  const input = body as Record<string, unknown>;
  if (typeof input.articleComments === "boolean") {
    const user = await getSessionUser();
    if (!user || !["admin", "editor", "journalist", "editorial"].includes(user.role)) {
      return err("Only publishing authors can manage article comment notifications.", 403);
    }
  }
  const result = await savePreferences(key, input);
  if ("error" in result) return err(result.error);
  return Response.json({ preferences: await getPreferences(key) });
}
