import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import type { InitialFollow } from "@/components/FollowButton";
import FilterForm from "@/components/search/FilterForm";
import FilterSheet from "@/components/search/FilterSheet";
import LoadMore from "@/components/search/LoadMore";
import RecentSearches from "@/components/search/RecentSearches";
import { ArticleResult, DeskResult, PersonResult } from "@/components/search/rows";
import SearchBar from "@/components/search/SearchBar";
import SearchSkeleton from "@/components/search/Skeleton";
import SortSelect from "@/components/search/SortSelect";
import { Offline } from "@/components/States";
import { getSessionUser } from "@/lib/auth";
import { getFollowStatuses } from "@/lib/follows";
import { fetchSavedSlugs } from "@/lib/queries";
import { canonical } from "@/lib/seo";
import {
  authorNamesFor,
  availableKinds,
  DATE_LABELS,
  DESK_PAGE_SIZE,
  filterDesks,
  highlightTerms,
  KIND_LABELS,
  parseSearchState,
  PEOPLE_PAGE_SIZE,
  popularDesks,
  SEARCH_PAGE_SIZE,
  SEARCH_TABS,
  searchHref,
  siteSearch,
  stateToParams,
  trendingTopics,
  type SearchState,
  type SearchTab,
} from "@/lib/search";

