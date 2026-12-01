import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import EditorsPicksManager from "@/components/admin/EditorsPicksManager";
import { Offline, PageSkeleton } from "@/components/States";
import { getSessionUser } from "@/lib/auth";
import { fetchArticlesBySlugs, fetchEditorsPicksConfig } from "@/lib/queries";

export const metadata: Metadata = { title: "Editor's picks", robots: { index: false } };

async function Content() {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  if (user.role !== "admin" && user.role !== "editor") {
    return (
      <section className="compose">
        <p className="kicker">Newsroom</p>
        <h1>Editor&apos;s picks</h1>
        <p className="form-note error" role="status">
          Editor&apos;s picks are only available to admins and editors.
        </p>
      </section>
    );
  }

  const config = await fetchEditorsPicksConfig().catch(() => null);
  if (!config) return <Offline />;
  // Resolve the stored slugs once so the editor can show titles; stories that
  // no longer exist simply fall out of the list on the next save.
  const articles = await fetchArticlesBySlugs(config.slugs).catch(() => []);
  const initialPicks = articles.map((article) => ({
    slug: article.slug,
    title: article.title,
    sectionName: article.subsectionName ?? article.sectionName,
  }));

  return (
    <>
      <header className="page-head">
        <p className="kicker">Admin</p>
        <h1>Editor&apos;s picks</h1>
        <p>
          Hand-pick the stories in the homepage strip — up to twelve, in order;
          the first three appear on the front page and the rest live on{" "}
          <Link href="/editors-picks" className="more">
            /editors-picks
          </Link>
          . Stories that are deleted or unscheduled drop out automatically.{" "}
          <Link href="/admin/layouts" className="more">
            Section layouts →
          </Link>
        </p>
      </header>
      <EditorsPicksManager initialEnabled={config.enabled} initialPicks={initialPicks} />
    </>
  );
}

export default function AdminEditorsPicksPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content />
    </Suspense>
  );
}
