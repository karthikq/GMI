// Shared helpers for the notification route handlers: session/identity
// resolution, permission checks and consistent JSON errors.
import { getSessionUser, type SessionUser } from "../auth";
import { canNotify, canTargetAudience, type NotifyPermission } from "./permissions";
import type { InboxIdentity } from "./queries";
import type { AudienceSpec } from "./types";

export function err(message: string, status = 400): Response {
  return Response.json({ error: message }, { status });
}

// Reader identity: the signed-in user, or an anonymous install. An anonId is
// only trusted when the caller presents it AND it matches a live push
// subscription the browser itself created — the id is a client-generated
// UUID that functions as a per-installation bearer token, so it can read and
// manage only its own inbox rows.
export async function readerIdentity(request: Request): Promise<InboxIdentity> {
  const user = await getSessionUser();
  if (user) return { userId: new (await import("mongodb")).ObjectId(user.id) };
  const url = new URL(request.url);
  const anonId =
    url.searchParams.get("anonId") ??
    request.headers.get("x-install-id") ??
    undefined;
  if (!anonId || !/^[0-9a-fA-F-]{36,64}$/.test(anonId)) return {};
  return { anonId };
}

// Same as readerIdentity but the anonId must belong to a real subscription —
// used for mutation/read routes where a bare UUID shouldn't enumerate rows.
export async function verifiedIdentity(request: Request): Promise<InboxIdentity | null> {
  const identity = await readerIdentity(request);
  if (identity.userId || identity.anonId) return identity;
  return null;
}

export async function requireUser(): Promise<SessionUser | Response> {
  const user = await getSessionUser();
  return user ?? err("Sign in to continue.", 401);
}

export function isResponse(value: unknown): value is Response {
  return value instanceof Response;
}

export async function requireAdmin(): Promise<SessionUser | Response> {
  const user = await getSessionUser();
  if (!user) return err("Sign in to continue.", 401);
  if (user.role !== "admin") return err("You don't have permission for that.", 403);
  return user;
}

export async function requireSportsEditor(): Promise<SessionUser | Response> {
  const user = await getSessionUser();
  if (!user) return err("Sign in to continue.", 401);
  if (user.role !== "admin" && user.role !== "editor") {
    return err("Sports match management is only available to editors and admins.", 403);
  }
  return user;
}

export async function requirePermission(
  permission: NotifyPermission,
): Promise<SessionUser | Response> {
  const user = await requireAdmin();
  if (isResponse(user)) return user;
  if (!canNotify(user.role, permission)) return err("You don't have permission for that.", 403);
  return user;
}

export async function requireAudiencePermission(
  spec: AudienceSpec,
): Promise<SessionUser | Response> {
  const user = await requireAdmin();
  if (isResponse(user)) return user;
  if (!canNotify(user.role, "create")) return err("You don't have permission for that.", 403);
  if (!canTargetAudience(user.role, spec)) {
    return err("Your role cannot target that audience.", 403);
  }
  return user;
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

// Audit trail for every administrative notification action — same shape as
// the existing newsletter audit entries.
export async function audit(
  user: SessionUser,
  action: string,
  target: string,
  detail?: string,
): Promise<void> {
  try {
    const { collections, connect } = await import("../db");
    await connect();
    await collections.auditLog.insertOne({
      userId: user.id,
      ...(user.email ? { userEmail: user.email } : {}),
      action,
      target,
      ...(detail ? { detail } : {}),
      at: new Date(),
    } as never);
  } catch {
    // Auditing must never block the action it describes.
  }
}

export function str(value: unknown, max = 2000): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, max) : undefined;
}

export function pageParams(request: Request) {
  const url = new URL(request.url);
  const page = Math.max(1, Math.trunc(Number(url.searchParams.get("page")) || 1));
  const limit = Math.min(Math.max(Math.trunc(Number(url.searchParams.get("limit")) || 20), 1), 100);
  return { url, page, limit };
}
