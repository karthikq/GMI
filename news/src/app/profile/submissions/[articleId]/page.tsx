import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { getSessionUser } from "@/lib/auth";
import { STATUS_LABELS } from "@/lib/review";
import { submissionDetail } from "@/lib/reviewService";
import StatusChip from "@/components/StatusChip";
import SubmissionActions from "@/components/review/SubmissionActions";

// Session- and database-driven pages — blocking routes under cacheComponents.
export const instant = false;

export const metadata: Metadata = {
  title: "Submission details",
  robots: { index: false },
};

const fmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export default async function SubmissionDetailPage({
  params,
}: {
  params: Promise<{ articleId: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/signin?callbackUrl=/profile/submissions");
  const { articleId } = await params;

  const detail = await submissionDetail(articleId, user);
  if (!detail) notFound();
  if ("error" in detail) {
    return (
      <main className="wrap">
        <div className="empty-state">
          <h1>Not available</h1>
          <p>{detail.error}</p>
          <Link className="button outline" href="/profile/submissions">
            Back to my submissions
          </Link>
        </div>
      </main>
    );
  }

  const { row, events, revisions, content, authorName } = detail;
  const showFeedback =
    row.status === "changes_requested" || row.status === "rejected";
  const canEdit =
    row.status === "draft" ||
    row.status === "changes_requested" ||
    row.status === "rejected";

  return (
    <main className="wrap">
      <header className="page-head">
        <div>
          <p className="eyebrow">Editorial review</p>
          <h1 className="sub-detail-title">{row.title}</h1>
          <div className="sub-detail-meta">
            <StatusChip status={row.status} />
            <span>Submission #{row.id.slice(-6)}</span>
            {row.revision > 0 && <span>Revision {row.revision}</span>}
          </div>
        </div>
      </header>

      <div className="sub-detail-grid">
        <section className="sub-detail-main">
          {row.image ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img className="sub-hero" src={row.image} alt="" />
          ) : null}

          {showFeedback && row.feedback ? (
            <div className={`feedback-banner${row.status === "rejected" ? " rejected" : ""}`}>
              <h2>
                {row.status === "rejected"
                  ? "Rejection reason"
                  : "Changes requested"}
              </h2>
              <p>{row.feedback}</p>
            </div>
          ) : null}

          <dl className="detail-list">
            <div>
              <dt>Author</dt>
              <dd>{authorName ?? "—"}</dd>
            </div>
            <div>
              <dt>Desk</dt>
              <dd>{row.section}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>{STATUS_LABELS[row.status]}</dd>
            </div>
            <div>
              <dt>Submitted</dt>
              <dd>
                {row.submittedAt ? fmt.format(new Date(row.submittedAt)) : "Not yet submitted"}
              </dd>
            </div>
            <div>
              <dt>Reviewer</dt>
              <dd>{row.reviewerName ?? "Unassigned"}</dd>
            </div>
            <div>
              <dt>Publication</dt>
              <dd>
                {row.status === "published" && row.publishedAt
                  ? `Published ${fmt.format(new Date(row.publishedAt))}`
                  : row.status === "scheduled" && row.scheduledFor
                    ? `Scheduled for ${fmt.format(new Date(row.scheduledFor))}`
                    : "—"}
              </dd>
            </div>
          </dl>

          {content?.sources?.length ? (
            <section>
              <h2 className="sub-h">Sources</h2>
              <ul className="plain-list">
                {content.sources.map(
                  (source: { label: string; url: string }, i: number) => (
                    <li key={i}>
                      {source.url ? (
                        <a href={source.url} target="_blank" rel="noreferrer">
                          {source.label || source.url}
                        </a>
                      ) : (
                        source.label
                      )}
                    </li>
                  ),
                )}
              </ul>
            </section>
          ) : null}

          <section>
            <h2 className="sub-h">Revision history</h2>
            {revisions.length === 0 ? (
              <p className="muted">No revisions submitted yet.</p>
            ) : (
              <ul className="plain-list">
                {revisions.map((rev) => (
                  <li key={rev.rev}>
                    <strong>Rev {rev.rev}</strong> — {rev.status}
                    {rev.submittedAt ? ` · submitted ${fmt.format(new Date(rev.submittedAt))}` : ""}
                    {rev.reviewedAt ? ` · reviewed ${fmt.format(new Date(rev.reviewedAt))}` : ""}
                    {rev.feedback ? ` — ${rev.feedback}` : ""}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </section>

        <aside className="sub-detail-side">
          <div className="side-block">
            <h2 className="sub-h">Actions</h2>
            <SubmissionActions
              articleId={row.id}
              slug={row.slug}
              status={row.status}
              canEdit={canEdit}
            />
            {row.status === "published" && (
              <Link className="button small" href={`/article/${row.slug}`}>
                Read published article
              </Link>
            )}
          </div>

          <div className="side-block">
            <h2 className="sub-h">Approval timeline</h2>
            {events.length === 0 ? (
              <p className="muted">No review activity yet.</p>
            ) : (
              <ol className="timeline">
                {events.map((event) => (
                  <li key={event.id}>
                    <span className="timeline-when">
                      {fmt.format(new Date(event.at))}
                    </span>
                    <span className="timeline-what">
                      {event.action}
                      {event.actorName ? ` — ${event.actorName}` : ""}
                      {event.override ? " (admin override)" : ""}
                    </span>
                    {event.feedback ? (
                      <span className="timeline-note">{event.feedback}</span>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}
