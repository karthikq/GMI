"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ArticleImage, shortArticleAuthor } from "@/components/ArticleCard";
import { Bookmark, Kicker } from "@/components/editorial/cards/shared";
import type { FeedArticle } from "@/lib/follows";

type FollowingFilter = "all" | "desks" | "authors" | "latest";
type FeedResult = {
  articles: FeedArticle[];
  savedSlugs: string[];
};

const FILTERS: { key: FollowingFilter; label: string }[] = [
  { key: "all", label: "For You" },
  { key: "desks", label: "Desks" },
  { key: "authors", label: "Authors" },
  { key: "latest", label: "Latest" },
];

function Reason({ article }: { article: FeedArticle }) {
  if (!article.feedReason) return null;
  const reason = article.feedReason.startsWith("You follow ")
    ? `Because you follow ${article.feedReason.slice("You follow ".length)}.`
    : article.feedReason.includes("journalist") || article.feedReason.includes("editor")
      ? "From an author you follow."
      : "From a desk you follow.";
  return <p className="following-home-reason">{reason}</p>;
}

function CompactStory({ article }: { article: FeedArticle }) {
  return (
    <article className="following-home-compact news-article-card">
      <div className="following-home-compact-copy">
        <div className="news-article-kicker"><Kicker article={article} /></div>
        <h3 className="news-article-title">
          <Link href={`/article/${article.slug}`}>{article.seoTitle ?? article.title}</Link>
        </h3>
        <p className="following-home-compact-meta article-card-meta">
          By {shortArticleAuthor(article.author)} · {article.ago} · {article.readMinutes} min read
        </p>
      </div>
      <Link
        href={`/article/${article.slug}`}
        className="card-image following-home-thumb"
        tabIndex={-1}
        aria-hidden="true"
      >
        <ArticleImage article={article} sizes="100px" />
      </Link>
    </article>
  );
}

