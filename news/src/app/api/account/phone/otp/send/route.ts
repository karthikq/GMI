import { ObjectId } from "mongodb";
import { auth } from "@/auth";
import { collections, connect } from "@/lib/db";
import { requestIp } from "@/lib/authRequest";
import { issuePhoneOtp } from "@/lib/phoneAuth";
import { PhoneAuthError, type PhoneAuthPurpose } from "@/lib/phoneAuthConfig";
import { maskPhoneNumber, normalizeIndianMobilePhone } from "@/lib/phoneNumbers";

const noStore = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId || !ObjectId.isValid(userId)) {
    return Response.json({ ok: false, error: "Sign in to verify your mobile number." }, { status: 401, headers: noStore });
  }

  try {
    const body = await request.json() as { phone?: unknown; purpose?: unknown };
    const phone = normalizeIndianMobilePhone(String(body.phone ?? ""));
    const purpose: PhoneAuthPurpose =
      body.purpose === "phone-link" || body.purpose === "phone-change"
        ? body.purpose
        : "payment-phone-verification";
    if (!phone) {
      return Response.json({ ok: false, error: "Enter a valid Indian mobile number." }, { status: 400, headers: noStore });
    }

    await connect();
    const account = await collections.users.findOne(
      { _id: new ObjectId(userId) },
      { projection: { phone: 1, phoneVerifiedAt: 1 } },
    );
    if (!account) {
      return Response.json({ ok: false, error: "Your account could not be found." }, { status: 404, headers: noStore });
    }
    if (
      purpose === "phone-link"
      && account.phone
      && account.phoneVerifiedAt instanceof Date
    ) {
      return Response.json(
        { ok: false, error: "Choose the change-number option for your verified number." },
        { status: 409, headers: noStore },
      );
    }
    if (purpose === "phone-change" && !(account.phoneVerifiedAt instanceof Date)) {
      return Response.json(
        { ok: false, error: "Link and verify a mobile number before changing it." },
        { status: 409, headers: noStore },
      );
    }
    if (account.phone === phone && account.phoneVerifiedAt instanceof Date) {
      return Response.json(
        { ok: true, alreadyVerified: true, maskedPhone: maskPhoneNumber(phone) },
        { headers: noStore },
      );
    }

    const challenge = await issuePhoneOtp({
      phone,
      purpose,
      userId,
      ipKey: requestIp(request),
    });
    return Response.json({ ok: true, ...challenge }, { headers: noStore });
  } catch (error) {
    if (error instanceof PhoneAuthError) {
      return Response.json({ ok: false, error: error.message }, { status: error.status, headers: noStore });
    }
    console.error("[auth-sms] Could not start phone verification.", error);
    return Response.json({ ok: false, error: "Couldn't send a verification code. Try again later." }, { status: 500, headers: noStore });
  }
}
