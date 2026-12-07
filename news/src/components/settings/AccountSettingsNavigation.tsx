"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { confirmLeave } from "@/lib/unsaved";

type IconProps = { className?: string };

// Minimal outline icons — stroke only, matching the rest of the chrome.
const UserIcon = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
    <path
      d="M4.5 20c1.4-3.6 4.1-5.4 7.5-5.4s6.1 1.8 7.5 5.4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </svg>
);

const ShieldIcon = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      d="M12 3.2 5 6v5.4c0 4.2 2.9 8 7 9.4 4.1-1.4 7-5.2 7-9.4V6l-7-2.8Z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path
      d="m9 11.8 2.2 2.2L15.4 9.6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const BellIcon = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      d="M18 9.5a6 6 0 1 0-12 0c0 5-1.8 6.3-2.6 7.1-.3.3-.1.9.4.9h16.4c.5 0 .7-.6.4-.9-.8-.8-2.6-2.1-2.6-7.1Z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path
      d="M9.8 20.4a2.3 2.3 0 0 0 4.4 0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
  </svg>
);

const BookmarkIcon = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      d="M7 4h10a1 1 0 0 1 1 1v15l-6-4-6 4V5a1 1 0 0 1 1-1Z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
  </svg>
);

const MailIcon = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <rect
      x="3.5"
      y="5.5"
      width="17"
      height="13"
      rx="1.6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    />
    <path
      d="m4.5 7.5 7.5 6 7.5-6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const CardIcon = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <rect
      x="3"
      y="6"
      width="18"
      height="12.5"
      rx="1.6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    />
    <path d="M3 10h18" stroke="currentColor" strokeWidth="1.8" />
    <path d="M6.5 14.8h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

const EyeIcon = ({ className }: IconProps) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      d="M2.8 12S6.5 5.6 12 5.6 21.2 12 21.2 12 17.5 18.4 12 18.4 2.8 12 2.8 12Z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
  </svg>
);

export type SettingsSectionId =
  | "profile"
  | "security"
  | "notifications"
  | "following"
  | "newsletters"
  | "subscription";

// Only sections with a real destination are listed — no placeholder links.
const SECTIONS: { id: SettingsSectionId; label: string; href: string; Icon: (p: IconProps) => React.JSX.Element }[] = [
  { id: "profile", label: "Edit profile", href: "/profile/edit", Icon: UserIcon },
  { id: "security", label: "Account & security", href: "/profile/security", Icon: ShieldIcon },
  { id: "notifications", label: "Notifications", href: "/profile/notifications", Icon: BellIcon },
  { id: "following", label: "Following", href: "/following", Icon: BookmarkIcon },
  { id: "newsletters", label: "Newsletters", href: "/newsletters", Icon: MailIcon },
  { id: "subscription", label: "Subscription", href: "/subscribe", Icon: CardIcon },
];

// Shared account-settings navigation: a sidebar on desktop, a section
// dropdown on mobile. `active` comes from the page so the current section
// is highlighted with the accent colour and a subtle background.
export default function AccountSettingsNavigation({ active }: { active: SettingsSectionId }) {
  const router = useRouter();

  const jump = (id: string) => {
    // The dropdown navigates client-side, so the form's beforeunload guard
    // can't catch it — confirm here instead.
    if (!confirmLeave()) return;
    const target = SECTIONS.find((s) => s.id === id);
    if (target) router.push(target.href);
  };

  return (
    <>
      <nav className="settings-nav" aria-label="Account settings">
        {SECTIONS.map(({ id, label, href, Icon }) => (
          <Link
            key={id}
            href={href}
            className={id === active ? "active" : undefined}
            aria-current={id === active ? "page" : undefined}
          >
            <Icon className="settings-nav-icon" />
            {label}
          </Link>
        ))}
        <Link href="/profile" className="settings-nav-view">
          <EyeIcon className="settings-nav-icon" />
          View public profile
        </Link>
      </nav>
      <div className="settings-jump">
        <label className="sr-only" htmlFor="settings-jump">
          Settings section
        </label>
        <select
          id="settings-jump"
          className="settings-select"
          value={active}
          onChange={(e) => jump(e.target.value)}
        >
          {SECTIONS.map(({ id, label }) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}
