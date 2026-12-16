"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type Author = { id: string; name: string; picture?: string | null; role?: string };
type Comment = {
  id: string;
  content: string;
  status?: "pending" | "approved" | "rejected" | "removed";
  createdAt: string;
  editedAt?: string | null;
  isPinned?: boolean;
  upvoteCount: number;
  downvoteCount: number;
  replyCount: number;
  author: Author;
  replyToName?: string | null;
};

function relative(value: string) {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return "Just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export default function ArticleComments({
  articleId,
  signedIn = false,
  initialCount = 0,
}: {
  articleId: string;
  signedIn?: boolean;
  initialCount?: number;
}) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [count, setCount] = useState(initialCount);
  const [cursor, setCursor] = useState<string | null>(null);
  const [sort, setSort] = useState("relevant");
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [disabled, setDisabled] = useState(false);
  const [openReplies, setOpenReplies] = useState<Record<string, Comment[]>>({});
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const rootRef = useRef<HTMLElement>(null);
  const router = useRouter();
  const callbackPath = typeof window === "undefined" ? "" : window.location.pathname;

  async function load(reset = false) {
    setLoading(true);
    const params = new URLSearchParams({ sort, limit: "10" });
    if (!reset && cursor) params.set("cursor", cursor);
    const response = await fetch(`/api/articles/${encodeURIComponent(articleId)}/comments?${params}`, {
      cache: "no-store",
    });
    const data = await response.json();
    if (!response.ok) {
      setMessage(data.error ?? "Could not load comments.");
      setLoading(false);
      return;
    }
    setDisabled(data.commentsEnabled === false);
    if (typeof data.total === "number") setCount(data.total);
    setComments((current) => reset ? data.comments : [...current, ...data.comments]);
    setCursor(data.nextCursor);
    setLoading(false);
  }

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void load(true);
      },
      { rootMargin: "300px" },
    );
    if (rootRef.current) observer.observe(rootRef.current);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [articleId, sort]);

  async function submitReply(parentId: string | null = null) {
    if (!signedIn) {
      const next = encodeURIComponent(window.location.pathname + window.location.search + window.location.hash);
      router.push(`/signin?callbackUrl=${next}`);
      return;
    }
    const text = content.trim();
    if (!text) {
      setMessage("Write a comment before submitting.");
      return;
    }
    setSubmitting(true);
    setMessage("");
    const url = parentId
      ? `/api/comments/${parentId}/replies`
      : `/api/articles/${encodeURIComponent(articleId)}/comments`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: text, replyToUserId: parentId }),
    });
    const data = await response.json();
    if (!response.ok) {
      setMessage(data.error ?? "Could not post comment.");
    } else {
      setContent("");
      setReplyTo(null);
      setMessage(data.pendingApproval ? "Your comment is awaiting review." : "");
      if (!data.pendingApproval && !parentId) setCount((value) => value + 1);
      if (!parentId) void load(true);
      else void loadReplies(parentId);
    }
    setSubmitting(false);
  }

  async function vote(commentId: string, vote: "up" | "down") {
    if (!signedIn) {
      const next = encodeURIComponent(window.location.pathname + window.location.search + window.location.hash);
      router.push(`/signin?callbackUrl=${next}`);
      return;
    }
    setComments((current) =>
      current.map((comment) => comment.id === commentId
        ? { ...comment, upvoteCount: comment.upvoteCount + (vote === "up" ? 1 : 0), downvoteCount: comment.downvoteCount + (vote === "down" ? 1 : 0) }
        : comment),
    );
    const response = await fetch(`/api/comments/${commentId}/vote`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ vote }),
    });
    if (!response.ok) {
      void load(true);
      return;
    }
    const data = await response.json();
    setComments((current) =>
      current.map((comment) => comment.id === commentId
        ? { ...comment, upvoteCount: data.upvoteCount, downvoteCount: data.downvoteCount }
        : comment),
    );
  }

  async function loadReplies(commentId: string) {
    const response = await fetch(`/api/comments/${commentId}/replies?limit=5`);
    const data = await response.json();
    if (response.ok) setOpenReplies((current) => ({ ...current, [commentId]: data.replies }));
  }

  return (
    <section className="article-comments" ref={rootRef} aria-labelledby="comments-heading">
      <div className="comments-head">
        <h2 id="comments-heading">Discussion <span>{count}</span></h2>
        <label>
          <span className="sr-only">Sort comments</span>
          <select value={sort} onChange={(event) => setSort(event.target.value)}>
            <option value="relevant">Most relevant</option>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="liked">Most liked</option>
          </select>
        </label>
      </div>
      {disabled ? (
        <p className="comments-disabled">Comments are closed for this article.</p>
      ) : (
        <div className="comment-composer">
          {signedIn ? (
            <>
              <textarea
                value={content}
                maxLength={2000}
                onChange={(event) => setContent(event.target.value)}
                placeholder={replyTo ? "Write a reply…" : "Join the discussion…"}
                aria-label={replyTo ? "Reply" : "Comment"}
              />
              <div className="composer-meta">
                <span>{content.length}/2000</span>
                <button type="button" className="button primary" disabled={submitting} onClick={() => submitReply(replyTo)}>
                  {submitting ? "Posting…" : replyTo ? "Post reply" : "Post comment"}
                </button>
              </div>
            </>
          ) : (
            <Link className="button" href={`/signin?callbackUrl=${encodeURIComponent(typeof window === "undefined" ? "" : window.location.pathname)}`}>
              Sign in to join the discussion
            </Link>
          )}
          <Link className="guidelines-link" href="/community-guidelines">Community guidelines</Link>
          {message && <p className="form-note" role="status">{message}</p>}
        </div>
      )}
      {loading && comments.length === 0 ? (
        <div className="comment-skeleton" aria-label="Loading comments">Loading comments…</div>
      ) : (
        <div className="comment-list">
          {comments.length === 0 && <p className="comments-empty">No comments yet. Be the first to respond.</p>}
          {comments.map((comment) => (
            <article className="comment-card" id={`comment-${comment.id}`} key={comment.id}>
              <div className="comment-avatar" aria-hidden="true">
                {comment.author.picture && (
                  <img
                    src={comment.author.picture}
                    alt=""
                    onError={(event) => {
                      event.currentTarget.hidden = true;
                      event.currentTarget.nextElementSibling?.removeAttribute("hidden");
                    }}
                  />
                )}
                <span hidden={Boolean(comment.author.picture)}>
                  {(comment.author.name[0] ?? "R").toUpperCase()}
                </span>
              </div>
              <div className="comment-main">
                <header>
                  <strong>{comment.author.name}</strong>
                  {["admin", "editor", "journalist"].includes(comment.author.role ?? "") && (
                    <span className="role-badge">{comment.author.role}</span>
                  )}
                  {comment.isPinned && <span className="pinned-badge">Pinned</span>}
                  {comment.status === "pending" && <span className="comment-pending">Awaiting approval</span>}
                  <time dateTime={comment.createdAt}>{relative(comment.createdAt)}</time>
                  {comment.editedAt && <span className="edited">Edited</span>}
                </header>
                <p className="comment-content">{comment.content}</p>
                <div className="comment-actions">
                  {comment.status !== "pending" && (
                    <>
                      <button type="button" onClick={() => void vote(comment.id, "up")} aria-label="Upvote">▲ {comment.upvoteCount}</button>
                      <button type="button" onClick={() => void vote(comment.id, "down")} aria-label="Downvote">▼ {comment.downvoteCount}</button>
                      {signedIn ? (
                        <button type="button" onClick={() => setReplyTo(comment.id)}>Reply</button>
                      ) : (
                        <Link href={`/signin?callbackUrl=${encodeURIComponent(callbackPath)}`}>Reply</Link>
                      )}
                    </>
                  )}
                </div>
                {(comment.replyCount > 0 || openReplies[comment.id]) && (
                  openReplies[comment.id]
                    ? <div className="comment-replies">
                        {openReplies[comment.id].map((reply) => (
                          <article className="comment-reply" id={`comment-${reply.id}`} key={reply.id}>
                            {reply.replyToName && <span className="reply-to">Replying to {reply.replyToName}</span>}
                            <strong>{reply.author.name}</strong>
                            <p>{reply.content}</p>
                          </article>
                        ))}
                      </div>
                    : <button type="button" className="view-replies" onClick={() => void loadReplies(comment.id)}>
                        View {comment.replyCount} {comment.replyCount === 1 ? "reply" : "replies"}
                      </button>
                )}
              </div>
            </article>
          ))}
          {cursor && <button type="button" className="load-comments" onClick={() => void load(false)}>Load more comments</button>}
        </div>
      )}
    </section>
  );
}
