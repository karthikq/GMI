import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { isSameOriginJsonPost, privateJson, readSmallJson } from "@/lib/invitationHttp";
import {
  acceptInvitation,
  InvitationError,
  invitationRateLimitHit,
  invitationTokenHash,
} from "@/lib/invites";

export async function POST(request: Request) {
  if (!isSameOriginJsonPost(request)) {
    return privateJson({ error: "Request rejected." }, { status: 403 });
  }
  const user = await getSessionUser();
  if (!user) return privateJson({ error: "Sign in to accept this invitation." }, { status: 401 });
  if (!user.email) {
    return privateJson(
      { error: "Link and verify the invited email address in account security before accepting." },
      { status: 403 },
    );
  }
  const body = await readSmallJson(request);
  const token = typeof body?.token === "string" ? body.token : "";
  const bucket = invitationTokenHash(token);
  const throttle = await invitationRateLimitHit(`accept:${bucket}`, 8, 60 * 60_000);
  if (!throttle.allowed) {
    return privateJson(
      { error: "Too many attempts. Try again later." },
      { status: 429, headers: { "Retry-After": String(throttle.retryAfterSec ?? 3600) } },
    );
  }
  try {
    const result = await acceptInvitation({
      token,
      userId: user.id,
      userEmail: user.email,
      policyAccepted: body?.policyAccepted === true,
    });
    revalidatePath("/newsroom");
    revalidatePath("/admin/invitations");
    return privateJson({ ok: true, ...result });
  } catch (error) {
    if (error instanceof InvitationError) {
      const status =
        error.code === "invalid" ? 404 :
          ["accepted", "declined", "revoked", "expired", "not-pending"].includes(error.code) ? 409 :
            error.code === "policy-required" ? 400 :
              error.code === "email-mismatch" || error.code === "inviter-unavailable" ? 403 : 400;
      return privateJson({ error: error.message, code: error.code }, { status });
    }
    return privateJson(
      { error: "Invitation acceptance could not be completed securely. Please try again or contact an administrator." },
      { status: 503 },
    );
  }
}
