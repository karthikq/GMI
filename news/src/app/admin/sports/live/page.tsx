import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import SportsManualMatchPanel from "@/components/admin/SportsManualMatchPanel";
import { getSessionUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Manual Sports Coverage", robots: { index: false } };

export default async function ManualSportsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  if (user.role !== "admin" && user.role !== "editor") {
    return <section className="compose"><h1>Manual Sports Coverage</h1><p className="form-note error" role="status">Sports match management is only available to editors and admins.</p></section>;
  }
  return (
    <>
      <header className="page-head">
        <p className="kicker">Sports editor desk</p>
        <h1>Manual Match Manager</h1>
        <p>Publish original, editor-managed match coverage. <Link className="more" href="/sports">Open Sports Centre →</Link></p>
      </header>
      <SportsManualMatchPanel />
    </>
  );
}
