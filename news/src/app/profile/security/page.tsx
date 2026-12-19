import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { auth } from "@/auth";
import AccountSettingsLayout, {
  AccountSettingsSkeleton,
} from "@/components/settings/AccountSettingsLayout";
import ConnectedAccounts from "@/components/settings/ConnectedAccounts";
import { getSessionUser } from "@/lib/auth";
import { phoneAuthEnabled } from "@/lib/phoneAuthConfig";

export const metadata: Metadata = {
  title: "Account & security",
  robots: { index: false, follow: false },
};

function SecurityLoadError() {
  return (
    <section className="settings-card">
      <h2>We couldn&apos;t load your account</h2>
      <p className="settings-card-desc">
        The account service didn&apos;t respond — check your connection and try again.
      </p>
      <Link href="/profile/security" className="button outline">
        Try again
      </Link>
    </section>
  );
}

async function SecurityContent() {
  const session = await auth();
  if (!session?.user?.id) redirect("/signin?next=/profile/security");
  const user = await getSessionUser();
  if (!user) return <SecurityLoadError />;

  return (
    <ConnectedAccounts
      google={Boolean(user.googleId)}
      hasPassword={user.hasPassword}
      passwordChangedAt={user.passwordChangedAt}
      email={user.email}
      emailVerifiedAt={user.emailVerifiedAt}
      emailVerificationRequired={user.emailVerificationRequired}
      phone={user.phone}
      phoneVerified={user.phoneVerifiedAt instanceof Date}
      phoneVerificationEnabled={phoneAuthEnabled("phone-link")}
    />
  );
}

export default function SecurityPage() {
  return (
    <AccountSettingsLayout active="security">
      <Suspense fallback={<AccountSettingsSkeleton />}>
        <SecurityContent />
      </Suspense>
    </AccountSettingsLayout>
  );
}
