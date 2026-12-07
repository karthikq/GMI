import Link from "next/link";
import type { Section } from "@/lib/api";
import type { Paged, SavedItem } from "@/lib/reading";
import SaveCard from "./SaveCard";
import { tabHref } from "./utils";

// The Saved stories tab: every bookmarked story behind search, desk filter,
// saved-date sort and pagination. Filtering runs server-side through the
// GET form — no client JS needed.
export default function SavedStories({
  result,
  sections,
  q,
  desk,
  sort,
}: {
  result: Paged<SavedItem>;
  sections: Section[];
  q: string;
  desk: string;
  sort: string;
}) {
  const filtered = Boolean(q || desk || sort === "oldest");
  const href = (page: number) =>
    tabHref("saved", { q, desk: desk || undefined, sort: sort === "oldest" ? "oldest" : undefined, page });

  return (
    <section className="profile-panel">
      <form className="profile-toolbar" action="/profile" method="get" role="search">
        <input type="hidden" name="tab" value="saved" />
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Search saved stories"
          aria-label="Search saved stories"
          maxLength={80}
        />
        <select name="desk" defaultValue={desk} aria-label="Filter by desk">
          <option value="">All desks</option>
          {sections.map((section) => (
            <option key={section.slug} value={section.slug}>
              {section.name}
            </option>
          ))}
        </select>
        <select name="sort" defaultValue={sort} aria-label="Sort saved stories">
          <option value="new">Recently saved</option>
          <option value="oldest">Oldest saved</option>
        </select>
        <button type="submit" className="button small">
          Apply
        </button>
        {filtered ? (
          <Link href="/profile?tab=saved" className="more">
            Clear
          </Link>
        ) : null}
      </form>

      {result.items.length ? (
        <>
          <p className="side-note">
            {result.total} saved {result.total === 1 ? "story" : "stories"}
          </p>
          <div className="saved-grid">
            {result.items.map((item) => (
              <SaveCard key={item.article.slug} article={item.article} removable />
            ))}
          </div>
          {result.pages > 1 && (
            <nav className="pager" aria-label="Saved stories pages">
              {result.page > 1 ? (
                <Link href={href(result.page - 1)} className="tag">
                  ← Newer
                </Link>
              ) : (
                <span />
              )}
              <span className="pager-info">
                Page {result.page} of {result.pages}
              </span>
              {result.page < result.pages ? (
                <Link href={href(result.page + 1)} className="tag">
                  Older →
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </>
      ) : filtered ? (
        <p className="side-note">
          No saved stories match that search.{" "}
          <Link href="/profile?tab=saved" className="more">
            Show everything →
          </Link>
        </p>
      ) : (
        <div className="profile-empty">
          <h2>Nothing saved yet</h2>
          <p className="side-note">
            Tap the bookmark on any story and it will wait for you here.
          </p>
          <Link href="/" className="button outline">
            Browse today&apos;s edition
          </Link>
        </div>
      )}
    </section>
  );
}
