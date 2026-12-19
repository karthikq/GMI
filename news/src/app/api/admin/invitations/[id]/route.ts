import { getSessionUser } from "@/lib/auth";
import { isSameOriginJsonPost, privateJson, readSmallJson } from "@/lib/invitationHttp";
import {
  InvitationError,
  invitationRateLimitHit,
  resendInvitation,
  revokeInvitation,
} from "@/lib/invites";

type Props = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Props) {
  if (!isSameOriginJsonPost(request)) {
    return privateJson({ error: "Request rejected." }, { status: 403 });
  }
  const user = await getSessionUser();
  if (!user || user.role !== "admin") {
    return privateJson({ error: "Only administrators can manage newsroom invitations." }, { status: 403 });
  }
  const body = await readSmallJson(request);
  const action = body?.action;
  if (action !== "resend" && action !== "revoke") {
    return privateJson({ error: "Choose resend or revoke." }, { status: 400 });
  }
  const throttle = await invitationRateLimitHit(`action:${user.id}`, 40, 60 * 60_000);
  if (!throttle.allowed) {
    return privateJson(
      { error: "Too many invitation actions. Try again later." },
      { status: 429, headers: { "Retry-After": String(throttle.retryAfterSec ?? 3600) } },
    );
  }
  const { id } = await params;
  const actor = {
    id: user.id,
    email: user.email ?? "",
    name: user.name || user.email || "Administrator",
  };
  try {
    if (action === "revoke") {
      await revokeInvitation(id, actor);
      return privateJson({ ok: true });
    }
    const result = await resendInvitation(id, actor);
    if (result.delivery !== "sent") {
      return privateJson(
        { ok: false, saved: true, error: "The link was rotated, but the email provider did not accept the message. Retry to send a new link." },
        { status: 502 },
      );
    }
    return privateJson({ ok: true });
  } catch (error) {
    if (error instanceof InvitationError) {
      const status = error.code === "invalid" ? 404 : error.code === "busy" ? 409 : 400;
      return privateJson({ error: error.message }, { status });
    }
    return privateJson({ error: "Couldn't update the invitation. Try again." }, { status: 503 });
  }
}
