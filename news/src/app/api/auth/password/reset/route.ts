import { hashPassword } from "@/lib/password";
import { passwordProblem } from "@/lib/passwordRules";
import { resetPasswordWithToken } from "@/lib/authTokens";
import { sendPasswordChangedEmail } from "@/lib/email";
import { collections, connect } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const body = await request.json() as {
      token?: unknown;
      password?: unknown;
      confirm?: unknown;
    };
    const token = String(body.token ?? "");
    const password = String(body.password ?? "");
    const confirm = String(body.confirm ?? "");
    if (!token) {
      return Response.json({ ok: false, error: "This reset link is invalid or has expired." }, { status: 400 });
    }
    const weakness = passwordProblem(password);
    if (weakness || password !== confirm) {
      return Response.json({
        ok: false,
        error: weakness ?? "Passwords don't match.",
      }, { status: 400 });
    }
    const passwordHash = await hashPassword(password);
    const userId = await resetPasswordWithToken(token, passwordHash);
    if (!userId) {
      return Response.json({ ok: false, error: "This reset link is invalid or has expired." }, { status: 400 });
    }
    try {
      await connect();
      const user = await collections.users.findOne({ _id: userId });
      if (user?.email) {
        await sendPasswordChangedEmail(user.email, String(user.name ?? ""));
      }
    } catch (error) {
      console.error("[auth] Password reset succeeded, but the notification email could not be sent.", error);
    }
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false, error: "Couldn't reset your password. Try again." }, { status: 400 });
  }
}
