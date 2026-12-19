import { ObjectId } from "mongodb";
import { auth } from "@/auth";
import { issueAuthToken } from "@/lib/authTokens";
import { collections, connect } from "@/lib/db";
import { sendEmailChangeVerificationEmail } from "@/lib/email";

const noStore = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId || !ObjectId.isValid(userId)) {
    return Response.json(
      { ok: false, error: "Sign in to update your email address." },
      { status: 401, headers: noStore },
    );
  }

  try {
    const body = await request.json() as { email?: unknown };
    const email = String(body.email ?? "").trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      return Response.json(
        { ok: false, error: "Enter a valid email address." },
        { status: 400, headers: noStore },
      );
    }

    await connect();
    const [account, existing] = await Promise.all([
      collections.users.findOne(
        { _id: new ObjectId(userId) },
        { projection: { email: 1, name: 1 } },
      ),
      collections.users.findOne({ email }, { projection: { _id: 1 } }),
    ]);
    if (!account) {
      return Response.json(
        { ok: false, error: "Your account could not be found." },
        { status: 404, headers: noStore },
      );
    }
    if (account.email === email) {
      return Response.json(
        { ok: false, error: "That email address is already linked to your account." },
        { status: 409, headers: noStore },
      );
    }
    if (existing) {
      return Response.json(
        { ok: false, error: "That email address is already linked to another account." },
        { status: 409, headers: noStore },
      );
    }

    const token = await issueAuthToken(
      new ObjectId(userId),
      "email-change",
      Number(process.env.AUTH_EMAIL_VERIFICATION_TTL_MINUTES ?? 1440),
      email,
    );
    await sendEmailChangeVerificationEmail(email, String(account.name ?? "Reader"), token);
    return Response.json(
      { ok: true, message: "Check your new email address for a verification link." },
      { headers: noStore },
    );
  } catch (error) {
    console.error("[auth] Email-change verification could not be sent.", error);
    return Response.json(
      { ok: false, error: "Couldn't send the verification email. Try again later." },
      { status: 500, headers: noStore },
    );
  }
}
