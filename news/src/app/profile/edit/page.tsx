import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import AccountSettingsLayout, {
  AccountSettingsSkeleton,
} from "@/components/settings/AccountSettingsLayout";
import EditProfileForm from "@/components/EditProfileForm";
import { getSessionUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Edit profile", robots: { index: false, follow: false } };

async function EditProfileContent() {
  const user = await getSessionUser();
  if (!user) redirect("/signin");

  return (
    <EditProfileForm
      name={user.name}
      dob={user.dob}
      gender={user.gender}
      country={user.country}
      state={user.state}
      bio={user.bio}
      avatar={user.avatar}
      picture={user.picture}
      avatarUrl={user.avatarUrl}
      avatarSeed={user.avatarSeed}
      avatarStyle={user.avatarStyle}
    />
  );
}

export default function EditProfilePage() {
  return (
    <AccountSettingsLayout active="profile">
      <Suspense fallback={<AccountSettingsSkeleton />}>
        <EditProfileContent />
      </Suspense>
    </AccountSettingsLayout>
  );
}
