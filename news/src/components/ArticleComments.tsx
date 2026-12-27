"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Modal from "@/components/Modal";

type Author = {
  id: string;
  name: string;
  picture?: string | null;
  role?: string;
  profileSlug?: string;
};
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

function authorProfileHref(author: Author) {
  return author.profileSlug ? `/author/${encodeURIComponent(author.profileSlug)}` : null;
}

function CommentAvatar({ author, className = "" }: { author: Author; className?: string }) {
  const avatar = (
    <div className={`comment-avatar ${className}`} aria-hidden="true">
      {author.picture && (
        <img
          src={author.picture}
          alt={`${author.name}'s profile photo`}
          width="40"
          height="40"
          onError={(event) => {
            event.currentTarget.hidden = true;
            event.currentTarget.nextElementSibling?.removeAttribute("hidden");
          }}
        />
      )}
      <span hidden={Boolean(author.picture)}>
        {(author.name[0] ?? "R").toUpperCase()}
      </span>
    </div>
  );
  const href = authorProfileHref(author);
  return href ? (
    <Link href={href} className="comment-avatar-profile-link" aria-label={`View ${author.name}'s profile`}>
      {avatar}
    </Link>
  ) : avatar;
}

function CommentAuthorName({ author }: { author: Author }) {
  const href = authorProfileHref(author);
  return href
    ? <Link href={href} className="comment-author-link">{author.name}</Link>
    : <strong>{author.name}</strong>;
}

