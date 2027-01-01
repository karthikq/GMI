import type { Metadata } from "next";
import Link from "next/link";
import ResendVerification from "@/components/auth/ResendVerification";
import { safeInternalPath } from "@/lib/paymentStatus";

export const metadata: Metadata = {
  title: "Check your inbox",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export default async function CheckEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; next?: string }>;
}) {
  const { email, next } = await searchParams;
  const safeEmail = typeof email === "string" ? email : "";
  const returnTo = safeInternalPath(next);
  const signInUrl = `/signin?next=${encodeURIComponent(returnTo)}`;
  return (
    <div className="auth">
      <p className="kicker">Account verification</p>
      <h1>Check your inbox</h1>
      <p className="dek">
        We sent a verification link to{" "}
        {safeEmail ? <strong>{safeEmail}</strong> : "your email address"}.
        {" "}Open it to finish creating your account.
      </p>
      {safeEmail && <ResendVerification email={safeEmail} returnTo={returnTo} />}
      <p className="auth-foot"><Link href={signInUrl}>Back to sign in</Link></p>
    </div>
  );
}
