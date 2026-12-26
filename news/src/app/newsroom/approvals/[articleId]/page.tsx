import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { Fragment } from "react";
import { getSessionUser } from "@/lib/auth";
import { CHECKLIST_ITEMS, STATUS_LABELS } from "@/lib/review";
import { approvalDetail } from "@/lib/reviewService";
import { resolvePullQuote } from "@/lib/articleQuote";
import ArticleBodyBlock from "@/components/ArticleBodyBlock";
import ReviewPanel from "@/components/review/ReviewPanel";

// Session- and database-driven pages — blocking routes under cacheComponents.
export const instant = false;

export const metadata: Metadata = {
  title: "Review submission",
  robots: { index: false },
};

const fmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export default async function ReviewPage({
  params,
}: {
  params: Promise<{ articleId: string }>;
}) {
  const user = await getSessionUser();
  if (!user || (user.role !== "admin" && user.role !== "editor")) {
    redirect("/profile");
  }
  const { articleId } = await params;

  const detail = await approvalDetail(articleId, {
    id: user.id,
    role: user.role,
    name: user.name,
    email: user.email,
    desks: user.desks,
  });
  if (!detail) notFound();
  if ("error" in detail) {
    return (
      <div className="wrap">
        <div className="empty-state">
          <h1>Not available</h1>
          <p>{detail.error}</p>
          <Link className="button outline" href="/newsroom/approvals">
            Back to approvals
          </Link>
        </div>
      </div>
    );
  }

  const { row, content, revision, events, requiredItems, reviewers, authorName } = detail;
  const checklist = CHECKLIST_ITEMS.map((item) => ({
    id: item.id,
    label: item.label,
    required: requiredItems.includes(item.id),
    checked: revision.checklist?.[item.id] === true,
  }));
  const body = content.body ?? [];
  const quote = resolvePullQuote(content.pullQuote, body);

  return (
    <div className="wrap">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/newsroom/approvals">Content approvals</Link> ·{" "}
        <span>{row.section}</span> · <span>Rev {revision.rev || "—"}</span>
      </nav>

      <div className="review-grid">
        <article className="story review-preview">
          <header className="story-head">
            <p className="story-kicker">
              <span className="tag solid">{row.section}</span>
              {content.breaking ? <span className="tag live">Breaking</span> : null}
              {content.premium ? <span className="tag">Premium</span> : null}
              {content.accessLevel === "premium-plus" ? (
                <span className="tag">Premium Plus</span>
              ) : null}
              {content.articleType === "deep-dive" ? (
                <span className="tag">Deep-dive report</span>
              ) : null}
              {content.earlyAccess?.enabled ? (
                <span className="tag">
                  Early access → releases{" "}
                  {content.earlyAccess.releaseAt
                    ? new Date(content.earlyAccess.releaseAt).toUTCString()
                    : "—"}
                </span>
              ) : null}
            </p>
            <h1>{content.title}</h1>
            {content.dek ? <p className="dek">{content.dek}</p> : null}
            <div className="byrow">
              <span className="avatar" aria-hidden="true">
                {(authorName ?? content.author ?? "?").slice(0, 2).toUpperCase()}
              </span>
              <div className="by-info">
                <p className="by-name">By {content.author}</p>
                <p className="by-meta">
                  {content.authorType && content.authorType !== "registered"
                    ? `${content.authorType} byline · `
                    : ""}
                  {authorName && authorName !== content.author ? `Filed by ${authorName} · ` : ""}
                  {content.city ? `${content.city} · ` : ""}
                  {content.wordCount ? `${content.wordCount.toLocaleString()} words · ` : ""}
                  {content.readMinutes ? `${content.readMinutes} min read` : ""}
                </p>
              </div>
            </div>
          </header>

          {content.image ? (
            <figure className="story-cover">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={content.image} alt={content.imageAlt || content.title} />
              {content.imageAlt ? (
                <figcaption className="figcap">{content.imageAlt}</figcaption>
              ) : null}
            </figure>
          ) : null}

          {content.lead ? <p className="story-lead">{content.lead}</p> : null}

          {content.executiveSummary ? (
            <section className="deepdive-exec">
              <h2 className="sub-h">Executive summary</h2>
              <p>{content.executiveSummary}</p>
            </section>
          ) : null}
          {content.keyTakeaways?.length ? (
            <section className="deepdive-takeaways">
              <h2 className="sub-h">Key takeaways</h2>
              <ul className="plain-list">
                {content.keyTakeaways.map((item: string, i: number) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </section>
          ) : null}

          <div className="story-body">
            {body.map((paragraph: string, index: number) => (
              <Fragment key={index}>
                {quote && index === 2 && (
                  <blockquote className="pull-quote">
                    <p>{quote}</p>
                    <cite>From the story</cite>
                  </blockquote>
                )}
                {/* Body blocks are sanitized HTML from the newsroom editor;
                    visualization blocks swap in the rendered chart. */}
                <ArticleBodyBlock html={paragraph} />
              </Fragment>
            ))}
          </div>

          {content.sources?.length ? (
            <section className="story-sources">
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

          {content.tags?.length ? (
            <p className="story-tags">
              {content.tags.map((tag: string) => (
                <span className="tag" key={tag}>
                  {tag}
                </span>
              ))}
            </p>
          ) : null}

          <dl className="detail-list compact seo-block">
            <div>
              <dt>SEO title</dt>
              <dd>{content.seo?.title || "—"}</dd>
            </div>
            <div>
              <dt>SEO description</dt>
              <dd>{content.seo?.description || "—"}</dd>
            </div>
            <div>
              <dt>Scheduled publication</dt>
              <dd>
                {content.publishAt
                  ? fmt.format(new Date(content.publishAt))
                  : "None — publish on approval"}
              </dd>
            </div>
          </dl>
        </article>

        <aside className="review-side">
          <ReviewPanel
            articleId={row.id}
            status={row.status}
            statusLabel={STATUS_LABELS[row.status]}
            revision={revision.rev}
            reviewerName={row.reviewerName}
            scheduledFor={row.scheduledFor}
            isAdmin={user.role === "admin"}
            checklist={checklist}
            reviewers={reviewers}
          />

          <div className="side-block">
            <h2 className="sub-h">Timeline</h2>
            {events.length === 0 ? (
              <p className="muted">No review activity yet.</p>
            ) : (
              <ol className="timeline">
                {events.map((event) => (
                  <li key={event.id}>
                    <span className="timeline-when">{fmt.format(new Date(event.at))}</span>
                    <span className="timeline-what">
                      {event.action}
                      {event.actorName ? ` — ${event.actorName}` : ""}
                      {event.override ? " (override)" : ""}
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
    </div>
  );
}
