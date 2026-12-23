import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ArticleImage, shortArticleAuthor } from "@/components/ArticleCard";
import { Bookmark, Kicker } from "@/components/editorial/cards/shared";
import NewspaperLoader from "@/components/loaders/NewspaperLoader";
import { getSessionUser } from "@/lib/auth";
import {
  cleanSlug,
  FEED_FILTERS,
  feedSources,
  followingFeedForSources,
  myFollows,
  type FeedArticle,
  type FeedFilter,
  type FeedSort,
} from "@/lib/follows";
import { fetchSavedSlugs } from "@/lib/queries";

export const metadata: Metadata = {
  title: "Your Following",
  description: "Latest stories from the desks and people you follow.",
  robots: { index: false, follow: false },
};

type Props = {
  searchParams: Promise<{ filter?: string; target?: string; sort?: string; page?: string }>;
};

const TABS: { key: FeedFilter; label: string }[] = [
  { key: "all", label: "For You" },
  { key: "desks", label: "Desks" },
  { key: "authors", label: "Authors" },
  { key: "latest", label: "Latest" },
];

function FollowingFeedSkeleton() {
  return (
    <div className="following-feed-skeleton" aria-busy="true" aria-label="Loading your following feed">
      <NewspaperLoader
        size="sm"
        message="Loading your following feed"
        showMessage={false}
        className="following-feed-skeleton-indicator"
      />
      <div className="following-feed-skeleton-heading" />
      {Array.from({ length: 4 }, (_, index) => (
        <div className="following-feed-skeleton-row" key={index}>
          <div><i /><b /><b /></div>
          <span />
        </div>
      ))}
    </div>
  );
}

function FeedStory({ article, saved }: { article: FeedArticle; saved: boolean }) {
  return (
    <article className="following-page-story news-article-card">
      <div className="following-page-story-copy">
        <div className="news-article-kicker"><Kicker article={article} /></div>
        <h2 className="news-article-title"><Link href={`/article/${article.slug}`}>{article.seoTitle ?? article.title}</Link></h2>
        {article.dek && <p className="following-page-story-dek news-card-excerpt">{article.dek}</p>}
        <div className="following-page-story-meta article-card-meta-row">
          <p className="article-card-meta" title={`By ${article.author} · ${article.ago} · ${article.readMinutes} min read`}>
            By {shortArticleAuthor(article.author)} · {article.ago} · {article.readMinutes} min read
          </p>
          <Bookmark article={article} signedIn saved={saved} />
        </div>
        {article.feedReason && <span className="feed-reason">{article.feedReason}</span>}
      </div>
      <Link href={`/article/${article.slug}`} className="card-image following-page-story-image" tabIndex={-1} aria-hidden="true">
        <ArticleImage article={article} sizes="(max-width: 680px) 80px, 120px" />
      </Link>
    </article>
  );
}

