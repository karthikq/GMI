import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { getSessionUser } from "@/lib/auth";
import { submissionDetail } from "@/lib/reviewService";
import StatusChip from "@/components/StatusChip";

// Session- and database-driven pages — blocking routes under cacheComponents.
export const instant = false;

export const metadata: Metadata = {
  title: "Story submitted",
  robots: { index: false },
};

const fmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export default async function SubmittedPage({
  params,
}: {
  params: Promise<{ articleId: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/signin?callbackUrl=/profile/submissions");
  const { articleId } = await params;

  const detail = await submissionDetail(articleId, user);
  if (!detail) notFound();
  if ("error" in detail) redirect("/profile/submissions");

  const { row } = detail;
  const live = row.status === "published";
  const scheduled = row.status === "scheduled";
  const stage = live || scheduled ? 3 : row.status === "draft" ? 1 : 2;

  return (
    <main className="wrap narrow">
      <div className="submitted-hero">
        <span className="submitted-clock" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="1.6">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3.2 2.4" strokeLinecap="round" />
          </svg>
        </span>
        <p className="eyebrow">Editorial review</p>
        <h1>Your story is awaiting approval.</h1>
        <p className="lede">
          An editor will review your submission before it is published.
          We&rsquo;ll notify you as it moves through the queue.
        </p>
      </div>

      <div className="submitted-card">
        <h2 className="submitted-title">{row.title}</h2>
        <dl className="detail-list compact">
          <div>
            <dt>Desk</dt>
            <dd>{row.section}</dd>
          </div>
          <div>
            <dt>Submitted</dt>
            <dd>
              {row.submittedAt ? fmt.format(new Date(row.submittedAt)) : "—"}
            </dd>
          </div>
          <div>
            <dt>Reference</dt>
            <dd>
              <code>{row.id}</code>
            </dd>
          </div>
          <div>
            <dt>Review status</dt>
            <dd>
              <StatusChip status={row.status} />
            </dd>
          </div>
          <div>
            <dt>Publication</dt>
            <dd>
              {live
                ? "Published"
                : scheduled && row.scheduledFor
                  ? `Scheduled for ${fmt.format(new Date(row.scheduledFor))}`
                  : "Unpublished until approved"}
            </dd>
          </div>
        </dl>
      </div>

      <ol className="stage-line" aria-label="Review progress">
        <li className={stage >= 1 ? "done" : ""}>
          <span className="stage-dot" />
          Article submitted
        </li>
        <li className={stage >= 2 ? "done" : stage === 1 ? "" : ""}>
          <span className="stage-dot" />
          Editorial review
        </li>
        <li className={stage >= 3 ? "done" : ""}>
          <span className="stage-dot" />
          Publication
        </li>
      </ol>

      <div className="submitted-actions">
        <Link
          className="button outline"
          href={live ? `/article/${row.slug}` : `/profile/submissions/${row.id}/preview`}
        >
          Preview story
        </Link>
        <Link className="button outline" href="/profile/submissions">
          View my submissions
        </Link>
        <Link className="button" href="/write">
          Create another story
        </Link>
      </div>
    </main>
  );
}
