import type { Metadata } from "next";
import Link from "next/link";
import ForgotPasswordForm from "@/components/auth/ForgotPasswordForm";

export const metadata: Metadata = {
  title: "Forgot password",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function ForgotPasswordPage() {
  return (
    <main className="auth">
      <p className="kicker">Account security</p>
      <h1>Forgot your password?</h1>
      <p className="dek">Enter your email address and we&apos;ll send a secure reset link if an eligible account exists.</p>
      <ForgotPasswordForm />
      <p className="auth-foot"><Link href="/signin">Back to sign in</Link></p>
    </main>
  );
}
