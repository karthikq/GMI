"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Section } from "@/lib/api";
import type { StoryStatus, WebStory } from "@/lib/webStories";

const STATUSES: StoryStatus[] = ["draft", "pending", "rejected", "approved", "published", "unpublished"];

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
  counts: { total: number; published: number; drafts: number; pending: number; rejected: number; views: number; completionRate: number; averageSlidesViewed: number; validationFailures: number };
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
      const result = await response.json();
      if (!response.ok) {
        setMessage(result.error || "That action could not be completed.");
        return;
      }
      if (action === "duplicate" && result.story?._id) {
        router.push(`/admin/web-stories/${result.story._id}`);
      } else {
        setMessage(`Story ${action === "submit" ? "submitted" : `${action}d`}.`);
        router.refresh();
      }
    } finally { setBusy(""); }
  };
  const query = new URLSearchParams({
    ...(filters.q ? { q: filters.q } : {}),
    ...(filters.desk ? { desk: filters.desk } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.sort ? { sort: filters.sort } : {}),
  });
  return (
    <>
      <dl className="story-dashboard-stats">
        {[
          ["Total stories", counts.total], ["Published", counts.published], ["Drafts", counts.drafts],
          ["Awaiting approval", counts.pending], ["Rejected", counts.rejected], ["Total views", counts.views],
          ["Completion rate", `${counts.completionRate}%`], ["Avg. slides viewed", counts.averageSlidesViewed],
          ["AMP failures", counts.validationFailures],
        ].map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{Number(count).toLocaleString()}</dd></div>)}
      </dl>
      <form className="story-dashboard-filters" action="/admin/web-stories">
        <label>Search<input name="q" defaultValue={filters.q} placeholder="Title or description" /></label>
        <label>Desk<select name="desk" defaultValue={filters.desk}><option value="">All desks</option>{desks.map((desk) => <option key={desk.slug} value={desk.slug}>{desk.name}</option>)}</select></label>
        <label>Status<select name="status" defaultValue={filters.status}><option value="">All statuses</option>{STATUSES.map((status) => <option key={status}>{status}</option>)}</select></label>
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
            return <tr key={id}>
              <td><Link href={`/admin/web-stories/${id}`}><strong>{story.title}</strong></Link>
                <small>/{story.slug}</small>{story.reviewComments.at(-1) && <small className="story-review-comment">{story.reviewComments.at(-1)}</small>}</td>
              <td>{story.deskSlug}</td><td><span className={`story-status ${story.status}`}>{story.status}</span>
                {story.ampValidation.status === "invalid" && <small className="story-amp-failed">AMP errors</small>}</td>
              <td>{story.slides.length}</td><td>{story.analytics.views.toLocaleString()}</td>
              <td>{new Date(story.modifiedAt).toLocaleDateString("en-IN")}</td>
              <td><div className="story-actions">
                <Link href={`/admin/web-stories/${id}`}>Edit</Link>
                <button disabled={busy !== ""} onClick={() => void perform(id, "duplicate")}>Duplicate</button>
                {["draft", "rejected"].includes(story.status) && role === "admin" && <button disabled={busy !== ""} onClick={() => void perform(id, "publish")}>Publish</button>}
                {["draft", "rejected"].includes(story.status) && role !== "admin" && <button disabled={busy !== ""} onClick={() => void perform(id, "submit")}>Submit for approval</button>}
                {story.status === "pending" && editorial && <><button disabled={busy !== ""} onClick={() => void perform(id, "approve")}>Approve</button><button disabled={busy !== ""} onClick={() => void perform(id, "reject")}>Reject</button></>}
                {story.status === "approved" && editorial && <button disabled={busy !== ""} onClick={() => void perform(id, "publish")}>Publish</button>}
                {story.status === "unpublished" && editorial && <button disabled={busy !== ""} onClick={() => void perform(id, "publish")}>Republish</button>}
                {story.status === "published" && editorial && <button disabled={busy !== ""} onClick={() => void perform(id, "unpublish")}>Unpublish</button>}
                {(["draft", "rejected"].includes(story.status) || editorial) && <button disabled={busy !== ""} onClick={() => void perform(id, "delete")}>Delete</button>}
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
