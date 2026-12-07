"use client";

// Mobile pagination: appends the next page of results fetched from
// /api/search. Desktop keeps the numbered pager (hidden on small screens).
import { useCallback, useRef, useState } from "react";
import type { AuthorCard } from "@/lib/follows";
import type { InitialFollow } from "@/components/FollowButton";
import type { DeskHit, SearchHit } from "@/lib/search";
import { ArticleResult, DeskResult, PersonResult } from "./rows";

type FollowMap = Record<string, InitialFollow>;

export default function LoadMore({
  type,
  apiQuery,
  initialPage,
  pages,
  terms,
  signedIn,
  viewerId,
  returnTo,
}: {
  type: "articles" | "journalists" | "editors" | "desks";
  apiQuery: Record<string, string | string[]>;
  initialPage: number;
  pages: number;
  terms: string[];
  signedIn: boolean;
  viewerId?: string;
  returnTo: string;
}) {
  const [items, setItems] = useState<(SearchHit | AuthorCard | DeskHit)[]>([]);
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set());
  const [follows, setFollows] = useState<FollowMap>({});
  const [page, setPage] = useState(initialPage);
  const [totalPages, setTotalPages] = useState(pages);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const busyRef = useRef(false);
  const done = page >= totalPages;

  const load = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setLoading(true);
    setError(false);
    try {
      const qs = new URLSearchParams();
      for (const [key, raw] of Object.entries(apiQuery)) {
        for (const value of Array.isArray(raw) ? raw : [raw]) qs.append(key, value);
      }
      qs.set("type", type);
      qs.set("page", String(page + 1));
      const res = await fetch(`/api/search?${qs.toString()}`, { credentials: "same-origin" });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as {
        articles?: { items: SearchHit[]; pages: number };
        journalists?: { items: AuthorCard[]; pages: number };
        editors?: { items: AuthorCard[]; pages: number };
        desks?: { items: DeskHit[]; pages: number };
        savedSlugs?: string[];
        follows?: FollowMap;
      };
      const section = data[type];
      const next = section?.items ?? [];
      setItems((prev) => {
        const seen = new Set(prev.map((item) => item.slug));
        return [...prev, ...next.filter((item) => !seen.has(item.slug))] as typeof prev;
      });
      if (data.savedSlugs) setSaved((prev) => new Set([...prev, ...data.savedSlugs!]));
      if (data.follows) setFollows((prev) => ({ ...prev, ...data.follows }));
      if (section) setTotalPages(section.pages);
      setPage((p) => p + 1);
    } catch {
      setError(true);
    } finally {
      busyRef.current = false;
      setLoading(false);
    }
  }, [apiQuery, type, page]);

  return (
    <div className="srch-loadmore">
      {items.length > 0 && (
        <ul className={type === "articles" ? "srch-hits srch-hits-appended" : "srch-people"}>
          {items.map((item) =>
            type === "articles" ? (
              <li key={(item as SearchHit).slug}>
                <ArticleResult
                  article={item as SearchHit}
                  terms={terms}
                  saved={saved.has((item as SearchHit).slug)}
                  signedIn={signedIn}
                />
              </li>
            ) : type === "desks" ? (
              <DeskResult
                key={(item as DeskHit).slug}
                desk={item as DeskHit}
                signedIn={signedIn}
                follow={follows[`desk:${(item as DeskHit).slug}`]}
                returnTo={returnTo}
              />
            ) : (
              <PersonResult
                key={(item as AuthorCard).slug}
                person={item as AuthorCard}
                signedIn={signedIn}
                follow={follows[`author:${(item as AuthorCard).slug}`]}
                viewerId={viewerId}
                returnTo={returnTo}
              />
            ),
          )}
        </ul>
      )}
      {error && (
        <p className="srch-error" role="status">
          Couldn&apos;t load more results.{" "}
          <button type="button" onClick={() => void load()}>
            Try again →
          </button>
        </p>
      )}
      {!done && (
        <button
          type="button"
          className="button outline srch-more-btn"
          disabled={loading}
          onClick={() => void load()}
        >
          {loading ? "Loading…" : `Load more results (${page} of ${totalPages})`}
        </button>
      )}
    </div>
  );
}
