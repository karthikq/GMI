import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import InvitationResponse from "./InvitationResponse";
import { getSessionUser } from "@/lib/auth";
import { getInvitation } from "@/lib/invites";
import { NEWSROOM_ROLE_DESCRIPTIONS } from "@/lib/roles";

export const metadata: Metadata = {
  title: "Newsroom invitation",
  robots: { index: false, follow: false, noarchive: true },
  referrer: "no-referrer",
};

type Props = {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ action?: string }>;
};

export default async function NewsroomInvitationPage({ params, searchParams }: Props) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const invitation = await getInvitation(token);
  if (!invitation) {
    return (
      <main className="invitation-page">
        <section className="invitation-card">
          <p className="kicker">Good Morning Indian · Newsroom</p>
          <h1>Invitation unavailable</h1>
          <p>This invitation link is invalid or has been replaced. Ask the administrator who invited you to send a new one.</p>
          <Link href="/" className="more">Return to Good Morning Indian</Link>
        </section>
      </main>
    );
  }
  const user = await getSessionUser();
  if (invitation.status === "pending" && !user) {
    redirect(`/signin?next=${encodeURIComponent(`/newsroom/invitation/${token}`)}`);
  }
  const role = NEWSROOM_ROLE_DESCRIPTIONS[invitation.role];
  return (
    <main className="invitation-page">
      <section className="invitation-card">
        <p className="kicker">Good Morning Indian · Newsroom</p>
        <h1>You&rsquo;re invited to join the newsroom</h1>
        <div className="invitation-summary">
          <div>
            <span>Role</span>
            <strong>{role.title}</strong>
          </div>
          <div>
            <span>Invited by</span>
            <strong>{invitation.invitedByName}</strong>
          </div>
          <div>
            <span>Invitation expires</span>
            <strong>
              {new Intl.DateTimeFormat("en", {
                dateStyle: "long",
                timeStyle: "short",
              }).format(invitation.expiresAt)}
            </strong>
          </div>
        </div>
        <p>{role.description}</p>
        <p className="invitation-recipient">
          This invitation is for <strong>{invitation.email}</strong>.
        </p>
        {invitation.personalMessage ? (
          <blockquote className="invitation-personal-message">{invitation.personalMessage}</blockquote>
        ) : null}
        <InvitationResponse
          token={token}
          email={invitation.email}
          roleTitle={role.title}
          expiresAt={invitation.expiresAt.toISOString()}
          status={invitation.status}
          signedInEmail={user?.email}
          action={query.action}
        />
      </section>
    </main>
  );
}
