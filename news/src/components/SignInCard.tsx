"use client";

import { Suspense, useEffect, useState } from "react";
import ProviderButtons from "./ProviderButtons";
import SignInForm from "./SignInForm";
import SignUpForm from "./SignUpForm";

export default function SignInCard({
  oauthError,
  toastMessage,
  phoneLoginEnabled,
  phoneRegistrationEnabled,
  initialMode = "signin",
}: {
  oauthError?: string;
  toastMessage?: string;
  phoneLoginEnabled: boolean;
  phoneRegistrationEnabled: boolean;
  initialMode?: "signin" | "signup";
}) {
  const [mode, setMode] = useState<"signin" | "signup">(initialMode);
  const [toast, setToast] = useState(toastMessage);
  const signingIn = mode === "signin";

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(undefined), 5000);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  return (
    <>
      <section className="auth">
        <p className="kicker">Reader account</p>
        <h1>{signingIn ? "Sign in to Good Morning Indian" : "Create your account"}</h1>
        <p className="dek">Save stories, follow desks and manage your briefing.</p>
        {oauthError && (
          <p className="form-note error" role="alert">
            {oauthError}
          </p>
        )}
        <Suspense>
          {signingIn
            ? <SignInForm phoneLoginEnabled={phoneLoginEnabled} />
            : <SignUpForm phoneRegistrationEnabled={phoneRegistrationEnabled} />}
        </Suspense>
        <div className="auth-divider">
          <span>or continue with</span>
        </div>
        <Suspense>
          <ProviderButtons />
        </Suspense>
        <p className="auth-foot">
          {signingIn ? (
            <>
              New here?{" "}
              <button type="button" onClick={() => setMode("signup")}>
                Create an account
              </button>
            </>
          ) : (
            <>
              Already have an account?{" "}
              <button type="button" onClick={() => setMode("signin")}>
                Sign in
              </button>
            </>
          )}
        </p>
      </section>
      {toast && (
        <div className="toast" role="alert" onClick={() => setToast(undefined)}>
          {toast}
        </div>
      )}
    </>
  );
}
