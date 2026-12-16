import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import FeedBrowser from "@/components/FeedBrowser";
import { PageSkeleton } from "@/components/States";
import { getSessionUser } from "@/lib/auth";
import {
  cleanSlug,
  FEED_FILTERS,
  feedSources,
  followingFeed,
  type FeedFilter,
  type FeedSort,
} from "@/lib/follows";
import { fetchSavedSlugs } from "@/lib/queries";

export const metadata: Metadata = {
  title: "Following feed",
  description: "Stories from the desks and voices you follow.",
  robots: { index: false, follow: false },
};

type Props = {
  searchParams: Promise<{ filter?: string; target?: string; sort?: string }>;
};

const TABS: { key: FeedFilter; label: string }[] = [
  { key: "all", label: "All stories" },
  { key: "desks", label: "Desks" },
  { key: "journalists", label: "Journalists" },
  { key: "editors", label: "Editors" },
];

async function FeedContent({ searchParams }: Props) {
  const user = await getSessionUser();
  if (!user) redirect("/signin?next=/feed");

  const params = await searchParams;
  const filter: FeedFilter = FEED_FILTERS.includes(params.filter as FeedFilter)
    ? (params.filter as FeedFilter)
    : "all";
  const sort: FeedSort = params.sort === "oldest" ? "oldest" : "newest";
  const target = cleanSlug(params.target);

  const [feed, sources] = await Promise.all([
    followingFeed(user.id, { filter, target, sort }),
    feedSources(user.id),
  ]);
  const scopes = filter === "all" ? [] : sources[filter];
  const savedSlugs = await fetchSavedSlugs(
    user.id,
    feed.articles.map((a) => a.slug),
  );

  const href = (f: FeedFilter, t = "", s: FeedSort = sort) =>
    `/feed?filter=${f}${t ? `&target=${t}` : ""}${s === "oldest" ? "&sort=oldest" : ""}`;

  return (
    <div className="feed">
      <header className="dir-head following-head">
        <div className="following-head-text">
          <p className="kicker">Personalised</p>
          <h1>Following</h1>
          <p className="dek">Stories from the desks and voices you follow.</p>
        </div>
        <Link href="/following" className="button ghost small feed-manage">
          <svg
            viewBox="0 0 24 24"
            width="13"
            height="13"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M10.325 4.317a1.724 1.724 0 0 1 3.35 0 1.724 1.724 0 0 0 2.573 1.066 1.724 1.724 0 0 1 2.37 2.37 1.724 1.724 0 0 0 1.065 2.572 1.724 1.724 0 0 1 0 3.35 1.724 1.724 0 0 0-1.066 2.573 1.724 1.724 0 0 1-2.37 2.37 1.724 1.724 0 0 0-2.572 1.065 1.724 1.724 0 0 1-3.35 0 1.724 1.724 0 0 0-2.573-1.066 1.724 1.724 0 0 1-2.37-2.37 1.724 1.724 0 0 0-1.065-2.572 1.724 1.724 0 0 1 0-3.35 1.724 1.724 0 0 0 1.066-2.573 1.724 1.724 0 0 1 2.37-2.37 1.724 1.724 0 0 0 2.572-1.065Z" />
            <path d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
          </svg>
          Manage following
        </Link>
      </header>

      <nav className="follow-tabs" aria-label="Feed tabs">
        {TABS.map((tab) => (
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

      {filter !== "all" && scopes.length > 0 && (
        <nav
          className="follow-tabs feed-scopes"
          aria-label={`${TABS.find((t) => t.key === filter)?.label} you follow`}
        >
          <Link
            href={href(filter)}
            className={`follow-tab feed-scope${!target ? " active" : ""}`}
            aria-current={!target ? "page" : undefined}
          >
            All
          </Link>
          {scopes.map((scope) => (
            <Link
              key={scope.slug}
              href={href(filter, scope.slug)}
              className={`follow-tab feed-scope${target === scope.slug ? " active" : ""}`}
              aria-current={target === scope.slug ? "page" : undefined}
            >
              {scope.name}
            </Link>
          ))}
        </nav>
      )}

      <FeedBrowser
        key={`${filter}:${target}:${sort}`}
        filter={filter}
        target={target}
        sort={sort}
        initial={feed}
        savedSlugs={savedSlugs}
        sourceCount={scopes.length}
      />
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
