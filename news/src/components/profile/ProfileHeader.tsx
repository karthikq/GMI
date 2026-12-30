import Link from "next/link";
import type { AvatarStyle } from "@/lib/generateAvatarSvg";
import { ProfileAvatar } from "./actions";

const STAT_ICONS = {
  read: (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <path
        d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5Z M20 18v3H6.5A2.5 2.5 0 0 1 4 18.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M8 7h8M8 10.5h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  ),
  saved: (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <path
        d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  ),
  streak: (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <path
        d="M12 3s5 4.4 5 9a5 5 0 0 1-10 0c0-2 1-3.8 2-5.2.4 1.4 1.3 2.4 2.5 2.7C11 7.6 11 5.2 12 3Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  ),
  desks: (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <path
        d="M4 5h16M4 12h16M4 19h10"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  ),
  sports: (
    <path
      d="M8 21h8m-4-4v4M7 4h10v5a5 5 0 0 1-10 0Zm0 2H4v2a4 4 0 0 0 4 4m9-6h3v2a4 4 0 0 1-4 4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
};

export function ReadingStatistics({
  storiesRead,
  saved,
  streak,
  desks,
  sportsBadges = 0,
}: {
  storiesRead: number;
  saved: number;
  streak: number;
  desks: number;
  sportsBadges?: number;
}) {
  const stats = [
    { label: "Stories read", value: storiesRead, icon: STAT_ICONS.read },
    { label: "Saved stories", value: saved, icon: STAT_ICONS.saved },
    { label: "Reading streak", value: streak, icon: STAT_ICONS.streak },
    { label: "Desks followed", value: desks, icon: STAT_ICONS.desks },
    { label: "Sports prediction badges", value: sportsBadges, icon: STAT_ICONS.sports },
  ];
  return (
    <dl className="profile-stats">
      {stats.map((stat) => (
        <div key={stat.label}>
          <dt>
            <span className="stat-ico">{stat.icon}</span>
            {stat.label}
          </dt>
          <dd>{stat.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function ProfileHeader({
  name,
  initials,
  image,
  avatarSeed,
  avatarStyle,
  bio,
  location,
  memberSince,
  badge,
  adminViewHref,
}: {
  name: string;
  initials: string;
  image?: string;
  avatarSeed?: string;
  avatarStyle?: AvatarStyle;
  bio?: string;
  location?: string;
  memberSince: string;
  badge: string;
  adminViewHref?: string;
}) {
  return (
    <header className="profile-head">
      <ProfileAvatar
        src={image}
        name={name}
        avatarSeed={avatarSeed}
        avatarStyle={avatarStyle}
        initials={initials}
        className="avatar profile-avatar"
      />
      <div className="profile-id">
        <p className="kicker">Reader profile</p>
        <h1>{name}</h1>
        {bio ? <p className="dek">{bio}</p> : null}
        <p className="meta">
          {location ? <span>{location}</span> : null}
          <span>Member since {memberSince}</span>
          <span className="tag">{badge}</span>
        </p>
      </div>
      <div className="profile-actions">
        {adminViewHref ? (
          <Link href={adminViewHref} className="button outline profile-view-link">
            Admin View
          </Link>
        ) : null}
        <Link href="/profile/edit" className="button outline settings-btn">
          <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
            <path
              d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            />
            <path
              d="M19.4 13.6a7.6 7.6 0 0 0 0-3.2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2.8-1.6L13.8 2h-3.6l-.4 2.8a7.6 7.6 0 0 0-2.8 1.6l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 3.2l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2.8 1.6l.4 2.8h3.6l.4-2.8a7.6 7.6 0 0 0 2.8-1.6l2.4 1 2-3.4-2-1.6Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
          </svg>
          <span>Account settings</span>
        </Link>
      </div>
    </header>
  );
}
