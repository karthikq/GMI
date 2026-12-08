import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import ArticleCard from "@/components/ArticleCard";
import { ARCHIVE_OPTIONS } from "@/lib/archive";
import { Offline, PageSkeleton } from "@/components/States";
import { getArticles, getSectionTree } from "@/lib/api";
import { getViewer, viewerCan } from "@/lib/access";
import { listArchiveCollections } from "@/lib/archives";
import { ARTICLE_TYPE_LABELS, ARTICLE_TYPES, isArticleType } from "@/lib/taxonomy";

export const metadata: Metadata = {
  title: "Archive",
  description: "Browse the Good Morning Indian archive by week.",
  alternates: { canonical: "/archive" },
};

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const validDays = new Set(ARCHIVE_OPTIONS.map((o) => o.days));
const SORTS: { id: string; label: string }[] = [
  { id: "newest", label: "Newest first" },
  { id: "oldest", label: "Oldest first" },
  { id: "most-read", label: "Most read" },
];

const str = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim() ?? "";

// Year+month convenience filters become an explicit [from,to] window in
// UTC — matching the way every other release date is handled.
function monthWindow(year: string, month: string): { from?: string; to?: string } {
  const y = Number(year);
  const m = Number(month);
  if (!y || !m || y < 1990 || y > 2100 || m < 1 || m > 12) return {};
  const from = new Date(Date.UTC(y, m - 1, 1));
  const to = new Date(Date.UTC(y, m, 1));
  return { from: from.toISOString(), to: to.toISOString() };
}

