import { ObjectId } from "mongodb";
import { auth } from "@/auth";
import { collections } from "@/lib/db";
import { requestIp } from "@/lib/authRequest";
import { consumePhoneOtp, phoneIdentityKey } from "@/lib/phoneAuth";
import { PhoneAuthError, type PhoneAuthPurpose } from "@/lib/phoneAuthConfig";

const noStore = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId || !ObjectId.isValid(userId)) {
    return Response.json({ ok: false, error: "Sign in to verify your mobile number." }, { status: 401, headers: noStore });
  }

  try {
    const body = await request.json() as {
      challengeId?: unknown;
      otp?: unknown;
      purpose?: unknown;
    };
    const challengeId = String(body.challengeId ?? "");
    const otp = String(body.otp ?? "");
    const purpose: PhoneAuthPurpose =
      body.purpose === "phone-link" || body.purpose === "phone-change"
        ? body.purpose
        : "payment-phone-verification";
    const now = new Date();
    const verified = await consumePhoneOtp(
      {
        challengeId,
        otp,
        purpose,
        ipKey: requestIp(request),
        userId,
      },
      async ({ phone }, mongoSession) => {
        const accountId = new ObjectId(userId);
        const account = await collections.users.findOne(
          { _id: accountId },
          { session: mongoSession, projection: { phone: 1 } },
        );
        if (!account) {
          throw new PhoneAuthError("Your account could not be found.", 404);
        }
        if (purpose === "phone-change" && typeof account.phone === "string") {
          const previousIdentity = await collections.phoneAuthIdentities.findOne(
            { _id: phoneIdentityKey(account.phone), userId: accountId },
            { session: mongoSession },
          );
          if (previousIdentity) {
            await collections.phoneAuthIdentities.deleteOne(
              { _id: previousIdentity._id, userId: accountId },
              { session: mongoSession },
            );
            await collections.phoneAuthIdentities.updateOne(
              { _id: phoneIdentityKey(phone) },
              { $setOnInsert: { userId: accountId, createdAt: now } },
              { upsert: true, session: mongoSession },
            );
          }
        }
        const result = await collections.users.updateOne(
          { _id: accountId },
          {
            $set: {
              phone,
              phoneVerifiedAt: now,
              phoneUpdatedAt: now,
              updatedAt: now,
            },
          },
          { session: mongoSession },
        );
        if (result.matchedCount !== 1) {
          throw new PhoneAuthError("Your account could not be found.", 404);
        }
      },
    );
    if (!verified) {
      return Response.json({ ok: false, error: "That code is invalid or has expired." }, { status: 400, headers: noStore });
    }
    return Response.json({ ok: true }, { headers: noStore });
  } catch (error) {
    if (error instanceof PhoneAuthError) {
      return Response.json({ ok: false, error: error.message }, { status: error.status, headers: noStore });
    }
    console.error("[auth-sms] Could not verify phone number.", error);
    return Response.json({ ok: false, error: "Couldn't verify the code. Try again." }, { status: 500, headers: noStore });
  }
}
