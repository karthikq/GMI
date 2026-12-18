import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Email verified",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function EmailVerifiedPage() {
  return (
    <main className="auth">
      <p className="kicker">Account verification</p>
      <h1>Email verified</h1>
      <p className="dek">Your email address is verified. You can now sign in to your account.</p>
      <p className="auth-foot"><Link href="/signin">Continue to sign in</Link></p>
    </main>
  );
}
