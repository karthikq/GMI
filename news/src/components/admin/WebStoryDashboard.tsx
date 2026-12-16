"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Section } from "@/lib/api";
import type { StoryStatus, WebStory } from "@/lib/webStories";

const STATUSES: { value: StoryStatus; label: string }[] = [
  { value: "draft", label: "Draft" },
  { value: "pending", label: "Awaiting approval" },
  { value: "rejected", label: "Rejected" },
  { value: "approved", label: "Approved" },
  { value: "published", label: "Published" },
  { value: "unpublished", label: "Unpublished" },
];

function formatMetric(value: number | null): string {
  return value !== null && Number.isFinite(value) ? value.toLocaleString("en-IN") : "—";
}

export default function WebStoryDashboard({
  stories,
  total,
  page,
  pages,
  filters,
  counts,
  desks,
  role,
}: {
  stories: WebStory[];
  total: number;
  page: number;
  pages: number;
  filters: { q: string; desk: string; status: string; sort: string };
  counts: { total: number; published: number; drafts: number; pending: number; rejected: number; approved: number; unpublished: number; views: number; completionRate: number | null; averageSlidesViewed: number | null; validationFailures: number };
  desks: Section[];
  role: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const editorial = role === "admin" || role === "editor";
  const perform = async (id: string, action: string) => {
    let comment: string | undefined;
    if (action === "reject") {
      comment = window.prompt("Add a rejection comment:")?.trim();
      if (!comment) return;
    }
    if (action === "delete" && !window.confirm("Delete this draft permanently?")) return;
    setBusy(`${id}:${action}`);
    setMessage("");
    try {
      const response = await fetch(`/api/web-stories/${id}/actions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, ...(comment ? { comment } : {}) }),
      });
      const result = await response.json() as { error?: string; story?: { _id?: string } };
      if (!response.ok) {
        setMessage(result.error || "That action could not be completed.");
        return;
      }
      if (action === "duplicate" && result.story?._id) {
        router.push(`/admin/web-stories/${result.story._id}`);
      } else {
        const messages: Record<string, string> = {
          submit: "submitted", duplicate: "duplicated", publish: "published",
          unpublish: "unpublished", approve: "approved", reject: "rejected", delete: "deleted",
        };
        setMessage(`Story ${messages[action] ?? "updated"}.`);
        router.refresh();
      }
    } catch {
      setMessage("The request failed. Check your connection and try again.");
    } finally {
      setBusy("");
    }
  };
  const actionButton = (id: string, action: string, label: string) => (
    <button type="button" disabled={busy !== ""} aria-busy={busy === `${id}:${action}`} key={action}
      onClick={() => void perform(id, action)}>{busy === `${id}:${action}` ? "Working…" : label}</button>
  );
  const statusCounts: Record<StoryStatus, number> = {
    draft: counts.drafts,
    pending: counts.pending,
    rejected: counts.rejected,
    approved: counts.approved,
    published: counts.published,
    unpublished: counts.unpublished,
  };
  const query = new URLSearchParams({
    ...(filters.q ? { q: filters.q } : {}),
    ...(filters.desk ? { desk: filters.desk } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.sort ? { sort: filters.sort } : {}),
  });
  const allStoriesQuery = new URLSearchParams(query);
  allStoriesQuery.delete("status");
  const allStoriesQueryString = allStoriesQuery.toString();
  return (
    <>
      <dl className="story-dashboard-stats">
        {[
          { label: "Total stories", value: formatMetric(counts.total) },
          { label: "Published", value: formatMetric(counts.published) },
          { label: "Drafts", value: formatMetric(counts.drafts) },
          { label: "Awaiting approval", value: formatMetric(counts.pending) },
          { label: "Rejected", value: formatMetric(counts.rejected) },
          { label: "Total views", value: formatMetric(counts.views) },
          { label: "Completion rate", value: counts.completionRate === null ? "—" : `${formatMetric(counts.completionRate)}%` },
          { label: "Avg. slides viewed", value: formatMetric(counts.averageSlidesViewed) },
          { label: "AMP failures", value: formatMetric(counts.validationFailures) },
        ].map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <nav className="story-dashboard-status-tabs" aria-label="Filter stories by status">
        <Link className={!filters.status ? "active" : ""} href={`/admin/web-stories${allStoriesQueryString ? `?${allStoriesQueryString}` : ""}`} aria-current={!filters.status ? "page" : undefined}>
          All <span>{formatMetric(counts.total)}</span>
        </Link>
        {STATUSES.map(({ value, label }) => {
          const tabQuery = new URLSearchParams(query);
          tabQuery.set("status", value);
          return <Link key={value} className={filters.status === value ? "active" : ""}
            href={`/admin/web-stories?${tabQuery}`} aria-current={filters.status === value ? "page" : undefined}>
            {label} <span>{formatMetric(statusCounts[value])}</span>
          </Link>;
        })}
      </nav>
      <form className="story-dashboard-filters" action="/admin/web-stories">
        <label>Search<input name="q" defaultValue={filters.q} placeholder="Title or description" /></label>
        <label>Desk<select name="desk" defaultValue={filters.desk}><option value="">All desks</option>{desks.map((desk) => <option key={desk.slug} value={desk.slug}>{desk.name}</option>)}</select></label>
        <label>Status<select name="status" defaultValue={filters.status}><option value="">All statuses</option>{STATUSES.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>Sort<select name="sort" defaultValue={filters.sort}><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="views">Most views</option></select></label>
        <button className="button small" type="submit">Apply filters</button>
        <Link className="button small primary" href="/admin/web-stories/new">Create Web Story</Link>
      </form>
      {message && <p className="form-note" role="status">{message}</p>}
      {stories.length ? <div className="story-dashboard-table-wrap">
        <table className="story-dashboard-table">
          <thead><tr><th>Story</th><th>Desk</th><th>Status</th><th>Slides</th><th>Views</th><th>Updated</th><th>Actions</th></tr></thead>
          <tbody>{stories.map((story) => {
            const id = String(story._id);
            const modifiedAt = new Date(story.modifiedAt);
            const updated = Number.isNaN(modifiedAt.getTime()) ? "—" : modifiedAt.toLocaleDateString("en-IN");
            return <tr key={id}>
              <td><div className="story-dashboard-story">
                {story.posters?.portrait && <Image className="story-dashboard-thumbnail" src={story.posters.portrait} alt="" width={48} height={68} unoptimized />}
                <div><Link href={`/admin/web-stories/${id}`}><strong>{story.title}</strong></Link>
                  <small>/{story.slug}</small>{story.reviewComments?.at(-1) && <small className="story-review-comment">{story.reviewComments.at(-1)}</small>}</div>
              </div></td>
              <td>{desks.find((desk) => desk.slug === story.deskSlug)?.name || story.deskSlug || "—"}</td><td><span className={`story-status ${story.status}`}>{story.status}</span>
                {story.ampValidation.status === "invalid" && <small className="story-amp-failed">AMP errors</small>}</td>
              <td>{story.slides.length}</td><td>{formatMetric(story.analytics?.views ?? 0)}</td>
              <td>{updated}</td>
              <td><div className="story-actions">
                <Link className="story-edit-action" href={`/admin/web-stories/${id}`}>Edit</Link>
                <details className="story-action-menu">
                  <summary aria-label={`More actions for ${story.title}`}>More <span aria-hidden="true">⌄</span></summary>
                  <div className="story-action-menu-items">
                    {actionButton(id, "duplicate", "Duplicate")}
                    {["draft", "rejected"].includes(story.status) && role === "admin" && actionButton(id, "publish", "Publish")}
                    {["draft", "rejected"].includes(story.status) && role !== "admin" && actionButton(id, "submit", "Submit for approval")}
                    {story.status === "pending" && editorial && <>{actionButton(id, "approve", "Approve")}{actionButton(id, "reject", "Reject")}</>}
                    {story.status === "approved" && editorial && actionButton(id, "publish", "Publish")}
                    {story.status === "unpublished" && editorial && actionButton(id, "publish", "Republish")}
                    {story.status === "published" && editorial && actionButton(id, "unpublish", "Unpublish")}
                    {(["draft", "rejected"].includes(story.status) || editorial) && actionButton(id, "delete", "Delete")}
                  </div>
                </details>
              </div></td>
            </tr>;
          })}</tbody>
        </table>
      </div> : <p className="side-note">No Web Stories match these filters.</p>}
      {pages > 1 && <nav className="web-story-pagination" aria-label="Dashboard pages">
        {page > 1 && <Link href={`/admin/web-stories?${query}&page=${page - 1}`}>← Previous</Link>}
        <span>Page {page} of {pages} · {total} stories</span>
        {page < pages && <Link href={`/admin/web-stories?${query}&page=${page + 1}`}>Next →</Link>}
      </nav>}
    </>
  );
}
