import { requireAdmin, isResponse } from "@/lib/notifications/http";
import { isSameOriginJsonPost, privateJson, readSmallJson } from "@/lib/invitationHttp";
import {
  createInvitation,
  InvitationError,
  invitationRateLimitHit,
  type InvitationActor,
} from "@/lib/invites";
import { recordAdminAction } from "@/lib/adminAudit";

export async function POST(request: Request) {
  if (!isSameOriginJsonPost(request)) return privateJson({ error: "Request rejected." }, { status: 403 });
  const admin = await requireAdmin();
  if (isResponse(admin)) return admin;
  const throttle = await invitationRateLimitHit(`create:${admin.id}`, 20, 60 * 60_000);
  if (!throttle.allowed) {
    return privateJson(
      { error: "Too many invitations were sent. Try again later." },
      { status: 429, headers: { "Retry-After": String(throttle.retryAfterSec ?? 3600) } },
    );
  }
  const body = await readSmallJson(request);
  if (!body) return privateJson({ error: "Invalid request." }, { status: 400 });

  try {
    const result = await createInvitation({
      email: typeof body.email === "string" ? body.email : "",
      role: typeof body.role === "string" ? body.role : "journalist",
      personalMessage: typeof body.personalMessage === "string" ? body.personalMessage.slice(0, 1000) : "",
      actor: {
        id: admin.id,
        email: admin.email ?? "",
        name: admin.name || admin.email || "Administrator",
      } satisfies InvitationActor,
    });
    await recordAdminAction({
      actor: { id: admin.id, name: admin.name, role: admin.role },
      action: "author.invite",
      targetType: "invitation",
      targetId: result.id,
      details: { delivery: result.delivery },
    });
    if (result.delivery !== "sent") {
      return privateJson(
        {
          ok: false,
          saved: true,
          invitationId: result.id,
          error: "The invitation was saved, but email delivery failed. Retry it from invitation management.",
        },
        { status: 502 },
      );
    }
    return privateJson({ ok: true, invitationId: result.id }, { status: 201 });
  } catch (error) {
    if (error instanceof InvitationError) {
      const status =
        error.code === "duplicate" ? 409 :
        error.code === "invalid" || error.code === "role-invalid" ? 400 : 403;
      return privateJson({ error: error.message }, { status });
    }
    return privateJson({ error: "Couldn't create the author invitation." }, { status: 503 });
  }
}
