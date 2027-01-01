import type { Metadata } from "next";
import ConfirmEmail from "@/components/auth/ConfirmEmail";
import { safeInternalPath } from "@/lib/paymentStatus";

export const metadata: Metadata = {
  title: "Confirm your email",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export default async function ConfirmEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; next?: string }>;
}) {
  const { token, next } = await searchParams;
  const returnTo = safeInternalPath(next);
  return (
    <div className="auth">
      <p className="kicker">Account verification</p>
      <h1>Confirm your email address</h1>
      <p className="dek">For your security, confirmation happens only after you press the button below.</p>
      {token ? (
        <ConfirmEmail token={token} returnTo={returnTo} />
      ) : (
        <p className="form-note error">This verification link is invalid or has expired.</p>
      )}
    </div>
  );
}
