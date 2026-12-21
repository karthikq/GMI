import Link from "next/link";
import { signOutUser } from "@/app/actions";
import type { Role } from "@/lib/roles";
import { isEditorial } from "@/lib/roles";
import { InviteModalButton } from "./actions";

// The overview sidebar: newsroom tools (editorial accounts only), plus the
// compact following, newsletter and account summaries.

export function NewsroomQuickActions({
  role,
  pendingApprovals = 0,
}: {
  role: Role;
  pendingApprovals?: number;
}) {
  if (!isEditorial(role)) return null;
  const admin = role === "admin";
  const reviewer = admin || role === "editor";
  return (
    <section className="side-block">
      <h2 className="rule-heading">Your newsroom</h2>
      <nav className="newsroom-list" aria-label="Newsroom">
        <Link href="/write" className="newsroom-link">
          Write a story
        </Link>
        <Link href="/profile/submissions" className="newsroom-link">
          My submissions
        </Link>
        {reviewer ? (
          <Link href="/newsroom/approvals" className="newsroom-link">
            Content approvals
            {pendingApprovals > 0 && (
              <span className="badge">{pendingApprovals}</span>
            )}
          </Link>
        ) : null}
        <Link href="/profile?tab=stories" className="newsroom-link">
          Your stories
        </Link>
        <Link href="/analytics" className="newsroom-link">
          Article analytics
        </Link>
        {admin ? (
          <>
            <Link href="/admin" className="newsroom-link">
              Subscribers
            </Link>
            <InviteModalButton />
          </>
        ) : null}
      </nav>
    </section>
  );
}

export function FollowingSummary({
  desks,
  journalists,
  editors,
  moreDesks,
}: {
  desks: { slug: string; name: string }[];
  journalists: number;
  editors: number;
  moreDesks: number;
}) {
  return (
    <section className="side-block">
      <h2 className="rule-heading">Following</h2>
      <p className="side-note">
        {desks.length + moreDesks} {desks.length + moreDesks === 1 ? "desk" : "desks"} ·{" "}
        {journalists} {journalists === 1 ? "journalist" : "journalists"} · {editors}{" "}
        {editors === 1 ? "editor" : "editors"}
      </p>
      {desks.length || moreDesks ? (
        <ul className="profile-desks">
          {desks.map((desk) => (
            <li key={desk.slug}>
              <Link href={`/${desk.slug}`} className="tag solid">
                {desk.name}
              </Link>
            </li>
          ))}
          {moreDesks > 0 ? (
            <li>
              <Link href="/following" className="tag">
                +{moreDesks} more
              </Link>
            </li>
          ) : null}
        </ul>
      ) : null}
      <p className="side-note">
        <Link href="/following" className="more">
          Manage following →
        </Link>{" "}
        <Link href="/feed" className="more">
          View personalised feed →
        </Link>
      </p>
    </section>
  );
}

export function NewsletterSummary({
  total,
  items,
}: {
  total: number;
  items: { id: string; name: string; cadence: string; premium?: boolean }[];
}) {
  return (
    <section className="side-block">
      <h2 className="rule-heading">Newsletters</h2>
      <p className="side-note">
        {total} active {total === 1 ? "subscription" : "subscriptions"}
      </p>
      {items.length ? (
        <ul className="news-list">
          {items.map((item) => (
            <li key={item.id}>
              <strong>
                {item.name}
                {item.premium ? <em className="letter-tag">Premium</em> : null}
              </strong>
              <span>{item.cadence}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="side-note">
        <Link href="/newsletters" className="more">
          Manage newsletters →
        </Link>
      </p>
    </section>
  );
}

export function AccountQuickActions() {
  return (
    <section className="side-block">
      <h2 className="rule-heading">Account</h2>
      <nav className="account-links" aria-label="Account actions">
        <Link href="/profile/edit" className="account-link">
          Edit profile
        </Link>
        <Link href="/profile/security" className="account-link">
          Account &amp; security
        </Link>
        <Link href="/profile/notifications" className="account-link">
          Notifications
        </Link>
        <Link href="/following" className="account-link">
          Following
        </Link>
        <Link href="/newsletters" className="account-link">
          Newsletters
        </Link>
        <Link href="/subscribe" className="account-link">
          Subscription
        </Link>
        <Link href="/profile/billing" className="account-link">
          Billing history
        </Link>
        <form action={signOutUser}>
          <button type="submit" className="account-link danger">
            Sign out
          </button>
        </form>
      </nav>
    </section>
  );
}
