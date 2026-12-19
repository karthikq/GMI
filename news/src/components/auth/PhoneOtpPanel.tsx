"use client";

import { signIn as clientSignIn } from "next-auth/react";
import { useEffect, useState } from "react";

type PhoneOtpMode = "login" | "register" | "phone-link" | "phone-change";

type ChallengeResponse = {
  ok?: boolean;
  error?: string;
  challengeId?: string;
  maskedPhone?: string;
  otpLength?: number;
};

export default function PhoneOtpPanel({
  mode,
  next = "/",
  onVerified,
}: {
  mode: PhoneOtpMode;
  next?: string;
  onVerified?: () => void;
}) {
  const [phone, setPhone] = useState("");
  const [username, setUsername] = useState("");
  const [otp, setOtp] = useState("");
  const [challenge, setChallenge] = useState<ChallengeResponse>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const publicMode = mode === "login" || mode === "register";
  const purpose = mode === "phone-link" || mode === "phone-change" ? mode : undefined;

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  async function sendCode() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        publicMode ? "/api/auth/phone/otp/send" : "/api/account/phone/otp/send",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            publicMode
              ? { phone: `+91${phone}`, mode }
              : { phone: `+91${phone}`, purpose },
          ),
        },
      );
      const result = await response.json() as ChallengeResponse;
      if (!response.ok || !result.ok || !result.challengeId) {
        setError(result.error ?? "Couldn't send a verification code. Try again.");
        return;
      }
      setChallenge(result);
      setOtp("");
      setResendIn(60);
      setNotice(`A verification code was sent to ${result.maskedPhone ?? "your mobile number"}.`);
    } catch {
      setError("Couldn't reach the account service. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!challenge?.challengeId) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (publicMode) {
        const result = await clientSignIn("phone-otp", {
          challengeId: challenge.challengeId,
          otp,
          mode,
          username,
          redirect: false,
        });
        if (result?.error) {
          setError(
            mode === "register"
              ? "Couldn't create an account with those details. Try another username or sign in."
              : "That code is invalid or has expired.",
          );
          return;
        }
        const target = next.startsWith("/") && !next.startsWith("//") ? next : "/";
        window.location.assign(target);
        return;
      }

      const response = await fetch("/api/account/phone/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challengeId: challenge.challengeId,
          otp,
          purpose,
        }),
      });
      const result = await response.json() as { ok?: boolean; error?: string };
      if (!response.ok || !result.ok) {
        setError(result.error ?? "That code is invalid or has expired.");
        return;
      }
      setChallenge(undefined);
      setResendIn(0);
      setOtp("");
      setNotice("Mobile number verified.");
      onVerified?.();
    } catch {
      setError("Couldn't verify the code. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-phone-panel" aria-label="Phone verification">
      {!challenge ? (
        <form
          className="auth-form"
          onSubmit={(event) => {
            event.preventDefault();
            void sendCode();
          }}
        >
          {publicMode && mode === "register" && (
            <label>
              <span>Username</span>
              <input
                type="text"
                autoComplete="username"
                minLength={2}
                maxLength={20}
                pattern="[A-Za-z0-9_.]+"
                required
                value={username}
                onChange={(event) => setUsername(event.target.value)}
              />
            </label>
          )}
          <label>
            <span>Indian mobile number</span>
            <div className="phone-number-field">
              <span className="phone-country-prefix" aria-hidden="true">+91</span>
              <input
                type="tel"
                autoComplete="tel-national"
                inputMode="numeric"
                required
                maxLength={13}
                pattern="[6-9][0-9]{9}"
                placeholder="98765 43210"
                value={phone}
                onChange={(event) => {
                  let digits = event.target.value.replace(/\D/g, "");
                  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
                  setPhone(digits.slice(0, 10));
                }}
              />
            </div>
          </label>
          <button type="submit" className="button" disabled={busy} aria-busy={busy}>
            {busy ? "Sending…" : "Send verification code"}
          </button>
        </form>
      ) : (
        <form className="auth-form" onSubmit={verifyCode}>
          <p className="settings-card-desc">
            Enter the {challenge.otpLength ?? 6}-digit code sent to {challenge.maskedPhone}.
          </p>
          <label>
            <span>Verification code</span>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              minLength={6}
              required
              value={otp}
              onChange={(event) => setOtp(event.target.value.replace(/\D/g, ""))}
            />
          </label>
          <button type="submit" className="button" disabled={busy} aria-busy={busy}>
            {busy ? "Verifying…" : "Verify code"}
          </button>
          <button
            type="button"
            className="more"
            disabled={busy}
            onClick={() => {
              setChallenge(undefined);
              setResendIn(0);
              setError("");
              setNotice("");
            }}
          >
            Use a different number
          </button>
          <button
            type="button"
            className="more"
            disabled={busy || resendIn > 0}
            onClick={() => void sendCode()}
          >
            {resendIn > 0 ? `Resend code in ${resendIn}s` : "Send a new code"}
          </button>
        </form>
      )}
      {notice && <p className="form-note" role="status">{notice}</p>}
      {error && <p className="form-note error" role="alert">{error}</p>}
    </div>
  );
}