export const metadata: Metadata = {
  title: "Search",
  description: "Search the GoodMorningIndian archive — stories, desks, journalists and editors.",
  alternates: { canonical: canonical("/search") },
  // Internal search results are a utility page — keep them out of the index.
  robots: { index: false, follow: false },
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const TAB_LABELS: Record<SearchTab, string> = {
  all: "All",
  articles: "Articles",
  journalists: "Journalists",
  editors: "Editors",
  desks: "Desks",
};

// Which filter fieldsets apply to a tab: articles take everything, people
// tabs take the desk filter only, the desks tab takes none.
const filterVariant = (tab: SearchTab): "articles" | "people" | "none" =>
  tab === "all" || tab === "articles" ? "articles" : tab === "desks" ? "none" : "people";

const countFor = (state: SearchState) =>
  state.desks.length +
  state.kinds.length +
  state.authors.length +
  (state.date !== "any" ? 1 : 0);

type PageData = Awaited<ReturnType<typeof siteSearch>>;

function TabNav({ state, counts }: { state: SearchState; counts: PageData["counts"] }) {
  const countForTab = (tab: SearchTab) =>
    tab === "all"
      ? counts.articles + counts.journalists + counts.editors + counts.desks
      : counts[tab];
  return (
    <nav className="srch-tabs" aria-label="Result type">
      {SEARCH_TABS.map((tab) => {
        const count = countForTab(tab);
        return (
          <Link
            key={tab}
            href={searchHref(state, { tab, page: 1 })}
            className={`srch-tab${state.tab === tab ? " active" : ""}`}
            aria-current={state.tab === tab ? "page" : undefined}
          >
            {TAB_LABELS[tab]}
            <span className="srch-tab-count">{count}</span>
          </Link>
        );
      })}
    </nav>
  );
}

// Removable chips listing every active filter above the results.
function FilterChips({
  state,
  deskNames,
  authorNames,
}: {
  state: SearchState;
  deskNames: Map<string, string>;
  authorNames: Map<string, string>;
}) {
  const chips: { key: string; label: string; href: string }[] = [];
  const clear = (over: Partial<SearchState>) => searchHref(state, { ...over, page: 1 });

  for (const slug of state.desks) {
    chips.push({
      key: `desk:${slug}`,
      label: `Desk: ${deskNames.get(slug) ?? slug}`,
      href: clear({ desks: state.desks.filter((desk) => desk !== slug) }),
    });
  }
  for (const kind of state.kinds) {
    chips.push({
      key: `kind:${kind}`,
      label: `Type: ${KIND_LABELS[kind]}`,
      href: clear({ kinds: state.kinds.filter((item) => item !== kind) }),
    });
  }
  for (const slug of state.authors) {
    chips.push({
      key: `author:${slug}`,
      label: `Author: ${authorNames.get(slug) ?? slug}`,
      href: clear({ authors: state.authors.filter((author) => author !== slug) }),
    });
  }
  if (state.date !== "any") {
    chips.push({
      key: "date",
      label:
        state.date === "custom" && (state.from || state.to)
          ? `${state.from ?? "…"} → ${state.to ?? "…"}`
          : DATE_LABELS[state.date],
      href: clear({ date: "any", from: undefined, to: undefined }),
    });
  }
  if (!chips.length) return null;

  return (
    <ul className="srch-chips" aria-label="Active filters">
      {chips.map((chip) => (
        <li key={chip.key}>
          <Link href={chip.href} className="srch-chip" aria-label={`Remove filter ${chip.label}`}>
            {chip.label}
            <span aria-hidden="true">×</span>
          </Link>
        </li>
      ))}
      <li>
        <Link href={searchHref(state, { desks: [], kinds: [], authors: [], date: "any", from: undefined, to: undefined, page: 1 })} className="srch-chip srch-chip-clear">
          Clear all
        </Link>
      </li>
    </ul>
  );
}

function Pager({ state, page, pages, total, size }: {
  state: SearchState;
  page: number;
  pages: number;
  total: number;
  size: number;
}) {
  if (pages <= 1) {
    return total > 0 ? (
      <p className="srch-pager-note">
        Showing {total} {total === 1 ? "result" : "results"}
      </p>
    ) : null;
  }
  const from = total === 0 ? 0 : (page - 1) * size + 1;
  const to = Math.min(total, page * size);

  // Compact window: first/last plus two pages either side of current.
  const wanted = new Set<number>([1, pages]);
  for (let p = Math.max(1, page - 2); p <= Math.min(pages, page + 2); p++) wanted.add(p);
  const ordered = [...wanted].sort((a, b) => a - b);

  return (
    <nav className="pager srch-pager" aria-label="Pagination">
      <p className="srch-pager-note">
        Showing {from}–{to} of {total} results
      </p>
      <div className="srch-pager-links">
        {page > 1 && (
          <Link href={searchHref(state, { page: page - 1 })} className="tag">
            ← Previous
          </Link>
        )}
        {ordered.map((p, index) => (
          <span key={p} className="srch-pager-item">
            {index > 0 && ordered[index - 1] < p - 1 && <span className="srch-pager-gap">…</span>}
            {p === page ? (
              <span className="tag solid" aria-current="page">
                {p}
              </span>
            ) : (
              <Link href={searchHref(state, { page: p })} className="tag">
                {p}
              </Link>
            )}
          </span>
        ))}
        {page < pages && (
          <Link href={searchHref(state, { page: page + 1 })} className="tag">
            Next →
          </Link>
        )}
      </div>
    </nav>
  );
}

function NoResults({ state, hasFilters }: { state: SearchState; hasFilters: boolean }) {
  return (
    <div className="srch-empty">
      <svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true">
        <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path
          d="m16.5 16.5 4.5 4.5"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
      <h2>No results found</h2>
      <p>
        Nothing in the archive matched{state.q ? <> “{state.q}”</> : " your filters"}. Check the
        spelling or try different keywords.
      </p>
      <div className="srch-empty-actions">
        {hasFilters && (
          <Link href={state.q ? `/search?q=${encodeURIComponent(state.q)}` : "/search"} className="button outline">
            Clear filters
          </Link>
        )}
        <Link href="/author" className="button outline">
          Explore desks &amp; people
        </Link>
      </div>
    </div>
  );
}

function SectionHeading({ title, href }: { title: string; href?: string }) {
  return (
    <header className="srch-group-head">
      <h2>{title}</h2>
      {href && (
        <Link href={href} className="srch-group-all">
          View all →
        </Link>
      )}
    </header>
  );
}

async function SearchView({ searchParams }: Props) {
  const state = parseSearchState(await searchParams);
  const filtersActive = countFor(state) > 0;

  const [user, deskOptions, trending, popular, results] = await Promise.all([
    getSessionUser(),
    filterDesks(),
    trendingTopics(),
    popularDesks(6),
    state.q || filtersActive ? siteSearch(state).catch(() => null) : Promise.resolve(null),
  ]);

  const barDesks = popular.map((desk) => ({ slug: desk.slug, name: desk.name }));

  const header = (
    <header className="srch-head">
      <p className="kicker">Explore the archive</p>
      <h1>Search</h1>
      <p className="dek">Discover stories, perspectives and journalists.</p>
      <SearchBar initialQ={state.q} tab={state.tab} trending={trending} desks={barDesks} />
    </header>
  );

  // Empty state: no query and no filters → the discovery page.
  if (!state.q && !filtersActive) {
    return (
      <div className="srch-wrap">
        {header}
        <div className="srch-discovery">
          <RecentSearches />
          {popular.length > 0 && (
            <section className="srch-discovery-block">
              <div className="srch-discovery-head">
                <h2>Popular desks</h2>
              </div>
              <ul className="srch-topic-list">
                {popular.map((desk) => (
                  <li key={desk.slug}>
                    <Link href={`/${desk.slug}`} className="srch-topic">
                      {desk.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {trending.length > 0 && (
            <section className="srch-discovery-block">
              <div className="srch-discovery-head">
                <h2>Trending topics</h2>
              </div>
              <ul className="srch-topic-list">
                {trending.map((topic) => (
                  <li key={topic}>
                    <Link href={`/search?q=${encodeURIComponent(topic)}`} className="srch-topic">
                      {topic}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    );
  }

  if (!results) {
    return (
      <div className="srch-wrap">
        {header}
        <Offline />
      </div>
    );
  }

  // Saved + followed state for everything rendered on this page.
  const slugs = results.articles?.items.map((article) => article.slug) ?? [];
  const followTargets: { targetType: "author" | "desk"; targetId: string }[] = [
    ...(results.journalists?.items ?? []),
    ...(results.editors?.items ?? []),
  ].map((author) => ({ targetType: "author" as const, targetId: author.slug }));
  for (const desk of results.desks?.items ?? []) {
    followTargets.push({ targetType: "desk", targetId: desk.slug });
  }
  const [followMap, savedList, authorNames] = await Promise.all([
    getFollowStatuses(user?.id, followTargets),
    user && slugs.length ? fetchSavedSlugs(user.id, slugs) : Promise.resolve([] as string[]),
    authorNamesFor(state.authors),
  ]);
  const saved = new Set(savedList);
  const follow = (key: string): InitialFollow | undefined => followMap.get(key);

  const deskNames = new Map(deskOptions.map((desk) => [desk.slug, desk.name]));
  const kinds = availableKinds(new Set(deskOptions.map((desk) => desk.slug))).map((id) => ({
    id,
    label: KIND_LABELS[id],
  }));
  const authorPicks = state.authors.map((slug) => ({
    slug,
    name: authorNames.get(slug) ?? slug,
  }));
  const variant = filterVariant(state.tab);
  const returnTo = searchHref(state);
  const apiParams = stateToParams(state);
  delete apiParams.page;
  const terms = highlightTerms(state.q);
  const signedIn = Boolean(user);

  const formState = {
    q: state.q,
    tab: state.tab,
    sort: state.sort,
    desks: state.desks,
    kinds: state.kinds,
    authors: state.authors,
    date: state.date,
    from: state.from,
    to: state.to,
  };
  const filters = (id: string) => (
    <FilterForm
      id={id}
      state={formState}
      desks={deskOptions}
      kinds={kinds}
      authors={authorPicks}
      variant={variant}
    />
  );

  // Per-tab results block.
  const peopleList = (
    key: "journalists" | "editors",
    label: string,
    viewAll?: string,
  ) => {
    const list = results[key];
    if (!list?.items.length) return null;
    return (
      <section className="srch-group">
        <SectionHeading title={label} href={viewAll} />
        <ul className="srch-people">
          {list.items.map((person) => (
            <PersonResult
              key={person.slug}
              person={person}
              signedIn={signedIn}
              follow={follow(`author:${person.slug}`)}
              viewerId={user?.id}
              returnTo={returnTo}
            />
          ))}
        </ul>
      </section>
    );
  };

  const deskList = (viewAll?: string) => {
    const list = results.desks;
    if (!list?.items.length) return null;
    return (
      <section className="srch-group">
        <SectionHeading title="Desks" href={viewAll} />
        <ul className="srch-people">
          {list.items.map((desk) => (
            <DeskResult
              key={desk.slug}
              desk={desk}
              signedIn={signedIn}
              follow={follow(`desk:${desk.slug}`)}
              returnTo={returnTo}
            />
          ))}
        </ul>
      </section>
    );
  };

  const articleHits = (viewAll?: string) => {
    const list = results.articles;
    if (!list?.items.length) return null;
    return (
      <section className="srch-group">
        <SectionHeading title="Articles" href={viewAll} />
        <div className="srch-hits">
          {list.items.map((article) => (
            <ArticleResult
              key={article.slug}
              article={article}
              terms={terms}
              saved={saved.has(article.slug)}
              signedIn={signedIn}
            />
          ))}
        </div>
      </section>
    );
  };

  const activeTotal = (() => {
    switch (state.tab) {
      case "articles":
        return results.articles?.total ?? 0;
      case "journalists":
        return results.journalists?.total ?? 0;
      case "editors":
        return results.editors?.total ?? 0;
      case "desks":
        return results.desks?.total ?? 0;
      default:
        return (
          results.counts.articles +
          results.counts.journalists +
          results.counts.editors +
          results.counts.desks
        );
    }
  })();

  const anyResults =
    (results.articles?.items.length ?? 0) +
      (results.journalists?.items.length ?? 0) +
      (results.editors?.items.length ?? 0) +
      (results.desks?.items.length ?? 0) >
    0;

  return (
    <div className="srch-wrap">
      {header}
      <TabNav state={state} counts={results.counts} />

      <div className={`srch-layout${variant === "none" ? " solo" : ""}`}>
        {variant !== "none" && (
          <aside className="srch-aside" aria-label="Search filters">
            <div className="srch-aside-head">
              <h2>Filters</h2>
              {filtersActive && <span className="srch-aside-count">{countFor(state)}</span>}
            </div>
            {filters("srch-filters-desktop")}
          </aside>
        )}

        <div className="srch-results">
          <div className="srch-toolbar">
            <p className="srch-toolbar-count">
              <strong>{activeTotal.toLocaleString("en-IN")}</strong>{" "}
              {activeTotal === 1 ? "result" : "results"}
              {state.q && (
                <>
                  {" "}
                  for <span className="srch-toolbar-q">“{state.q}”</span>
                </>
              )}
            </p>
            <div className="srch-toolbar-tools">
              {variant !== "none" && (
                <FilterSheet
                  count={countFor(state)}
                  formId="srch-filters-mobile"
                  resetHref={searchHref(state, {
                    desks: [],
                    kinds: [],
                    authors: [],
                    date: "any",
                    from: undefined,
                    to: undefined,
                    page: 1,
                  })}
                >
                  {filters("srch-filters-mobile")}
                </FilterSheet>
              )}
              {(state.tab === "all" || state.tab === "articles") && (
                <SortSelect sort={state.sort} params={apiParams} />
              )}
            </div>
          </div>

          <FilterChips state={state} deskNames={deskNames} authorNames={authorNames} />

          {!anyResults && <NoResults state={state} hasFilters={filtersActive} />}

          {state.tab === "all" && anyResults && (
            <>
              {deskList(searchHref(state, { tab: "desks", page: 1 }))}
              {peopleList("journalists", "Journalists", searchHref(state, { tab: "journalists", page: 1 }))}
              {peopleList("editors", "Editors", searchHref(state, { tab: "editors", page: 1 }))}
              {articleHits()}
              {results.articles && (
                <Pager
                  state={state}
                  page={results.articles.page}
                  pages={results.articles.pages}
                  total={results.articles.total}
                  size={SEARCH_PAGE_SIZE}
                />
              )}
              {results.articles && results.articles.pages > 1 && (
                <LoadMore
                  type="articles"
                  apiQuery={apiParams}
                  initialPage={results.articles.page}
                  pages={results.articles.pages}
                  terms={terms}
                  signedIn={signedIn}
                  returnTo={returnTo}
                />
              )}
            </>
          )}

          {state.tab === "articles" && (
            <>
              {articleHits()}
              {results.articles && (
                <Pager
                  state={state}
                  page={results.articles.page}
                  pages={results.articles.pages}
                  total={results.articles.total}
                  size={SEARCH_PAGE_SIZE}
                />
              )}
              {results.articles && results.articles.pages > 1 && (
                <LoadMore
                  type="articles"
                  apiQuery={apiParams}
                  initialPage={results.articles.page}
                  pages={results.articles.pages}
                  terms={terms}
                  signedIn={signedIn}
                  returnTo={returnTo}
                />
              )}
            </>
          )}

          {(state.tab === "journalists" || state.tab === "editors") && (
            <>
              {peopleList(state.tab, TAB_LABELS[state.tab])}
              {(() => {
                const people = results[state.tab];
                if (!people) return null;
                return (
                  <>
                    <Pager
                      state={state}
                      page={people.page}
                      pages={people.pages}
                      total={people.total}
                      size={PEOPLE_PAGE_SIZE}
                    />
                    {people.pages > 1 && (
                      <LoadMore
                        type={state.tab}
                        apiQuery={apiParams}
                        initialPage={people.page}
                        pages={people.pages}
                        terms={terms}
                        signedIn={signedIn}
                        viewerId={user?.id}
                        returnTo={returnTo}
                      />
                    )}
                  </>
                );
              })()}
            </>
          )}

          {state.tab === "desks" && (
            <>
              {deskList()}
              {results.desks && (
                <Pager
                  state={state}
                  page={results.desks.page}
                  pages={results.desks.pages}
                  total={results.desks.total}
                  size={DESK_PAGE_SIZE}
                />
              )}
              {results.desks && results.desks.pages > 1 && (
                <LoadMore
                  type="desks"
                  apiQuery={apiParams}
                  initialPage={results.desks.page}
                  pages={results.desks.pages}
                  terms={terms}
                  signedIn={signedIn}
                  returnTo={returnTo}
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function SearchPage(props: Props) {
  return (
    <Suspense fallback={<SearchSkeleton />}>
      <SearchView {...props} />
    </Suspense>
  );
}
