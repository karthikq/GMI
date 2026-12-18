import Link from "next/link";
import type { StoryRow } from "@/lib/analytics";
import { StoryMenu } from "./actions";
import { fmtDay, tabHref } from "./utils";

const PER_PAGE = 10;

const STATUSES = [
  { id: "all", label: "All stories" },
  { id: "published", label: "Published" },
  { id: "scheduled", label: "Scheduled" },
] as const;

type Status = (typeof STATUSES)[number]["id"];

// The Your stories tab for editorial accounts. The workflow only has two
// states — published and scheduled — so those are the only filters offered.
export default function PublishedStories({
  stories,
  status,
  q,
  page,
  analytics,
}: {
  stories: StoryRow[];
  status: string;
  q: string;
  page: number;
  analytics: boolean;
}) {
  const active: Status = status === "published" || status === "scheduled" ? status : "all";
  const query = q.trim().toLowerCase();
  const filtered = stories.filter(
    (story) =>
      (active === "all" || (active === "scheduled" ? story.scheduled : !story.scheduled)) &&
      (!query || story.title.toLowerCase().includes(query)),
  );

  const pages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const current = Math.min(Math.max(1, page), pages);
  const items = filtered.slice((current - 1) * PER_PAGE, current * PER_PAGE);

  const href = (over: { status?: string; page?: number }) =>
    tabHref("stories", {
      status: over.status ?? (active === "all" ? undefined : active),
      q,
      page: over.page,
    });

  return (
    <section className="profile-panel">
      <div className="profile-toolbar-row">
        <nav className="desk-tabs" aria-label="Story status">
          {STATUSES.map((item) => (
            <Link
              key={item.id}
              href={href({ status: item.id === "all" ? undefined : item.id, page: undefined })}
              className={`tag${active === item.id ? " solid" : ""}`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <Link href="/write" className="button small">
          Write a story
        </Link>
      </div>

      <form className="profile-toolbar" action="/profile" method="get" role="search">
        <input type="hidden" name="tab" value="stories" />
        {active !== "all" ? <input type="hidden" name="status" value={active} /> : null}
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Search your stories"
          aria-label="Search your stories"
          maxLength={80}
        />
        <button type="submit" className="button small">
          Search
        </button>
        {q ? (
          <Link href={href({ page: undefined })} className="more">
            Clear
          </Link>
        ) : null}
      </form>

      {items.length ? (
        <>
          <p className="side-note">
            {filtered.length} {filtered.length === 1 ? "story" : "stories"}
          </p>
          <ol className="story-rows">
            {items.map((story) => (
              <li className="story-row" key={story.slug}>
                <Link
                  href={`/article/${story.slug}`}
                  className="card-image story-thumb"
                  tabIndex={-1}
                  aria-hidden="true"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={story.image} alt="" loading="lazy" />
                </Link>
                <div className="story-row-body">
                  <h3>
                    <Link href={`/article/${story.slug}`}>{story.title}</Link>
                  </h3>
                  <p className="meta">
                    <span>{story.sectionName}</span>
                    <span className={`story-status${story.scheduled ? " scheduled" : " published"}`}>
                      {story.scheduled ? "Scheduled" : "Published"}
                    </span>
                    <span>
                      {story.scheduled ? "Runs" : "Updated"} {fmtDay(story.updatedAt ?? story.publishedAt)}
                    </span>
                    <span>
                      {story.readers} {story.readers === 1 ? "reader" : "readers"}
                    </span>
                  </p>
                </div>
                <div className="story-row-actions">
                  <Link href={`/article/${story.slug}/edit`} className="more">
                    Edit
                  </Link>
                  <StoryMenu slug={story.slug} analytics={analytics} />
                </div>
              </li>
            ))}
          </ol>
          {pages > 1 && (
            <nav className="pager" aria-label="Your stories pages">
              {current > 1 ? (
                <Link href={href({ page: current - 1 })} className="tag">
                  ← Newer
                </Link>
              ) : (
                <span />
              )}
              <span className="pager-info">
                Page {current} of {pages}
              </span>
              {current < pages ? (
                <Link href={href({ page: current + 1 })} className="tag">
                  Older →
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </>
      ) : (
        <div className="profile-empty">
          <h2>{q || active !== "all" ? "No stories match" : "No stories yet"}</h2>
          <p className="side-note">
            {q || active !== "all"
              ? "Try a different search or filter."
              : "Stories you publish will show up here with their reader counts."}
          </p>
          <Link href="/write" className="button outline">
            Write a story
          </Link>
        </div>
      )}
    </section>
  );
}