async function FeedContent({ searchParams }: Props) {
  const user = await getSessionUser();
  if (!user) redirect("/signin?next=/feed");

  const params = await searchParams;
  const rawFilter = params.filter === "journalists" || params.filter === "editors"
    ? "authors"
    : params.filter;
  const filter: FeedFilter = FEED_FILTERS.includes(rawFilter as FeedFilter)
    ? (rawFilter as FeedFilter)
    : "all";
  const sort: FeedSort = params.sort === "oldest" ? "oldest" : "newest";
  const target = cleanSlug(params.target);
  const page = Math.max(1, Math.floor(Number(params.page) || 1));

  const followed = await myFollows(user.id);
  const [feed, sources] = await Promise.all([
    followingFeedForSources(user.id, followed, { filter, target, sort, page, pageSize: 10 }),
    feedSources(user.id, followed),
  ]);
  const authorSources = [...sources.journalists, ...sources.editors].sort((a, b) => a.name.localeCompare(b.name));
  const scopes = filter === "desks" ? sources.desks : filter === "authors" ? authorSources : [];
  const savedSlugs = await fetchSavedSlugs(user.id, feed.articles.map((article) => article.slug));
  const saved = new Set(savedSlugs);

  const href = (
    nextFilter: FeedFilter,
    nextPage = 1,
    nextTarget = "",
    nextSort: FeedSort = sort,
  ) => {
    const query = new URLSearchParams({ filter: nextFilter });
    if (nextTarget) query.set("target", nextTarget);
    if (nextSort === "oldest") query.set("sort", "oldest");
    if (nextPage > 1) query.set("page", String(nextPage));
    return `/feed?${query}`;
  };
  const hasFollows = sources.desks.length > 0 || authorSources.length > 0;
  const visibleTabs = TABS.filter(({ key }) =>
    key === "all" || key === "latest" || (key === "desks" && sources.desks.length > 0) || (key === "authors" && authorSources.length > 0),
  );

  return (
    <div className="feed following-page-feed">
      <header className="following-page-header">
        <div>
          <p className="kicker">Personalised</p>
          <h1>Your Following</h1>
          <p className="dek">Latest stories from the desks and people you follow.</p>
        </div>
        <Link href="/following" className="button ghost small">Manage Following</Link>
      </header>

      <nav className="follow-tabs" aria-label="Following feed filters">
        {visibleTabs.map((tab) => (
          <Link
            key={tab.key}
            href={href(tab.key)}
            className={`follow-tab${filter === tab.key ? " active" : ""}`}
            aria-current={filter === tab.key ? "page" : undefined}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      {scopes.length > 0 && (
        <nav className="follow-tabs feed-scopes" aria-label={`${filter} you follow`}>
          <Link href={href(filter)} className={`follow-tab feed-scope${!target ? " active" : ""}`}>
            All
          </Link>
          {scopes.map((scope) => (
            <Link
              key={scope.slug}
              href={href(filter, 1, scope.slug)}
              className={`follow-tab feed-scope${target === scope.slug ? " active" : ""}`}
              aria-current={target === scope.slug ? "page" : undefined}
            >
              {scope.name}
            </Link>
          ))}
        </nav>
      )}

      {feed.articles.length ? (
        <>
          <div className="following-page-toolbar">
            <h2>Latest stories</h2>
            {filter !== "latest" && (
              <div className="following-page-sort" aria-label="Sort order">
                <Link href={href(filter, 1, target, "newest")} aria-current={sort === "newest" ? "true" : undefined}>Newest first</Link>
                <Link href={href(filter, 1, target, "oldest")} aria-current={sort === "oldest" ? "true" : undefined}>Oldest first</Link>
              </div>
            )}
          </div>
          <div className="following-page-stories">
            {feed.articles.map((article) => (
              <FeedStory key={article.slug} article={article} saved={saved.has(article.slug)} />
            ))}
          </div>
          <nav className="following-page-pagination" aria-label="Feed pages">
            {page > 1 ? <Link href={href(filter, page - 1, target)}>← Previous</Link> : <span />}
            <span>Page {feed.page} of {feed.pages}</span>
            {page < feed.pages ? <Link href={href(filter, page + 1, target)}>Next →</Link> : <span />}
          </nav>
        </>
      ) : feed.empty ? (
        <section className="following-page-empty">
          <h2>Make the news yours</h2>
          <p>Follow your favourite news desks and journalists to build a personalized reading experience.</p>
          <div>
            <Link href="/archive" className="button">Explore Desks</Link>
            <Link href="/following" className="more">Manage Following →</Link>
          </div>
        </section>
      ) : target ? (
        <section className="following-page-empty">
          <h2>No stories match this filter.</h2>
          <Link href={href(filter)} className="more">Reset filter →</Link>
        </section>
      ) : (
        <section className="following-page-empty">
          <h2>You&apos;re all caught up.</h2>
          {!hasFollows && <Link href="/archive" className="more">Explore Desks →</Link>}
        </section>
      )}
    </div>
  );
}

export default function FeedPage(props: Props) {
  return (
    <Suspense fallback={<FollowingFeedSkeleton />}>
      <FeedContent {...props} />
    </Suspense>
  );
}
