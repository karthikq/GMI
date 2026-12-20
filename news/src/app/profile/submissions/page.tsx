import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getSessionUser } from "@/lib/auth";
import { fetchSections } from "@/lib/queries";
import type { ReviewStatus } from "@/lib/review";
import { mySubmissions } from "@/lib/reviewService";
import StatusChip from "@/components/StatusChip";

// Session- and database-driven pages — blocking routes under cacheComponents.
export const instant = false;

export const metadata: Metadata = {
  title: "My submissions",
  description: "Track your stories from submission to publication.",
  robots: { index: false },
};

const fmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

const TABS: Array<{ key: string; label: string; countKey: string }> = [
  { key: "all", label: "All", countKey: "all" },
  { key: "drafts", label: "Drafts", countKey: "draft" },
  { key: "pending", label: "Pending", countKey: "pending_review" },
  { key: "under_review", label: "Under review", countKey: "under_review" },
  { key: "changes_requested", label: "Changes requested", countKey: "changes_requested" },
  { key: "published", label: "Published", countKey: "published" },
  { key: "scheduled", label: "Scheduled", countKey: "scheduled" },
  { key: "rejected", label: "Rejected", countKey: "rejected" },
];

function primaryAction(status: ReviewStatus, slug: string, id: string) {
  switch (status) {
    case "draft":
      return { href: `/article/${slug}/edit`, label: "Continue editing" };
    case "published":
      return { href: `/article/${slug}`, label: "Read article" };
    case "changes_requested":
      return { href: `/profile/submissions/${id}`, label: "View feedback" };
    case "rejected":
      return { href: `/profile/submissions/${id}`, label: "View reason" };
    default:
      return { href: `/profile/submissions/${id}`, label: "View details" };
  }
}

export default async function SubmissionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/signin?callbackUrl=/profile/submissions");

  const params = await searchParams;
  const rawTab = typeof params.tab === "string" ? params.tab : "all";
  const tab = TABS.some((t) => t.key === rawTab) ? rawTab : "all";
  const q = typeof params.q === "string" && params.q ? params.q : undefined;
  const desk = typeof params.desk === "string" && params.desk ? params.desk : undefined;
  const from = typeof params.from === "string" && params.from ? params.from : undefined;
  const to = typeof params.to === "string" && params.to ? params.to : undefined;
  const sort =
    params.sort === "oldest" || params.sort === "updated" ? params.sort : "newest";
  const page = Math.max(1, Number(params.page) || 1);

  const [result, sections] = await Promise.all([
    mySubmissions(user, {
      tab: tab === "all" ? undefined : tab,
      q,
      desk,
      from,
      to,
      sort,
      page,
    }),
    fetchSections(),
  ]);
  if ("error" in result) redirect("/profile");

  const counts = result.counts;
  const metrics: Array<{ label: string; value: number }> = [
    { label: "Total submissions", value: counts.all ?? 0 },
    { label: "Pending review", value: counts.pending_review ?? 0 },
    { label: "Under review", value: counts.under_review ?? 0 },
    { label: "Changes requested", value: counts.changes_requested ?? 0 },
    { label: "Approved", value: counts.approved ?? 0 },
    { label: "Published", value: counts.published ?? 0 },
    { label: "Rejected", value: counts.rejected ?? 0 },
  ];

  const totalPages = Math.max(1, Math.ceil(result.total / result.pageSize));

  const buildUrl = (over: Record<string, string | number | undefined>) => {
    const usp = new URLSearchParams();
    const merged = { tab, q, desk, from, to, sort, page, ...over };
    for (const [k, v] of Object.entries(merged)) {
      if (v !== undefined && v !== "" && !(k === "tab" && v === "all")) {
        usp.set(k, String(v));
      }
    }
    const s = usp.toString();
    return `/profile/submissions${s ? `?${s}` : ""}`;
  };

  return (
    <main className="wrap">
      <header className="page-head">
        <div>
          <p className="eyebrow">Editorial review</p>
          <h1>My submissions</h1>
          <p className="lede">Track your stories from submission to publication.</p>
        </div>
        <Link className="button" href="/write">
          Write a story
        </Link>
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
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={buildUrl({ tab: t.key, page: 1 })}
            className={`tag${tab === t.key ? " solid" : ""}`}
          >
            {t.label} ({counts[t.countKey] ?? 0})
          </Link>
        ))}
      </nav>

      <form className="sub-filter" method="get" action="/profile/submissions">
        {tab !== "all" && <input type="hidden" name="tab" value={tab} />}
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
        <input type="date" name="from" defaultValue={from} aria-label="From date" />
        <input type="date" name="to" defaultValue={to} aria-label="To date" />
        <select name="sort" defaultValue={sort} aria-label="Sort order">
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
        <button className="button outline" type="submit">
          Filter
        </button>
      </form>

      {result.rows.length === 0 ? (
        <div className="empty-state">
          <h2>No submissions yet</h2>
          <p>
            {tab === "all" && !q
              ? "Stories you submit for editorial review will appear here."
              : "Nothing matches these filters."}
          </p>
          <Link className="button" href="/write">
            Start a story
          </Link>
        </div>
      ) : (
        <ul className="sub-list">
          {result.rows.map((row) => {
            const action = primaryAction(row.status, row.slug, row.id);
            const preview = `/profile/submissions/${row.id}/preview`;
            return (
              <li className="sub-row" key={row.id}>
                {row.image ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img className="sub-thumb" src={row.image} alt="" />
                ) : (
                  <span className="sub-thumb blank" aria-hidden="true" />
                )}
                <div className="sub-main">
                  <Link className="sub-title" href={`/profile/submissions/${row.id}`}>
                    {row.title}
                  </Link>
                  <div className="sub-meta">
                    <span className="sub-desk">{row.section}</span>
                    {row.submittedAt ? (
                      <span>Submitted {fmt.format(new Date(row.submittedAt))}</span>
                    ) : (
                      <span>
                        Draft{row.updatedAt ? ` · updated ${fmt.format(new Date(row.updatedAt))}` : ""}
                      </span>
                    )}
                    {row.revision > 0 && <span>Rev {row.revision}</span>}
                    {row.reviewerName && <span>Reviewer: {row.reviewerName}</span>}
                  </div>
                  {row.feedback &&
                  (row.status === "changes_requested" || row.status === "rejected") ? (
                    <p className="sub-feedback">{row.feedback}</p>
                  ) : null}
                </div>
                <div className="sub-side">
                  <StatusChip status={row.status} />
                  <Link className="button small" href={action.href}>
                    {action.label}
                  </Link>
                  {(row.status === "pending_review" || row.status === "under_review") && (
                    <Link className="button small outline" href={preview}>
                      Preview
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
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
