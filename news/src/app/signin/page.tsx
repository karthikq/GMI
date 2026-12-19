import type { Metadata } from "next";
import { Suspense } from "react";
import SignInCard from "@/components/SignInCard";
import { phoneAuthEnabled } from "@/lib/phoneAuthConfig";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false } };

type Props = {
  searchParams: Promise<{ error?: string }>;
};

async function Form({ searchParams }: Props) {
  const { error } = await searchParams;
  const oauthError =
    error === "google"
      ? "Google sign-in didn't complete. Please try again."
      : undefined;
  return (
    <SignInCard
      oauthError={oauthError}
      phoneLoginEnabled={phoneAuthEnabled("phone-login")}
      phoneRegistrationEnabled={phoneAuthEnabled("phone-registration")}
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
