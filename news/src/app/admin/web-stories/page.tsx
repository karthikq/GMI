import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import WebStoryDashboard from "@/components/admin/WebStoryDashboard";
import { getSectionTree } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { dashboardWebStoryCounts, listWebStories, type StoryStatus } from "@/lib/webStories";

export const metadata: Metadata = { title: "Web Stories", robots: { index: false } };

type Props = { searchParams: Promise<{ q?: string; desk?: string; status?: string; sort?: string; page?: string }> };

export default async function AdminWebStoriesPage({ searchParams }: Props) {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  if (!["admin", "editor", "journalist"].includes(user.role)) redirect("/admin");
  const params = await searchParams;
  const status = params.status && ["draft", "pending", "rejected", "approved", "published", "unpublished"].includes(params.status)
    ? params.status as StoryStatus : undefined;
  const sort = ["oldest", "views"].includes(params.sort || "") ? params.sort as "oldest" | "views" : "newest";
  const page = Math.max(1, Number(params.page) || 1);
  const [result, counts, desks] = await Promise.all([
    listWebStories({
      status,
      desk: params.desk,
      q: params.q,
      sort,
      page,
      limit: 20,
      ...(user.role === "journalist" ? { ownBy: user.id } : {}),
    }),
    dashboardWebStoryCounts(user.role === "journalist" ? user.id : undefined),
    getSectionTree(),
  ]);
  return <main className="admin-content">
    <header className="page-head"><p className="kicker">Newsroom</p><h1>Web Stories</h1>
      <p>Draft, review, validate and publish standalone AMP stories. <Link className="more" href="/admin/layouts">Configure homepage blocks →</Link></p>
    </header>
    <WebStoryDashboard stories={result.stories} total={result.total} page={result.page} pages={result.pages}
      filters={{ q: params.q ?? "", desk: params.desk ?? "", status: params.status ?? "", sort }}
      counts={counts} desks={desks ?? []} role={user.role} />
  </main>;
}