export default function ArticleComments({
  articleId,
  initialCommentId,
  signedIn = false,
  canComment = signedIn,
  userId = null,
  canModerate = false,
  initialCount = 0,
}: {
  articleId: string;
  initialCommentId?: string;
  signedIn?: boolean;
  canComment?: boolean;
  userId?: string | null;
  canModerate?: boolean;
  initialCount?: number;
}) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [count, setCount] = useState(initialCount);
  const [cursor, setCursor] = useState<string | null>(null);
  const [sort, setSort] = useState("relevant");
  const [content, setContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ commentId: string; parentId?: string } | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [message, setMessage] = useState("");
  const [disabled, setDisabled] = useState(false);
  const [openReplies, setOpenReplies] = useState<Record<string, Comment[]>>({});
  const [highlightedCommentId, setHighlightedCommentId] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyToName, setReplyToName] = useState<string | null>(null);
  const rootRef = useRef<HTMLElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const router = useRouter();
  const callbackPath = typeof window === "undefined"
    ? ""
    : window.location.pathname + window.location.search + window.location.hash;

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
      router.push(`/signin?next=${next}`);
      return;
    }
    if (!canComment) {
      setMessage("Please subscribe to comment on this article.");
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
      setReplyToName(null);
      setMessage(data.pendingApproval
        ? "Your comment is awaiting review. Paid subscribers can comment without pre-publication review."
        : "");
      if (!data.pendingApproval && !parentId) setCount((value) => value + 1);
      if (!parentId) void load(true);
      else void loadReplies(parentId);
    }
    setSubmitting(false);
  }

  async function vote(commentId: string, vote: "up" | "down") {
    if (!signedIn) {
      const next = encodeURIComponent(window.location.pathname + window.location.search + window.location.hash);
      router.push(`/signin?next=${next}`);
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
    if (!response.ok) return [];
    setOpenReplies((current) => ({ ...current, [commentId]: data.replies }));
    return data.replies as Comment[];
  }

  useEffect(() => {
    if (!initialCommentId) return;
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(
          `/api/comments/${encodeURIComponent(initialCommentId)}?articleId=${encodeURIComponent(articleId)}`,
          { cache: "no-store" },
        );
        if (!response.ok) throw new Error();
        const data = await response.json() as { comment: Comment & { parentId: string | null; rootId: string | null } };
        if (cancelled) return;
        const target = data.comment;
        if (target.parentId) {
          const rootId = target.rootId ?? target.parentId;
          const rootResponse = await fetch(
            `/api/comments/${encodeURIComponent(rootId)}?articleId=${encodeURIComponent(articleId)}`,
            { cache: "no-store" },
          );
          if (!rootResponse.ok) throw new Error();
          const rootData = await rootResponse.json() as { comment: Comment };
          if (cancelled) return;
          setComments((current) =>
            current.some((comment) => comment.id === rootId)
              ? current
              : [rootData.comment, ...current],
          );
          const replies = await loadReplies(rootId);
          if (!replies.some((reply) => reply.id === target.id)) {
            setOpenReplies((current) => ({
              ...current,
              [rootId]: [...(current[rootId] ?? replies), target],
            }));
          }
        } else {
          setComments((current) =>
            current.some((comment) => comment.id === target.id)
              ? current
              : [target, ...current],
          );
        }
        setHighlightedCommentId(target.id);
      } catch {
        if (!cancelled) setMessage("This comment is no longer available.");
      }
    })();
    return () => {
      cancelled = true;
    };
    // Load the target once for each article/comment deep link.
  }, [articleId, initialCommentId]);

  useEffect(() => {
    if (!highlightedCommentId) return;
    const timer = window.setTimeout(() => setHighlightedCommentId(null), 6000);
    requestAnimationFrame(() => {
      document.getElementById(`comment-${highlightedCommentId}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    return () => window.clearTimeout(timer);
  }, [highlightedCommentId]);

  async function deleteComment(commentId: string, parentId?: string) {
    setDeletingCommentId(commentId);
    setDeleteError("");
    try {
      const response = await fetch(`/api/comments/${encodeURIComponent(commentId)}`, {
        method: "DELETE",
      });
      const data = await response.json();
      if (!response.ok) {
        setDeleteError(data.error ?? "Could not delete comment.");
        return;
      }
      setDeleteTarget(null);
      void load(true);
      if (parentId) void loadReplies(parentId);
    } catch {
      setDeleteError("Could not delete comment. Please try again.");
    } finally {
      setDeletingCommentId(null);
    }
  }

  function canDelete(comment: Comment) {
    return canModerate || Boolean(userId && comment.author.id === userId);
  }

  function startReply(comment: Comment) {
    setReplyTo(comment.id);
    setReplyToName(comment.author.name);
    requestAnimationFrame(() => {
      composerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      textareaRef.current?.focus({ preventScroll: true });
    });
  }

  return (
    <section id="comments" className="article-comments" ref={rootRef} aria-labelledby="comments-heading">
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
        <div className="comment-composer" ref={composerRef}>
          {signedIn && canComment ? (
            <>
              {replyToName && (
                <div className="comment-replying-to" aria-live="polite">
                  <strong>Replying to {replyToName}</strong>
                  <button
                    type="button"
                    onClick={() => {
                      setReplyTo(null);
                      setReplyToName(null);
                    }}
                  >
                    Cancel
                  </button>
                </div>
              )}
              <textarea
                ref={textareaRef}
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
          ) : signedIn ? (
            <div className="comment-subscribe-notice" role="note">
              <p>Please subscribe to comment on this article.</p>
              <Link className="button" href="/subscribe">Subscribe</Link>
            </div>
          ) : null}
          <div className="comment-composer-footer">
            {!signedIn && (
              <Link className="button" href={`/signin?next=${encodeURIComponent(callbackPath)}`}>
                Sign in to join the discussion
              </Link>
            )}
            <Link className="guidelines-link" href="/community-guidelines">Community guidelines</Link>
          </div>
          {message && <p className="form-note" role="status">{message}</p>}
        </div>
      )}
      {loading && comments.length === 0 ? (
        <div className="comment-skeleton" aria-label="Loading comments">Loading comments…</div>
      ) : (
        <div className="comment-list">
          {comments.length === 0 && <p className="comments-empty">No comments yet. Be the first to respond.</p>}
          {comments.map((comment) => (
            <article
              className={`comment-card${highlightedCommentId === comment.id ? " comment-highlight" : ""}`}
              id={`comment-${comment.id}`}
              key={comment.id}
            >
              <CommentAvatar author={comment.author} />
              <div className="comment-main">
                <header>
                  <CommentAuthorName author={comment.author} />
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
                        canComment ? (
                          <button type="button" onClick={() => startReply(comment)}>Reply</button>
                        ) : (
                          <Link href="/subscribe">Subscribe to reply</Link>
                        )
                      ) : (
                        <Link href={`/signin?next=${encodeURIComponent(callbackPath)}`}>Reply</Link>
                      )}
                    </>
                  )}
                  {canDelete(comment) && (
                    <button
                      type="button"
                      className="comment-delete"
                      disabled={deletingCommentId === comment.id}
                      onClick={() => {
                        setDeleteError("");
                        setDeleteTarget({ commentId: comment.id });
                      }}
                    >
                      {deletingCommentId === comment.id ? "Deleting…" : "Delete"}
                    </button>
                  )}
                </div>
                {(comment.replyCount > 0 || openReplies[comment.id]) && (
                  openReplies[comment.id]
                    ? <div className="comment-replies">
                        {openReplies[comment.id].map((reply) => (
                          <article
                            className={`comment-reply${highlightedCommentId === reply.id ? " comment-highlight" : ""}`}
                            id={`comment-${reply.id}`}
                            key={reply.id}
                          >
                            {reply.replyToName && <span className="reply-to">Replying to {reply.replyToName}</span>}
                            <div className="comment-reply-row">
                              <CommentAvatar author={reply.author} className="comment-reply-avatar" />
                              <div className="comment-reply-body">
                                <CommentAuthorName author={reply.author} />
                                <p>{reply.content}</p>
                                {canDelete(reply) && (
                                  <div className="comment-reply-actions">
                                    <button
                                      type="button"
                                      className="comment-delete"
                                      disabled={deletingCommentId === reply.id}
                                      onClick={() => {
                                        setDeleteError("");
                                        setDeleteTarget({ commentId: reply.id, parentId: comment.id });
                                      }}
                                    >
                                      {deletingCommentId === reply.id ? "Deleting…" : "Delete"}
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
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
      {deleteTarget && (
        <Modal
          label="Delete comment"
          onClose={() => {
            if (!deletingCommentId) setDeleteTarget(null);
          }}
        >
          <div className="modal-confirm">
            <h2>Delete this comment?</h2>
            <p>This comment will be removed from the discussion. This can&apos;t be undone.</p>
            {deleteError && <p className="form-note error" role="alert">{deleteError}</p>}
            <div className="modal-confirm-actions">
              <button
                type="button"
                className="button outline"
                disabled={Boolean(deletingCommentId)}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button danger"
                disabled={Boolean(deletingCommentId)}
                onClick={() => void deleteComment(deleteTarget.commentId, deleteTarget.parentId)}
              >
                {deletingCommentId ? "Deleting…" : "Delete comment"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
