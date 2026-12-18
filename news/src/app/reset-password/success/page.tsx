import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Password reset",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function ResetPasswordSuccessPage() {
  return (
    <main className="auth">
      <p className="kicker">Account security</p>
      <h1>Password reset</h1>
      <p className="dek">Your password was changed. Existing sessions on other devices were revoked.</p>
      <p className="auth-foot"><Link href="/signin">Sign in with your new password</Link></p>
    </main>
  );
}