async function AdvancedResults({
  entitled,
  params,
}: {
  entitled: boolean;
  params: Record<string, string | string[] | undefined>;
}) {
  const q = str(params.q).slice(0, 120);
  const section = str(params.section).slice(0, 60);
  const subsection = str(params.subsection).slice(0, 60);
  const author = str(params.author).slice(0, 80);
  const type = str(params.type);
  const sort = SORTS.some((s) => s.id === str(params.sort)) ? str(params.sort) : "newest";
  const from = str(params.from);
  const to = str(params.to);
  const year = str(params.year);
  const month = str(params.month);
  const page = Math.max(1, Number(str(params.page)) || 1);
  const limit = 24;

  if (!entitled) {
    return (
      <section className="paywall archive-locked" aria-label="Premium archive">
        <span className="premium-badge plus">Premium Plus</span>
        <h2>The advanced archive is a Premium Plus feature</h2>
        <p>Keyword, date-range, desk, author and article-type search — plus curated collections — for members.</p>
        <Link href="/subscribe" className="button">
          Get Premium Plus
        </Link>
      </section>
    );
  }

  const window = monthWindow(year, month);
  const result = await getArticles({
    ...(q ? { q } : {}),
    ...(section ? { section } : {}),
    ...(subsection ? { subsection } : {}),
    ...(author ? { author } : {}),
    ...(isArticleType(type) ? { articleType: type } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    ...(window.from ? { from: window.from, to: window.to } : {}),
    sort: sort as "newest" | "oldest" | "most-read",
    limit,
    offset: (page - 1) * limit,
  });
  if (!result) return <Offline />;
  const pages = Math.max(1, Math.ceil(result.total / limit));

  const query = new URLSearchParams();
  for (const [key, value] of Object.entries({
    q, section, subsection, author, type, sort, from, to, year, month,
  })) {
    if (value) query.set(key, value);
  }
  query.set("search", "1");

  return (
    <section className="archive-results" aria-label="Search results">
      <p className="archive-count">
        {result.total} {result.total === 1 ? "story" : "stories"}
      </p>
      <div className="results">
        {result.articles.map((article) => (
          <ArticleCard key={article.slug} article={article} variant="row" />
        ))}
        {!result.articles.length && <p>No stories match those filters.</p>}
      </div>
      {pages > 1 && (
        <nav className="archive-nav" aria-label="Pages">
          {page > 1 && (
            <Link href={`/archive?${query.toString()}&page=${page - 1}`}>← Newer</Link>
          )}
          <span>
            Page {page} of {pages}
          </span>
          {page < pages && (
            <Link href={`/archive?${query.toString()}&page=${page + 1}`}>Older →</Link>
          )}
        </nav>
      )}
    </section>
  );
}

async function Results({ searchParams }: Props) {
  const params = await searchParams;
  const viewer = await getViewer();
  const entitled = viewerCan(viewer, "premium-archives");
  const searching = str(params.search) === "1";

  const [tree, collections] = await Promise.all([
    getSectionTree().then((t) => t ?? []).catch(() => []),
    listArchiveCollections(entitled).catch(() => []),
  ]);
  const years = Array.from({ length: 10 }, (_, i) => String(new Date().getUTCFullYear() - i));

  const filterForm = (
    <form className="archive-filters" method="get" action="/archive">
      <input type="hidden" name="search" value="1" />
      <div className="archive-filter-row">
        <label>
          <span>Search</span>
          <input type="search" name="q" defaultValue={str(params.q)} placeholder="Keywords…" maxLength={120} />
        </label>
        <label>
          <span>Desk</span>
          <select name="section" defaultValue={str(params.section)}>
            <option value="">All desks</option>
            {tree.map((section) => (
              <option key={section.slug} value={section.slug}>
                {section.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Topic</span>
          <select name="subsection" defaultValue={str(params.subsection)}>
            <option value="">All topics</option>
            {tree.flatMap((section) =>
              (section.children ?? []).map((sub) => (
                <option key={sub.slug} value={sub.slug}>
                  {sub.name}
                </option>
              )),
            )}
          </select>
        </label>
        <label>
          <span>Type</span>
          <select name="type" defaultValue={str(params.type)}>
            <option value="">All types</option>
            {ARTICLE_TYPES.map((type) => (
              <option key={type.id} value={type.id}>
                {ARTICLE_TYPE_LABELS[type.id]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="archive-filter-row">
        <label>
          <span>Author</span>
          <input type="text" name="author" defaultValue={str(params.author)} placeholder="Byline…" maxLength={80} />
        </label>
        <label>
          <span>Year</span>
          <select name="year" defaultValue={str(params.year)}>
            <option value="">Any year</option>
            {years.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Month</span>
          <select name="month" defaultValue={str(params.month)}>
            <option value="">Any month</option>
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {new Date(Date.UTC(2020, i, 1)).toLocaleString("en", { month: "long", timeZone: "UTC" })}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>From</span>
          <input type="date" name="from" defaultValue={str(params.from).slice(0, 10)} />
        </label>
        <label>
          <span>To</span>
          <input type="date" name="to" defaultValue={str(params.to).slice(0, 10)} />
        </label>
        <label>
          <span>Sort</span>
          <select name="sort" defaultValue={str(params.sort) || "newest"}>
            {SORTS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="button">
          Search
        </button>
      </div>
      {!entitled && (
        <p className="archive-lock-note">
          Advanced search is a <Link href="/subscribe">Premium Plus</Link> feature — filters run for
          members only.
        </p>
      )}
    </form>
  );

  if (searching) {
    return (
      <>
        <header className="page-head">
          <h1>News archive</h1>
          {filterForm}
        </header>
        <AdvancedResults entitled={entitled} params={params} />
      </>
    );
  }

  // Public default — the existing weekly buckets, unchanged.
  const days = validDays.has(Number(str(params.days))) ? Number(str(params.days)) : 7;
  const label = ARCHIVE_OPTIONS.find((o) => o.days === days)?.label ?? "This week";
  const result = await getArticles({ olderThanDays: days - 7, newerThanDays: days, limit: 30 });
  if (!result) return <Offline />;

  return (
    <>
      <header className="page-head">
        <h1>News archive</h1>
        <p>
          {result.total} {result.total === 1 ? "story" : "stories"} · {label}
        </p>
        <nav className="archive-nav" aria-label="Archive range">
          {ARCHIVE_OPTIONS.map((option) => (
            <Link
              key={option.days}
              href={`/archive?days=${option.days}`}
              className={option.days === days ? "archive-nav-current" : undefined}
              aria-current={option.days === days ? "page" : undefined}
            >
              {option.label}
            </Link>
          ))}
          <Link href="/archive?search=1" className="archive-nav-advanced">
            Advanced search{entitled ? "" : " · Premium Plus"}
          </Link>
        </nav>
      </header>
      <div className="results">
        {result.articles.map((article) => (
          <ArticleCard key={article.slug} article={article} variant="row" />
        ))}
        {!result.articles.length && <p>No stories in the archive for this range.</p>}
      </div>
      {collections.length > 0 && (
        <section className="archive-collections" aria-label="Collections">
          {collections.map((collection) => (
            <div key={collection.id} className="archive-collection">
              <div className="sec-head">
                <h2>
                  {collection.name}
                  {collection.premiumOnly && <span className="tag premium-plus">Premium Plus</span>}
                </h2>
                {collection.description && (
                  <p className="collection-blurb">{collection.description}</p>
                )}
              </div>
              <div className="grid">
                {collection.articles.map((article) => (
                  <ArticleCard key={collection.id} article={article} />
                ))}
              </div>
            </div>
          ))}
        </section>
      )}
    </>
  );
}

export default function ArchivePage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Results {...props} />
    </Suspense>
  );
}
