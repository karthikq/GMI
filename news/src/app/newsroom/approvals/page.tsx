import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getSessionUser } from "@/lib/auth";
import { fetchSections } from "@/lib/queries";
import { approvalQueue, approvalStats } from "@/lib/reviewService";
import { listWebStories } from "@/lib/webStories";
import StatusChip from "@/components/StatusChip";

// Session- and database-driven pages — blocking routes under cacheComponents.
export const instant = false;

export const metadata: Metadata = {
  title: "Content approvals",
  description: "Review and manage submitted stories.",
  robots: { index: false },
};

const fmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

const TABS: Array<{ key: string; label: string; countKeys: string[] }> = [
  { key: "pending", label: "Pending", countKeys: ["pending_review"] },
  { key: "under_review", label: "Under review", countKeys: ["under_review"] },
  { key: "changes_requested", label: "Changes requested", countKeys: ["changes_requested"] },
  { key: "approved", label: "Approved", countKeys: ["approved"] },
  { key: "scheduled", label: "Scheduled", countKeys: ["scheduled"] },
  { key: "rejected", label: "Rejected", countKeys: ["rejected"] },
  { key: "all", label: "All submissions", countKeys: ["all"] },
];

function waitingLabel(hours?: number) {
  if (hours === undefined) return "—";
  if (hours < 1) return "<1h";
  if (hours < 48) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

export default async function ApprovalsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getSessionUser();
  if (!user || (user.role !== "admin" && user.role !== "editor")) {
    redirect("/profile");
  }
  const actor = {
    id: user.id,
    role: user.role,
    name: user.name,
    email: user.email,
    desks: user.desks,
  };

  const params = await searchParams;
  const rawTab = typeof params.tab === "string" ? params.tab : "pending";
  const tab = TABS.some((t) => t.key === rawTab) ? rawTab : "pending";
  const q = typeof params.q === "string" && params.q ? params.q : undefined;
  const desk = typeof params.desk === "string" && params.desk ? params.desk : undefined;
  const scope =
    params.scope === "mine" || params.scope === "unassigned" ? params.scope : undefined;
  const sort =
    params.sort === "newest" || params.sort === "updated" ? params.sort : "oldest";
  const page = Math.max(1, Number(params.page) || 1);

  const [result, stats, sections, webStoryQueue] = await Promise.all([
    approvalQueue(actor, {
      tab,
      q,
      desk,
      mine: scope === "mine",
      unassigned: scope === "unassigned",
      sort,
      page,
    }),
    approvalStats(actor),
    fetchSections(),
    listWebStories({
      status: "pending",
      page: 1,
      limit: 10,
      sort: "oldest",
      ...(user.role === "editor" && user.desks?.length ? { desks: user.desks } : {}),
    }),
  ]);
  if ("error" in result) redirect("/profile");

  const metrics: Array<{ label: string; value: number }> = [
    { label: "Pending review", value: stats.pending_review ?? 0 },
    { label: "Under review", value: stats.under_review ?? 0 },
    { label: "Changes requested", value: stats.changes_requested ?? 0 },
    { label: "Approved today", value: stats.approvedToday ?? 0 },
    { label: "Published today", value: stats.publishedToday ?? 0 },
    { label: "Rejected", value: stats.rejected ?? 0 },
  ];

  const counts = result.counts;
  const queueCount =
    (counts.pending_review ?? 0) +
    (counts.under_review ?? 0) +
    (counts.changes_requested ?? 0) +
    (tab === "pending" ? webStoryQueue.total : 0);
  const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));

  const buildUrl = (over: Record<string, string | number | undefined>) => {
    const usp = new URLSearchParams();
    const merged = { tab, q, desk, scope, sort, page, ...over };
    for (const [k, v] of Object.entries(merged)) {
      if (v !== undefined && v !== "") usp.set(k, String(v));
    }
    const s = usp.toString();
    return `/newsroom/approvals${s ? `?${s}` : ""}`;
  };

  return (
    <main className="wrap">
      <header className="page-head">
        <div>
          <p className="eyebrow">Newsroom</p>
          <h1>Content approvals</h1>
          <p className="lede">Review and manage submitted stories.</p>
        </div>
      </header>

      <div className="metric-strip">
        {metrics.map((m) => (
          <div className="metric" key={m.label}>
            <span className="metric-value">{m.value}</span>
            <span className="metric-label">{m.label}</span>
          </div>
        ))}
      </div>

      <nav className="desk-tabs" aria-label="Filter by status">
        {TABS.map((t) => {
          const n =
            t.key === "all" ? (counts.all ?? 0) : t.countKeys.reduce((s, k) => s + (counts[k] ?? 0), 0);
          return (
            <Link
              key={t.key}
              href={buildUrl({ tab: t.key, page: 1 })}
              className={`tag${tab === t.key ? " solid" : ""}`}
            >
              {t.label} ({t.key === "pending" ? n : n})
            </Link>
          );
        })}
      </nav>

      <form className="sub-filter" method="get" action="/newsroom/approvals">
        <input type="hidden" name="tab" value={tab} />
        <input
          type="search"
          name="q"
          placeholder="Search headlines…"
          defaultValue={q}
          aria-label="Search submissions"
        />
        <select name="desk" defaultValue={desk ?? ""} aria-label="Filter by desk">
          <option value="">All desks</option>
          {sections.map((d) => (
            <option key={d.slug} value={d.slug}>
              {d.name}
            </option>
          ))}
        </select>
        <select name="scope" defaultValue={scope ?? ""} aria-label="Assignment">
          <option value="">Any reviewer</option>
          <option value="mine">Assigned to me</option>
          <option value="unassigned">Unassigned</option>
        </select>
        <select name="sort" defaultValue={sort} aria-label="Sort order">
          <option value="oldest">Oldest first</option>
          <option value="newest">Newest first</option>
          <option value="updated">Recently updated</option>
        </select>
        <button className="button outline" type="submit">
          Filter
        </button>
      </form>

      <section className="story-approval-queue" aria-labelledby="web-story-approval-heading">
        <div className="section-head">
          <h2 id="web-story-approval-heading">Web Stories awaiting approval ({webStoryQueue.total})</h2>
          <Link className="button small outline" href="/admin/web-stories?status=pending">
            Review Web Stories
          </Link>
        </div>
        {webStoryQueue.stories.length ? (
          <ul className="sub-list">
            {webStoryQueue.stories.map((story) => (
              <li className="sub-row" key={String(story._id)}>
                {story.posters.portrait ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img className="sub-thumb" src={story.posters.portrait} alt="" />
                ) : (
                  <span className="sub-thumb blank" aria-hidden="true" />
                )}
                <div className="sub-main">
                  <Link className="sub-title" href={`/admin/web-stories/${story._id}`}>
                    {story.title}
                  </Link>
                  <div className="sub-meta">
                    <span className="sub-desk">{story.deskSlug}</span>
                    <span>by {story.authorName}</span>
                    <span>{story.slides.length} slides</span>
                    <span>Updated {fmt.format(new Date(story.modifiedAt))}</span>
                  </div>
                </div>
                <div className="sub-side">
                  <StatusChip status="pending_review" />
                  <Link className="button small" href="/admin/web-stories?status=pending">
                    Review story
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="side-note">
            No Web Stories are awaiting approval. Save a draft and select “Submit for approval” in the story editor to add it here.
          </p>
        )}
      </section>

      {result.rows.length === 0 ? (
        <div className="empty-state">
          <h2>{tab === "pending" ? (queueCount === 0 ? "Queue is clear" : "No article submissions") : "Nothing here"}</h2>
          <p>
            {tab === "pending"
              ? "No article submissions are waiting for review right now."
              : "No submissions match these filters."}
          </p>
        </div>
      ) : (
        <ul className="sub-list">
          {result.rows.map((row) => (
            <li className="sub-row" key={row.id}>
              {row.image ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img className="sub-thumb" src={row.image} alt="" />
              ) : (
                <span className="sub-thumb blank" aria-hidden="true" />
              )}
              <div className="sub-main">
                <Link className="sub-title" href={`/newsroom/approvals/${row.id}`}>
                  {row.title}
                </Link>
                <div className="sub-meta">
                  <span className="sub-desk">{row.section}</span>
                  <span>by {row.authorName ?? "Staff"}</span>
                  {row.submittedAt && (
                    <span>Submitted {fmt.format(new Date(row.submittedAt))}</span>
                  )}
                  <span>Waiting {waitingLabel(row.waitingHours)}</span>
                  {row.wordCount ? <span>{row.wordCount.toLocaleString()} words</span> : null}
                  {row.revision > 0 && <span>Rev {row.revision}</span>}
                  <span>{row.reviewerName ? `→ ${row.reviewerName}` : "Unassigned"}</span>
                </div>
              </div>
              <div className="sub-side">
                <StatusChip status={row.status} />
                <Link className="button small" href={`/newsroom/approvals/${row.id}`}>
                  Review article
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}

      {totalPages > 1 && (
        <nav className="pager" aria-label="Pagination">
          {page > 1 ? (
            <Link className="button outline small" href={buildUrl({ page: page - 1 })}>
              ← Newer
            </Link>
          ) : (
            <span />
          )}
          <span className="pager-info">
            Page {page} of {totalPages}
          </span>
          {page < totalPages ? (
            <Link className="button outline small" href={buildUrl({ page: page + 1 })}>
              Older →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </main>
  );
}
