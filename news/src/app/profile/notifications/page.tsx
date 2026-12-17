import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import AccountSettingsLayout, {
  AccountSettingsSkeleton,
} from "@/components/settings/AccountSettingsLayout";
import NotificationPrefs from "@/components/NotificationPrefs";
import { Offline } from "@/components/States";
import { getSections } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Notification settings",
  robots: { index: false, follow: false },
};

async function NotificationSettings() {
  const [sections, user] = await Promise.all([getSections(), getSessionUser()]);
  if (!user) redirect("/signin?next=/profile/notifications");
  if (!sections) return <Offline />;

  return (
    <section className="settings-card" aria-labelledby="settings-notifications">
      <h2 id="settings-notifications">Notifications</h2>
      <p className="settings-card-desc">
        Choose what reaches you — desk updates, briefings, quiet hours and browser
        notifications.
      </p>
      <NotificationPrefs
        editable
        canManageArticleComments={["admin", "editor", "journalist", "editorial"].includes(user.role)}
        desks={sections.map((section) => ({ slug: section.slug, name: section.name }))}
      />
    </section>
  );
}

export default function NotificationSettingsPage() {
  return (
    <AccountSettingsLayout active="notifications">
      <Suspense fallback={<AccountSettingsSkeleton />}>
        <NotificationSettings />
      </Suspense>
    </AccountSettingsLayout>
  );
}
