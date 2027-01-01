import type { Metadata } from "next";
import { Suspense } from "react";
import SignInCard from "@/components/SignInCard";
import { phoneAuthEnabled } from "@/lib/phoneAuthConfig";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false } };

type Props = {
  searchParams: Promise<{
    error?: string;
    mode?: string;
    next?: string;
    callbackUrl?: string;
  }>;
};

async function Form({ searchParams }: Props) {
  const { error, mode, next, callbackUrl } = await searchParams;
  const toastMessage =
    error === "email-already-registered"
      ? "An account already exists with this email. Sign in with your email and password."
      : undefined;
  const oauthError =
    error === "google"
      ? "Google sign-in didn't complete. Please try again."
      : undefined;
  return (
    <SignInCard
      oauthError={oauthError}
      toastMessage={toastMessage}
      phoneLoginEnabled={phoneAuthEnabled("phone-login")}
      phoneRegistrationEnabled={phoneAuthEnabled("phone-registration")}
      initialMode={mode === "signup" ? "signup" : "signin"}
      initialReturnTo={next ?? callbackUrl}
    />
  );
}

export default function SignInPage(props: Props) {
  return (
    <Suspense>
      <Form {...props} />
    </Suspense>
  );
}
