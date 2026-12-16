import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import InvitationDashboard, { type InvitationDashboardData } from "./InvitationDashboard";
import { getSessionUser } from "@/lib/auth";
import { listAdminInvitations } from "@/lib/invites";

export const metadata: Metadata = {
  title: "Newsroom invitations",
  robots: { index: false, follow: false },
};

export default async function AdminInvitationsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/signin?next=%2Fadmin%2Finvitations");
  if (user.role !== "admin") redirect("/");
  let initialData: InvitationDashboardData;
  let initialError = "";
  try {
    const result = await listAdminInvitations({ page: 1, pageSize: 20 });
    initialData = {
      ...result,
      invitations: result.invitations.map((invite) => ({
        ...invite,
        createdAt: invite.createdAt.toISOString(),
        expiresAt: invite.expiresAt.toISOString(),
      })),
    };
  } catch (error) {
    console.error("[admin invitations] initial load failed", error);
    initialData = {
      page: 1,
      pages: 1,
      total: 0,
      invitations: [],
      stats: {
        total: 0,
        pending: 0,
        accepted: 0,
        declined: 0,
        expired: 0,
        revoked: 0,
        emailFailures: 0,
      },
    };
    initialError = "Couldn't load invitations. Try again.";
  }
  return (
    <>
      <header className="page-head">
        <p className="kicker">Admin</p>
        <h1>Newsroom invitations</h1>
        <p>
          Manage secure invitations. Access is granted only after the recipient signs in with the invited email and accepts.{" "}
          <Link className="more" href="/admin">Admin dashboard →</Link>
        </p>
      </header>
      <InvitationDashboard initialData={initialData} initialError={initialError} />
    </>
  );
}
