import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";
import { consumeAuthRateLimit } from "@/lib/authRateLimit";
import { issueAuthToken } from "@/lib/authTokens";
import { requestIp, stableResponseDelay } from "@/lib/authRequest";
import { sendVerificationEmail } from "@/lib/email";
import { safeInternalPath } from "@/lib/paymentStatus";

export async function POST(request: Request) {
  const startedAt = Date.now();
  try {
    const body = await request.json() as { email?: unknown; next?: unknown };
    const email = String(body.email ?? "").trim().toLowerCase();
    const returnTo = safeInternalPath(
      typeof body.next === "string" ? body.next : undefined,
    );
    if (email) {
      await connect();
      const user = await collections.users.findOne({ email });
      if (user?.passwordHash && user.emailVerificationRequired && !user.emailVerifiedAt) {
        const accountAllowed = await consumeAuthRateLimit(
          `verify:${email}`,
          Number(process.env.AUTH_EMAIL_RESEND_COOLDOWN_SECONDS ?? 60),
          Number(process.env.AUTH_EMAIL_RESEND_MAX_PER_HOUR ?? 5),
        );
        const ipAllowed = await consumeAuthRateLimit(
          `verify-ip:${requestIp(request)}`,
          0,
          20,
        );
        if (accountAllowed && ipAllowed) {
          const token = await issueAuthToken(
            new ObjectId(String(user._id)),
            "email-verification",
            Number(process.env.AUTH_EMAIL_VERIFICATION_TTL_MINUTES ?? 1440),
          );
          await sendVerificationEmail(email, String(user.name ?? ""), token, returnTo);
        }
      }
    }
  } catch (error) {
    console.error("[auth] Verification email resend request failed.", error);
  }
  await stableResponseDelay(startedAt);
  return Response.json({
    ok: true,
    message: "If an eligible account exists, a verification email has been sent.",
  });
}
