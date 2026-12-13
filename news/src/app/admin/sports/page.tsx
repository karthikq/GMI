import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import SportsAdminPanel from "@/components/admin/SportsAdminPanel";
import { getSessionUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Sports Data", robots: { index: false } };

export default async function SportsAdminPage() {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  if (user.role !== "admin") {
    return <section className="compose"><h1>Sports Data</h1><p className="form-note error" role="status">Sports administration is only available to admins.</p></section>;
  }
  return (
    <>
      <header className="page-head">
        <p className="kicker">Admin</p>
        <h1>Sports Data</h1>
        <p>Open-data imports, provider health and synchronization settings. <Link className="more" href="/admin/sports/live">Manual Match Manager →</Link> · <Link className="more" href="/admin/layouts">Sports page layouts →</Link></p>
      </header>
      <SportsAdminPanel />
    </>
  );
}
