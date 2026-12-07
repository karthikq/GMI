import AccountSettingsNavigation, {
  type SettingsSectionId,
} from "@/components/settings/AccountSettingsNavigation";

// Shared shell for the account settings area: the page head (eyebrow,
// editorial heading, subtitle and divider) plus a two-column layout — a
// ~220px section sidebar on desktop and a bounded main column. Pages under
// account settings render their own sections inside {children} so the same
// shell can be reused for Following, Newsletters, Privacy and Subscription.
export default function AccountSettingsLayout({
  active,
  children,
}: {
  active: SettingsSectionId;
  children: React.ReactNode;
}) {
  return (
    <section className="account-settings">
      <header className="settings-head">
        <p className="kicker">Your account</p>
        <h1>Account settings</h1>
        <p className="settings-sub">
          Manage your profile, personal information and account preferences.
        </p>
      </header>
      <div className="settings-layout">
        <AccountSettingsNavigation active={active} />
        <div className="settings-main">{children}</div>
      </div>
    </section>
  );
}

// Lightweight placeholder for the main column while the account data loads.
export function AccountSettingsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading account settings">
      <div className="settings-skel-card" />
      <div className="settings-skel-card" />
      <div className="settings-skel-actions" />
    </div>
  );
}
