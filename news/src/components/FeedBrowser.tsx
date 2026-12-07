"use client";

// Personalised following feed: a three-column story grid that reflows into
// compact thumbnail rows on mobile, with IntersectionObserver-driven infinite
// scroll over /api/follows/feed. The server page seeds page 1 and remounts
// this component on every tab/filter/sort change, so pagination always resets
// on a new selection.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { articleHref, ArticleImage, Bookmark, Kicker, Meta } from "@/components/editorial/cards/shared";
import type { FeedArticle, FeedFilter, FeedSort } from "@/lib/follows";

const SCOPE_LABEL: Record<FeedFilter, string> = {
  all: "the desks and writers you follow",
  desks: "the desks you follow",
  journalists: "the journalists you follow",
  editors: "the editors you follow",
};

const KIND_LABEL: Record<Exclude<FeedFilter, "all">, string> = {
  desks: "desks",
  journalists: "journalists",
  editors: "editors",
};

function FeedCard({ article, saved }: { article: FeedArticle; saved: boolean }) {
  const href = articleHref(article);
  return (
    <article className="feed-card">
      <Link href={href} className="card-image feed-card-image" tabIndex={-1} aria-hidden="true">
        <ArticleImage article={article} />
      </Link>
      <div className="feed-card-body">
        <Kicker article={article} />
        <h3>
          <Link href={href}>{article.title}</Link>
        </h3>
        <div className="feed-card-foot">
          <Meta article={article} />
          <Bookmark article={article} signedIn saved={saved} />
        </div>
        {article.feedReason && <p className="feed-reason">{article.feedReason}</p>}
      </div>
    </article>
  );
}

export default function FeedBrowser({
  filter,
  target,
  sort,
  initial,
  savedSlugs,
  sourceCount,
}: {
  filter: FeedFilter;
  target: string;
  sort: FeedSort;
  initial: { articles: FeedArticle[]; total: number; page: number; pages: number; empty: boolean };
  savedSlugs: string[];
  sourceCount: number;
}) {
  const router = useRouter();
  const [articles, setArticles] = useState(initial.articles);
  const [saved, setSaved] = useState<ReadonlySet<string>>(() => new Set(savedSlugs));
  const [page, setPage] = useState(initial.page);
  const [pages, setPages] = useState(initial.pages);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const busyRef = useRef(false);
  const done = page >= pages;

  const feedHref = (nextSort: FeedSort) =>
    `/feed?filter=${filter}${target ? `&target=${target}` : ""}${nextSort === "oldest" ? "&sort=oldest" : ""}`;

  const loadMore = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setLoading(true);
    setError(false);
    try {
      const params = new URLSearchParams({ filter, sort, page: String(page + 1) });
      if (target) params.set("target", target);
      const res = await fetch(`/api/follows/feed?${params}`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!res.ok) throw new Error();
      const next = await res.json();
      // De-dupe by slug so a story can never appear twice even if it shifts
      // across a page boundary between requests.
      setArticles((prev) => {
        const seen = new Set(prev.map((a) => a.slug));
        return [...prev, ...(next.articles as FeedArticle[]).filter((a) => !seen.has(a.slug))];
      });
      setSaved((prev) => new Set([...prev, ...((next.savedSlugs ?? []) as string[])]));
      setPage(next.page ?? page + 1);
      setPages(next.pages ?? pages);
    } catch {
      setError(true);
    } finally {
      busyRef.current = false;
      setLoading(false);
    }
  }, [filter, sort, target, page, pages]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || done) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadMore();
      },
      { rootMargin: "800px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loadMore, done]);

  const emptyBody = () => {
    if (initial.empty) {
      return (
        <>
          <p>
            You&apos;re not following anyone yet — follow a desk or a writer and their stories will
            collect here.
          </p>
          <p>
            <Link href="/following" className="more">
              Manage following →
            </Link>{" "}
            <Link href="/author" className="more">
              Browse the newsroom →
            </Link>
          </p>
        </>
      );
    }
    if (target) {
      return (
        <>
          <p>No stories match this filter — nothing published under it yet.</p>
          <p>
            <Link href={`/feed?filter=${filter}`} className="more">
              Reset filters →
            </Link>
          </p>
        </>
      );
    }
    if (sourceCount === 0 && filter !== "all") {
      return (
        <>
          <p>
            You don&apos;t follow any {KIND_LABEL[filter]} yet — their stories will collect here once
            you do.
          </p>
          <p>
            <Link href="/following" className="more">
              Manage following →
            </Link>{" "}
            <Link href="/author" className="more">
              Discover sources →
            </Link>
          </p>
        </>
      );
    }
    return (
      <>
        <p>Nothing published yet for {SCOPE_LABEL[filter]}.</p>
        <p>
          {filter !== "all" && (
            <Link href="/feed?filter=all" className="more">
              Show all stories →
            </Link>
          )}{" "}
          <Link href="/author" className="more">
            Discover more sources →
          </Link>
        </p>
      </>
    );
  };

  return (
    <section className="feed-results" aria-busy={loading}>
      {articles.length > 0 && (
        <div className="section-head feed-bar">
          <h2>Latest stories</h2>
          <span className="dir-filters feed-sort">
            <select
              value={sort}
              aria-label="Sort order"
              onChange={(event) => router.push(feedHref(event.target.value as FeedSort), { scroll: false })}
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </span>
        </div>
      )}

      {articles.length > 0 ? (
        <div className="feed-grid">
          {articles.map((article) => (
            <FeedCard key={article.slug} article={article} saved={saved.has(article.slug)} />
          ))}
        </div>
      ) : (
        <div className="follow-empty">{emptyBody()}</div>
      )}

      {loading && (
        <div className="feed-grid feed-loading" aria-label="Loading more stories">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="ed-skel">
              <div className="ed-skel-image" />
              <div className="ed-skel-line" />
              <div className="ed-skel-line short" />
            </div>
          ))}
        </div>
      )}

      {error && (
        <p className="follow-error feed-error" role="status">
          Couldn&apos;t load more stories.{" "}
          <button type="button" className="more" onClick={() => void loadMore()}>
            Try again →
          </button>
        </p>
      )}

      {!done && articles.length > 0 && (
        <div ref={sentinelRef} className="feed-sentinel" aria-hidden="true" />
      )}

      {done && articles.length > 0 && (
        <footer className="feed-end">
          <p>
            <strong>You&apos;re all caught up.</strong>
          </p>
          <p>
            Discover more <Link href="/author">desks and journalists</Link> to personalise your feed.
          </p>
        </footer>
      )}
    </section>
  );
}
