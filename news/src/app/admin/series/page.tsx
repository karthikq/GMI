import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import SeriesManager from "@/components/SeriesManager";
import { Offline, PageSkeleton } from "@/components/States";
import { getSeries } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Series", robots: { index: false } };

async function SeriesContent() {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  if (user.role !== "admin") {
    return (
      <section className="compose">
        <p className="kicker">Newsroom</p>
        <h1>Series</h1>
        <p className="form-note error" role="status">
          Series management is only available to admins.
        </p>
      </section>
    );
  }

  const series = await getSeries(true);
  if (!series) return <Offline />;

  return (
    <>
      <header className="page-head">
        <p className="kicker">Admin</p>
        <h1>Series</h1>
        <p>
          Editorial series a story can be filed under — shown publicly at{" "}
          <code>/series/slug</code>. Deactivating a series hides it without
          touching the stories already filed.{" "}
          <Link href="/admin/categories" className="more">
            Categories →
          </Link>
        </p>
      </header>
      <SeriesManager series={series} />
    </>
  );
}

export default function AdminSeriesPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SeriesContent />
    </Suspense>
  );
}
