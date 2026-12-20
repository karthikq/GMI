"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { startSubscription } from "@/app/actions";
import type { Plan } from "@/lib/plans";
import { safeInternalPath } from "@/lib/paymentStatus";

type CashfreeInstance = {
  subscriptionsCheckout: (options: {
    subsSessionId: string;
    redirectTarget: string;
  }) => Promise<{ error?: { message?: string } }>;
};

declare global {
  interface Window {
    Cashfree?: (options: { mode: string }) => CashfreeInstance;
  }
}

let sdkPromise: Promise<void> | null = null;
function indianLocalNumber(value: string): string {
  let digits = value.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  return digits.slice(0, 10);
}

function maskedIndianNumber(value: string): string {
  return `+91******${value.replace(/\D/g, "").slice(-4)}`;
}

function loadCashfreeSdk(): Promise<void> {
  if (typeof window !== "undefined" && window.Cashfree) return Promise.resolve();
  if (!sdkPromise) {
    sdkPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
      script.onload = () => resolve();
      script.onerror = () => {
        sdkPromise = null;
        reject(new Error("Couldn't load the payment page."));
      };
      document.head.appendChild(script);
    });
  }
  return sdkPromise;
}

export default function SubscriptionCheckout({
  plan,
  returnPath,
  name,
  email,
  phone,
  phoneVerifiedAt,
  requireVerifiedPhone,
}: {
  plan: Plan;
  returnPath?: string;
  name: string;
  email: string;
  phone?: string;
  phoneVerifiedAt?: Date;
  requireVerifiedPhone: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [phoneInput, setPhoneInput] = useState(indianLocalNumber(phone ?? ""));
  const [maskedPhone, setMaskedPhone] = useState(
    phone && phoneVerifiedAt ? maskedIndianNumber(phone) : "",
  );
  const [challengeId, setChallengeId] = useState("");
  const [otp, setOtp] = useState("");
  const [otpLength, setOtpLength] = useState(6);
  const [resendIn, setResendIn] = useState(0);
  const [verified, setVerified] = useState(Boolean(phone && phoneVerifiedAt));
  const shouldShowPhoneVerification = requireVerifiedPhone || !verified;
  const verificationRequired = requireVerifiedPhone || !phone;

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  async function sendCode() {
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/account/phone/otp/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ phone: `+91${phoneInput}` }),
      });
      const body = await response.json() as {
        error?: string;
        challengeId?: string;
        maskedPhone?: string;
        alreadyVerified?: boolean;
        otpLength?: number;
      };
      if (!response.ok) throw new Error(body.error ?? "Couldn't send a verification code.");
      if (body.alreadyVerified) {
        setVerified(true);
        setMaskedPhone(body.maskedPhone ?? phoneInput);
        return;
      }
      if (!body.challengeId) throw new Error("Couldn't start phone verification.");
      setChallengeId(body.challengeId);
      setOtpLength(body.otpLength ?? 6);
      setMaskedPhone(body.maskedPhone ?? phoneInput);
      setOtp("");
      setResendIn(60);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send a verification code.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode() {
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/account/phone/otp/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ challengeId, otp }),
      });
      const body = await response.json() as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "That code is invalid or has expired.");
      setVerified(true);
      setChallengeId("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't verify the code.");
    } finally {
      setBusy(false);
    }
  }

  function changeNumber() {
    setVerified(false);
    setChallengeId("");
    setOtp("");
    setMaskedPhone("");
    setError("");
  }

  async function pay() {
    setError("");
    setBusy(true);
    try {
      const next = safeInternalPath(returnPath);
      const result = await startSubscription(plan.id, next);
      if ("error" in result) throw new Error(result.error);
      await loadCashfreeSdk();
      if (!window.Cashfree) throw new Error("Couldn't load the payment page.");
      const cashfree = window.Cashfree({ mode: result.mode });
      const checkout = await cashfree.subscriptionsCheckout({
        subsSessionId: result.sessionId,
        redirectTarget: "_self",
      });
      if (checkout.error?.message) throw new Error(checkout.error.message);
      router.push(
        `/payment/status?subscription_id=${encodeURIComponent(result.subscriptionId)}&next=${encodeURIComponent(next)}`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't open the payment page.");
      setBusy(false);
    }
  }

  return (
    <div className="checkout-card">
      <div className="checkout-head">
        <div>
          <p className="kicker">Secure payment</p>
          <h2>{plan.name}</h2>
        </div>
        <p className="checkout-price">
          {plan.price}
          <span>{plan.term}</span>
        </p>
      </div>
      <dl className="checkout-summary">
        <div>
          <dt>Billing</dt>
          <dd>Monthly Cashfree Autopay</dd>
        </div>
        <div>
          <dt>Account</dt>
          <dd>
            {name} ({email})
          </dd>
        </div>
      </dl>
      {shouldShowPhoneVerification && (
        <section className="checkout-phone" aria-labelledby="checkout-phone-title">
          <h3 id="checkout-phone-title">
            {verified ? "Mobile number verified" : challengeId ? "Enter verification code" : "Verify your mobile number"}
          </h3>
          {verified ? (
            <p>
            <span>{maskedPhone || (phone ? maskedIndianNumber(phone) : "")}</span>{" "}
            <span className="phone-verified-badge" aria-label="Verified">Verified</span>{" "}
              <button type="button" className="text-button" onClick={changeNumber} disabled={busy}>
                Change number
              </button>
            </p>
          ) : challengeId ? (
            <>
              <p>Enter the 6-digit code sent to {maskedPhone}.</p>
              <label>
                <span>Verification code</span>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern={`[0-9]{${otpLength}}`}
                  maxLength={otpLength}
                  value={otp}
                  onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, otpLength))}
                  aria-label={`${otpLength}-digit verification code`}
                />
              </label>
              <div className="checkout-phone-actions">
                <button type="button" className="button" onClick={verifyCode} disabled={busy || otp.length !== otpLength}>
                  {busy ? "Verifying…" : "Verify mobile number"}
                </button>
                <button type="button" className="text-button" onClick={sendCode} disabled={busy || resendIn > 0}>
                  {resendIn > 0 ? `Resend in ${resendIn}s` : "Resend code"}
                </button>
                <button type="button" className="text-button" onClick={changeNumber} disabled={busy}>
                  Change number
                </button>
              </div>
            </>
          ) : (
            <>
              <p>A one-time code is required before setting up Autopay.</p>
              <label>
                <span>Indian mobile number</span>
                <div className="phone-number-field">
                  <span className="phone-country-prefix" aria-hidden="true">+91</span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    value={phoneInput}
                    onChange={(event) => setPhoneInput(indianLocalNumber(event.target.value))}
                    placeholder="9876543210"
                    maxLength={13}
                    pattern="[6-9][0-9]{9}"
                    required
                  />
                </div>
              </label>
              <button type="button" className="button" onClick={sendCode} disabled={busy || !phoneInput.trim()}>
                {busy ? "Sending…" : "Send verification code"}
              </button>
            </>
          )}
        </section>
      )}
      {error && <p className="form-note error">{error}</p>}
      <button
        type="button"
        className="button"
        onClick={pay}
        disabled={busy || (verificationRequired && !verified)}
      >
        {busy ? "Connecting…" : `Enable Cashfree Autopay · ${plan.price}/month`}
      </button>
      <p className="form-note">
        You’ll be sent to Cashfree’s secure checkout to set up a monthly mandate. Cashfree status is verified by our server before Premium access is activated; cancel the mandate through the provider or your bank.
      </p>
    </div>
  );
}
