import Link from "next/link";
import type { Section } from "@/lib/api";
import type { Paged, ReadItem } from "@/lib/reading";
import { ClearHistoryButton } from "./actions";
import { fmtDay, tabHref } from "./utils";

const DAY = 86_400_000;

type Bucket = "Today" | "Yesterday" | "This week" | "Earlier";
const BUCKETS: Bucket[] = ["Today", "Yesterday", "This week", "Earlier"];

function bucketOf(iso: string, now: Date): Bucket {
  const read = new Date(iso);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = new Date(read.getFullYear(), read.getMonth(), read.getDate());
  const diff = today.getTime() - day.getTime();
  if (diff <= 0) return "Today";
  if (diff <= DAY) return "Yesterday";
  if (diff <= 7 * DAY) return "This week";
  return "Earlier";
}

// The Reading history tab: read stories grouped by when they were last
// opened, with search, desk filtering and a confirmed clear-history action.
export default function ReadingHistory({
  result,
  sections,
  q,
  desk,
}: {
  result: Paged<ReadItem>;
  sections: Section[];
  q: string;
  desk: string;
}) {
  const filtered = Boolean(q || desk);
  const href = (page: number) =>
    tabHref("history", { q, desk: desk || undefined, page });

  const now = new Date();
  const groups = new Map<Bucket, ReadItem[]>();
  for (const item of result.items) {
    const bucket = bucketOf(item.readAt, now);
    groups.set(bucket, [...(groups.get(bucket) ?? []), item]);
  }

  return (
    <section className="profile-panel">
      <div className="profile-toolbar-row">
        <form className="profile-toolbar" action="/profile" method="get" role="search">
          <input type="hidden" name="tab" value="history" />
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder="Search reading history"
            aria-label="Search reading history"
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
          <button type="submit" className="button small">
            Apply
          </button>
          {filtered ? (
            <Link href="/profile?tab=history" className="more">
              Clear
            </Link>
          ) : null}
        </form>
        {result.total > 0 && !filtered ? <ClearHistoryButton /> : null}
      </div>

      {result.items.length ? (
        <>
          {BUCKETS.map((bucket) => {
            const items = groups.get(bucket);
            if (!items?.length) return null;
            return (
              <div className="hist-group" key={bucket}>
                <h2 className="hist-label">{bucket}</h2>
                <ol className="hist-list">
                  {items.map((item) => (
                    <li className="hist-row" key={item.article.slug}>
                      <Link
                        href={`/article/${item.article.slug}`}
                        className="card-image hist-thumb"
                        tabIndex={-1}
                        aria-hidden="true"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={item.article.image} alt="" loading="lazy" />
                      </Link>
                      <div className="hist-body">
                        <h3>
                          <Link href={`/article/${item.article.slug}`}>
                            {item.article.title}
                          </Link>
                        </h3>
                        <p className="meta">
                          <span>{item.article.subsectionName ?? item.article.sectionName}</span>
                          <span>{item.article.readMinutes} min read</span>
                          <span>Last read {fmtDay(item.readAt)}</span>
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            );
          })}
          {result.pages > 1 && (
            <nav className="pager" aria-label="Reading history pages">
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
          Nothing in your history matches that search.{" "}
          <Link href="/profile?tab=history" className="more">
            Show everything →
          </Link>
        </p>
      ) : (
        <div className="profile-empty">
          <h2>No reading history yet</h2>
          <p className="side-note">Stories you open will show up here, grouped by day.</p>
          <Link href="/" className="button outline">
            Start reading
          </Link>
        </div>
      )}
    </section>
  );
}