export default function FollowingHomeSection({
  title,
  initialArticles,
  initialSavedSlugs,
  signedIn,
  hasFollows,
  hasDesks,
  hasAuthors,
  showFilters,
  showReasons,
  showFeatured,
  articleCount,
}: {
  title: string;
  initialArticles: FeedArticle[];
  initialSavedSlugs: string[];
  signedIn: boolean;
  hasFollows: boolean;
  hasDesks: boolean;
  hasAuthors: boolean;
  showFilters: boolean;
  showReasons: boolean;
  showFeatured: boolean;
  articleCount: number;
}) {
  const [filter, setFilter] = useState<FollowingFilter>("all");
  const [articles, setArticles] = useState(initialArticles);
  const [saved, setSaved] = useState<ReadonlySet<string>>(() => new Set(initialSavedSlugs));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const cache = useRef(new Map<FollowingFilter, FeedResult>([
    ["all", { articles: initialArticles, savedSlugs: initialSavedSlugs }],
    ["latest", { articles: initialArticles, savedSlugs: initialSavedSlugs }],
  ]));
  const inFlight = useRef(new Map<FollowingFilter, Promise<FeedResult>>());
  const requestId = useRef(0);

  const visibleFilters = FILTERS.filter(({ key }) =>
    key === "all" || key === "latest" || (key === "desks" && hasDesks) || (key === "authors" && hasAuthors),
  );

  const selectFilter = async (nextFilter: FollowingFilter) => {
    const currentRequest = ++requestId.current;
    setFilter(nextFilter);
    setError(false);
    const cached = cache.current.get(nextFilter);
    if (cached) {
      setArticles(cached.articles);
      setSaved((current) => new Set([...current, ...cached.savedSlugs]));
      setLoading(false);
      return;
    }

    setLoading(true);
    let request = inFlight.current.get(nextFilter);
    if (!request) {
      request = (async () => {
        const params = new URLSearchParams({
          filter: nextFilter,
          page: "1",
          pageSize: String(articleCount),
        });
        const response = await fetch(`/api/follows/feed?${params}`, {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Could not load this feed.");
        const result = (await response.json()) as FeedResult;
        if (!Array.isArray(result.articles) || !Array.isArray(result.savedSlugs)) {
          throw new Error("The feed response was invalid.");
        }
        return result;
      })();
      inFlight.current.set(nextFilter, request);
    }

    try {
      const result = await request;
      cache.current.set(nextFilter, result);
      if (currentRequest === requestId.current) {
        setArticles(result.articles);
        setSaved((current) => new Set([...current, ...result.savedSlugs]));
      }
    } catch {
      if (currentRequest === requestId.current) setError(true);
    } finally {
      if (inFlight.current.get(nextFilter) === request) inFlight.current.delete(nextFilter);
      if (currentRequest === requestId.current) setLoading(false);
    }
  };

  const featured = showFeatured ? articles[0] : null;
  const compact = showFeatured ? articles.slice(1, articleCount) : articles.slice(0, articleCount);

  return (
    <section className="following-home" aria-busy={loading}>
      <header className="following-home-header">
        <div className="following-home-title-row">
          <h2>{title}</h2>
          <span className="following-home-rule" aria-hidden="true" />
          <Link href="/feed" className="following-home-view-all">View all →</Link>
        </div>
        <p className="following-home-subtitle">
          Latest stories from the desks and people you follow.
        </p>
        {signedIn && (
          <Link href="/following" className="following-home-manage">Manage following</Link>
        )}
      </header>

      {showFilters && hasFollows && (
        <nav className="following-home-filters" aria-label="Following feed filters">
          {visibleFilters.map((item) => (
            <button
              type="button"
              key={item.key}
              className={`following-home-filter${filter === item.key ? " active" : ""}`}
              aria-pressed={filter === item.key}
              onClick={() => void selectFilter(item.key)}
            >
              {item.label}
            </button>
          ))}
        </nav>
      )}

      {!signedIn ? (
        <div className="following-home-empty">
          <p>Sign in to see the news you follow.</p>
          <Link href="/signin?next=/feed" className="following-home-empty-link">Sign in →</Link>
        </div>
      ) : !hasFollows ? (
        <div className="following-home-empty">
          <h3>Make the news yours</h3>
          <p>Follow your favourite news desks and journalists to build a personalized reading experience.</p>
          <div className="following-home-empty-actions">
            <Link href="/archive" className="button">Explore Desks</Link>
          </div>
        </div>
      ) : error ? (
        <div className="following-home-empty" role="status">
          <p>Couldn&apos;t load these stories. Please try again.</p>
          <button type="button" className="following-home-empty-link" onClick={() => void selectFilter(filter)}>
            Try again →
          </button>
        </div>
      ) : articles.length === 0 ? (
        <div className="following-home-empty">
          <h3>You&apos;re all caught up.</h3>
        </div>
      ) : (
        <div className={`following-home-layout${featured ? "" : " no-feature"}`} data-loading={loading || undefined}>
          {featured && (
            <article className="following-home-feature news-article-card news-article-lead">
              <Link href={`/article/${featured.slug}`} className="card-image following-home-feature-image" tabIndex={-1} aria-hidden="true">
                <ArticleImage
                  article={featured}
                  sizes="(max-width: 1023px) 100vw, 52vw"
                  loading="lazy"
                />
              </Link>
              <div className="following-home-feature-body">
                <div className="following-home-feature-meta">
                  <Kicker article={featured} />
                </div>
                <h3 className="news-article-title"><Link href={`/article/${featured.slug}`}>{featured.seoTitle ?? featured.title}</Link></h3>
                <p className="following-home-dek news-card-excerpt">{featured.dek}</p>
                <div className="following-home-byline article-card-meta-row">
                  <p className="article-card-meta" title={`By ${featured.author} · ${featured.ago} · ${featured.readMinutes} min read`}>
                    By {shortArticleAuthor(featured.author)} · {featured.ago} · {featured.readMinutes} min read
                  </p>
                  <Bookmark article={featured} signedIn={signedIn} saved={saved.has(featured.slug)} compact={false} />
                </div>
                {showReasons && <Reason article={featured} />}
              </div>
            </article>
          )}
          <div className="following-home-list">
            {compact.map((article) => <CompactStory key={article.slug} article={article} />)}
          </div>
        </div>
      )}
    </section>
  );
}
