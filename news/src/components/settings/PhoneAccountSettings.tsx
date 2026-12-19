"use client";

import { useRouter } from "next/navigation";
import PhoneOtpPanel from "@/components/auth/PhoneOtpPanel";

export default function PhoneAccountSettings({
  phone,
  verified,
  verificationEnabled,
}: {
  phone?: string;
  verified: boolean;
  verificationEnabled: boolean;
}) {
  const router = useRouter();
  const phoneDigits = phone?.replace(/\D/g, "") ?? "";
  const nationalDigits =
    phoneDigits.length === 12 && phoneDigits.startsWith("91")
      ? phoneDigits.slice(2)
      : phoneDigits;
  const maskedPhone = phone
    ? `+91${"*".repeat(Math.max(0, nationalDigits.length - 4))}${nationalDigits.slice(-4)}`
    : undefined;

  return (
    <section className="settings-card" aria-labelledby="settings-phone">
      <h2 id="settings-phone">Mobile number</h2>
      <p className="settings-card-desc">
        {maskedPhone ? (
          <>
            <span>{maskedPhone}</span>{" "}
            <span className={verified ? "phone-verified-badge" : "side-note"}>
              {verified ? "Verified" : "Not verified"}
            </span>
          </>
        ) : "No mobile number is linked to your account."}
      </p>
      {verificationEnabled ? (
        <PhoneOtpPanel
          mode={verified ? "phone-change" : "phone-link"}
          onVerified={() => router.refresh()}
        />
      ) : (
        <p className="side-note">Phone verification is currently unavailable.</p>
      )}
    </section>
  );
}
