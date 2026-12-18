import type { Metadata } from "next";
import Link from "next/link";
import ResendVerification from "@/components/auth/ResendVerification";

export const metadata: Metadata = {
  title: "Check your inbox",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export default async function CheckEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>;
}) {
  const { email } = await searchParams;
  const safeEmail = typeof email === "string" ? email : "";
  return (
    <main className="auth">
      <p className="kicker">Account verification</p>
      <h1>Check your inbox</h1>
      <p className="dek">
        We sent a verification link to{" "}
        {safeEmail ? <strong>{safeEmail}</strong> : "your email address"}.
        {" "}Open it to finish creating your account.
      </p>
      {safeEmail && <ResendVerification email={safeEmail} />}
      <p className="auth-foot"><Link href="/signin">Back to sign in</Link></p>
    </main>
  );
}
