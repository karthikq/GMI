import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import ArticleCard from "@/components/ArticleCard";
import { PageSkeleton } from "@/components/States";
import { getSessionUser } from "@/lib/auth";
import { FEED_FILTERS, followingFeed } from "@/lib/follows";

export const metadata: Metadata = {
  title: "Following feed",
  description: "The latest stories from the desks, journalists and editors you follow.",
};

type Props = { searchParams: Promise<{ filter?: string; page?: string }> };

const FILTER_LABELS: Record<string, string> = {
  all: "All",
  desks: "Desks",
  journalists: "Journalists",
  editors: "Editors",
};

async function FeedContent({ searchParams }: Props) {
  const user = await getSessionUser();
  if (!user) redirect("/signin?next=/feed");

  const params = await searchParams;
  const filter = FEED_FILTERS.includes(params.filter as never)
    ? (params.filter as string)
    : "all";
  const page = Math.max(1, Number(params.page) || 1);
  const feed = await followingFeed(user.id, { filter, page });

  const href = (f: string, p?: number) =>
    `/feed?filter=${f}${p && p > 1 ? `&page=${p}` : ""}`;

  return (
    <div className="interior single">
      <header className="dir-head">
        <p className="kicker">Personalised</p>
        <h1>Following</h1>
        <p className="dek">The latest from the desks and bylines you follow.</p>
        <p className="side-note">
          <Link href="/following" className="more">
            Manage who you follow →
          </Link>
        </p>
      </header>

      <nav className="desk-tabs" aria-label="Feed filters">
        {FEED_FILTERS.map((f) => (
          <Link key={f} href={href(f)} className={`tag${filter === f ? " solid" : ""}`}>
            {FILTER_LABELS[f]}
          </Link>
        ))}
      </nav>

      {feed.articles.length ? (
        <>
          <div className="grid">
            {feed.articles.map((article) => (
              <ArticleCard key={article.slug} article={article} />
            ))}
          </div>
          {feed.pages > 1 && (
            <nav className="pager" aria-label="Pagination">
              {page > 1 && (
                <Link href={href(filter, page - 1)} className="tag">
                  ← Newer
                </Link>
              )}
              <span>
                Page {feed.page} of {feed.pages}
              </span>
              {page < feed.pages && (
                <Link href={href(filter, page + 1)} className="tag">
                  Older →
                </Link>
              )}
            </nav>
          )}
        </>
      ) : (
        <p className="side-note">
          {feed.empty
            ? "You're not following anyone yet — follow a desk or a writer and their stories will collect here."
            : "Nothing published yet for this filter."}
          {" "}
          <Link href="/author" className="more">
            Browse the newsroom →
          </Link>
        </p>
      )}
    </div>
  );
}

export default function FeedPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <FeedContent {...props} />
    </Suspense>
  );
}
