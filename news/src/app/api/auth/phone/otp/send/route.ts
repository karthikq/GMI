import { requestIp } from "@/lib/authRequest";
import { issuePhoneOtp } from "@/lib/phoneAuth";
import { PhoneAuthError, type PhoneAuthPurpose } from "@/lib/phoneAuthConfig";
import { normalizeIndianMobilePhone } from "@/lib/phoneNumbers";

const noStore = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  try {
    const body = await request.json() as { phone?: unknown; mode?: unknown };
    const phone = normalizeIndianMobilePhone(String(body.phone ?? ""));
    const purpose: PhoneAuthPurpose =
      body.mode === "register" ? "phone-registration" : "phone-login";
    if (!phone) {
      return Response.json(
        { ok: false, error: "Enter a valid Indian mobile number." },
        { status: 400, headers: noStore },
      );
    }

    const challenge = await issuePhoneOtp({
      phone,
      purpose,
      ipKey: requestIp(request),
    });
    return Response.json({ ok: true, ...challenge }, { headers: noStore });
  } catch (error) {
    if (error instanceof PhoneAuthError) {
      return Response.json(
        { ok: false, error: error.message },
        { status: error.status, headers: noStore },
      );
    }
    console.error("[auth-sms] Could not start phone sign-in.", error);
    return Response.json(
      { ok: false, error: "Couldn't send a verification code. Try again later." },
      { status: 500, headers: noStore },
    );
  }
}
