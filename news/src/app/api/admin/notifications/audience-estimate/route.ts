import { err, isResponse, readJson, requirePermission } from "@/lib/notifications/http";
import { estimateAudience } from "@/lib/notifications/audience";
import { AUDIENCE_KINDS, type AudienceSpec } from "@/lib/notifications/types";

function sanitizeSpec(raw: unknown): AudienceSpec | null {
  if (!raw || typeof raw !== "object") return null;
  const spec = raw as AudienceSpec;
  if (!AUDIENCE_KINDS.includes(spec.kind)) return null;
  return {
    kind: spec.kind,
    ...(Array.isArray(spec.desks) ? { desks: spec.desks.map(String).filter(Boolean).slice(0, 60) } : {}),
    ...(typeof spec.letterId === "string" ? { letterId: spec.letterId.slice(0, 80) } : {}),
    ...(Array.isArray(spec.userIds) ? { userIds: spec.userIds.map(String).filter(Boolean).slice(0, 500) } : {}),
    ...(typeof spec.days === "number" ? { days: Math.min(Math.max(Math.trunc(spec.days), 1), 365) } : {}),
  };
}

// POST /api/admin/notifications/audience-estimate — body { audience }.
// Returns unique users vs eligible device subscriptions separately.
export async function POST(request: Request) {
  const user = await requirePermission("create");
  if (isResponse(user)) return user;
  const body = (await readJson(request)) as { audience?: unknown } | null;
  const spec = sanitizeSpec(body?.audience);
  if (!spec) return err("Invalid audience spec.");
  try {
    return Response.json(await estimateAudience(spec));
  } catch {
    return err("Could not estimate that audience.", 500);
  }
}
