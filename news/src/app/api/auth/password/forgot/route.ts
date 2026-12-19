import { ObjectId } from "mongodb";
import { collections, connect } from "@/lib/db";
import { consumeAuthRateLimit } from "@/lib/authRateLimit";
import { issueAuthToken } from "@/lib/authTokens";
import { requestIp, stableResponseDelay } from "@/lib/authRequest";
import { sendPasswordResetEmail } from "@/lib/email";

export async function POST(request: Request) {
  const startedAt = Date.now();
  try {
    const body = await request.json() as { email?: unknown };
    const email = String(body.email ?? "").trim().toLowerCase();
    if (email) {
      await connect();
      const user = await collections.users.findOne({ email });
      if (user?.passwordHash) {
        const accountAllowed = await consumeAuthRateLimit(
          `reset:${email}`,
          0,
          Number(process.env.AUTH_PASSWORD_RESET_MAX_PER_HOUR ?? 5),
        );
        const ipAllowed = await consumeAuthRateLimit(
          `reset-ip:${requestIp(request)}`,
          0,
          20,
        );
        if (accountAllowed && ipAllowed) {
          const token = await issueAuthToken(
            new ObjectId(String(user._id)),
            "password-reset",
            Number(process.env.AUTH_PASSWORD_RESET_TTL_MINUTES ?? 30),
          );
          await sendPasswordResetEmail(email, String(user.name ?? ""), token);
        }
      }
    }
  } catch (error) {
    console.error("[auth] Password reset email request failed.", error);
  }
  await stableResponseDelay(startedAt);
  return Response.json({
    ok: true,
    message: "If an eligible account exists with this email address, a password reset link has been sent.",
  });
}
