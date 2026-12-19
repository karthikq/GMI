import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import ResetPasswordForm from "@/components/auth/ResetPasswordForm";

export const metadata: Metadata = {
  title: "Reset password",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export default function ResetPasswordPage() {
  return (
    <main className="auth">
      <p className="kicker">Account security</p>
      <h1>Choose a new password</h1>
      <p className="dek">Use at least 12 characters, including an uppercase letter and a special character.</p>
      <Suspense><ResetPasswordForm /></Suspense>
      <p className="auth-foot"><Link href="/signin">Back to sign in</Link></p>
    </main>
  );
}
