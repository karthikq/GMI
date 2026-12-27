import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import SportsAdminPanel from "@/components/admin/SportsAdminPanel";
import SportsApiDashboard from "./SportsApiDashboard";
import styles from "./sportsAdmin.module.css";
import { getSessionUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Sports API Control", robots: { index: false } };
export const instant = false;

export default async function SportsAdminPage() {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  if (user.role !== "admin") {
    return (
      <section className="compose">
        <h1>Sports API Control</h1>
        <p className="form-note error" role="status">Sports administration is only available to admins.</p>
      </section>
    );
  }

  return (
    <div className={styles.page}>
      <SportsApiDashboard />
      <section className={styles.legacySection} aria-labelledby="sports-data-title">
        <header className={styles.legacyHeader}>
          <div>
            <p className={styles.eyebrow}>Additional tools</p>
            <h2 id="sports-data-title">Sports data imports</h2>
            <p>Manage open-data imports, synchronization and local sports coverage.</p>
          </div>
          <nav aria-label="Sports data tools">
            <Link href="/admin/sports/live">Manual Match Manager →</Link>
            <Link href="/admin/layouts">Sports page layouts →</Link>
          </nav>
        </header>
        <SportsAdminPanel />
      </section>
    </div>
  );
}
