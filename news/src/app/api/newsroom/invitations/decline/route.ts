import { isSameOriginJsonPost, privateJson, readSmallJson } from "@/lib/invitationHttp";
import {
  declineInvitation,
  InvitationError,
  invitationRateLimitHit,
  invitationTokenHash,
} from "@/lib/invites";

export async function POST(request: Request) {
  if (!isSameOriginJsonPost(request)) {
    return privateJson({ error: "Request rejected." }, { status: 403 });
  }
  const body = await readSmallJson(request);
  const token = typeof body?.token === "string" ? body.token : "";
  const throttle = await invitationRateLimitHit(
    `decline:${invitationTokenHash(token)}`,
    8,
    60 * 60_000,
  );
  if (!throttle.allowed) {
    return privateJson(
      { error: "Too many attempts. Try again later." },
      { status: 429, headers: { "Retry-After": String(throttle.retryAfterSec ?? 3600) } },
    );
  }
  try {
    const result = await declineInvitation(token);
    return privateJson({ ok: true, ...result });
  } catch (error) {
    if (error instanceof InvitationError) {
      const status = error.code === "invalid" ? 404 : 409;
      return privateJson({ error: error.message, code: error.code }, { status });
    }
    return privateJson({ error: "Couldn't decline the invitation. Try again." }, { status: 503 });
  }
}
