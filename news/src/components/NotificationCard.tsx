"use client";

// Reusable notification card. Renders the per-type variants — breaking,
// article, roundup, market, newsletter, announcement, account — compact and
// consistent with the editorial design. Never fabricates data: if a variant
// lacks its metadata it falls back to the plain card.
import type { InboxItem } from "@/lib/notifications/queries";
import { useState } from "react";

function relTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: days > 365 ? "numeric" : undefined });
}

function strList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function Preview({ item }: { item: InboxItem }) {
  return item.image ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={item.image} alt="" className="ncard-thumb" loading="lazy" />
  ) : null;
}

type ArticleCommentItem = {
  id: string;
  name: string;
  avatar: string | null;
  excerpt: string;
  createdAt: string;
  url: string;
};

function ArticleCommentGroupCard({
  item,
  onOpen,
  onMarkRead,
  busy,
}: {
  item: InboxItem;
  onOpen: (item: InboxItem, version?: number, url?: string) => void;
  onMarkRead: (id: string, version?: number) => void;
  busy?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [comments, setComments] = useState<ArticleCommentItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function loadComments(nextCursor?: string | null) {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ limit: "5" });
      if (nextCursor) params.set("cursor", nextCursor);
      const response = await fetch(
        `/api/notifications/${encodeURIComponent(item.id)}/comments?${params}`,
        { credentials: "same-origin", cache: "no-store" },
      );
      const data = await response.json() as {
        items?: ArticleCommentItem[];
        nextCursor?: string | null;
        error?: string;
      };
      if (!response.ok) throw new Error(data.error ?? "Couldn't load comments.");
      setComments((current) => nextCursor ? [...current, ...(data.items ?? [])] : data.items ?? []);
      setCursor(data.nextCursor ?? null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Couldn't load comments.");
    } finally {
      setLoading(false);
    }
  }

  function toggleExpanded() {
    const opening = !expanded;
    setExpanded(opening);
    if (opening && comments.length === 0 && !loading) void loadComments();
  }

  return (
    <article className={`ncard ncard-comment${item.readAt ? "" : " unread"}`}>
      <div className="ncard-comment-content">
        <div className="ncard-comment-actors" aria-label={`${item.uniqueActorCount ?? 0} commenters`}>
          {(item.recentActors ?? []).slice(0, 3).map((actor) => (
            <span className="ncard-comment-avatar" key={actor.userId}>
              {actor.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={actor.avatar} alt="" />
              ) : (
                actor.displayName.slice(0, 1).toUpperCase()
              )}
            </span>
          ))}
        </div>
        <div className="ncard-comment-main">
          <h3>{item.title}</h3>
          <p className="ncard-comment-article">{item.articleTitle}</p>
          {item.latestCommentExcerpt && (
            <p className="ncard-comment-excerpt">
              <strong>Latest comment:</strong> “{item.latestCommentExcerpt}”
            </p>
          )}
          <span className="ncard-sub">
            {item.body} · {relTime(item.createdAt)}
          </span>
          <div className="ncard-comment-actions">
            <button onClick={() => onOpen(item, item.version, item.url)} disabled={busy}>
              View discussion
            </button>
            <button onClick={toggleExpanded} aria-expanded={expanded} disabled={busy}>
              {expanded ? "Hide comments" : "Expand comments"}
            </button>
            {!item.readAt && (
              <button onClick={() => onMarkRead(item.id, item.version)} disabled={busy}>
                Mark as read
              </button>
            )}
          </div>
          {expanded && (
            <div className="ncard-comment-details">
              {loading && comments.length === 0 && <p>Loading comments…</p>}
              {error && <p role="alert">{error}</p>}
              {comments.map((comment) => (
                <div className="ncard-comment-entry" key={comment.id}>
                  <span className="ncard-comment-avatar">
                    {comment.avatar ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={comment.avatar} alt="" />
                    ) : (
                      comment.name.slice(0, 1).toUpperCase()
                    )}
                  </span>
                  <div>
                    <strong>{comment.name}</strong>
                    <p>{comment.excerpt}</p>
                    <span className="ncard-sub">{relTime(comment.createdAt)}</span>
                  </div>
                  <button
                    className="ncard-comment-view"
                    onClick={() => onOpen(item, item.version, comment.url)}
                    disabled={busy}
                  >
                    View comment
                  </button>
                </div>
              ))}
              {cursor && (
                <button
                  className="ncard-comment-more"
                  onClick={() => void loadComments(cursor)}
                  disabled={loading}
                >
                  {loading ? "Loading…" : "Load more"}
                </button>
              )}
              {comments.length === 0 && !loading && !error && (
                <p>This comment is no longer available.</p>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

export default function NotificationCard({
  item,
  onOpen,
  onMarkRead,
  onMarkUnread,
  onDismiss,
  busy,
}: {
  item: InboxItem;
  onOpen: (item: InboxItem, version?: number, url?: string) => void;
  onMarkRead: (id: string, version?: number) => void;
  onMarkUnread: (id: string) => void;
  onDismiss: (id: string) => void;
  busy?: boolean;
}) {
  if (item.type === "ARTICLE_COMMENT") {
    return (
      <ArticleCommentGroupCard
        item={item}
        onOpen={onOpen}
        onMarkRead={onMarkRead}
        busy={busy}
      />
    );
  }
  const meta = item.meta ?? {};
  const previewHeadlines = strList(meta.previewHeadlines ?? meta.preview);
  const articleCount = num(meta.articleCount ?? meta.count);
  const indexRows = Array.isArray(meta.indices) ? (meta.indices as { name?: string; change?: number }[]) : [];
  const storyCount = num(meta.storyCount);
  const letterName = typeof meta.letter === "string" ? meta.letter : undefined;
  const edition = typeof meta.edition === "string" ? meta.edition : undefined;
  const readTime = num(meta.readingTime);

  const isBreaking = item.type === "BREAKING_NEWS";
  const isRoundup = item.type === "ARTICLE_ROUNDUP";
  const isMarket = item.type === "MARKET_UPDATE";
  const isLetter = item.type === "NEWSLETTER";
  const isAccount = ["ANNOUNCEMENT", "SUBSCRIPTION", "PROMOTIONAL", "SYSTEM"].includes(item.type);

  return (
    <article className={`ncard${item.readAt ? "" : " unread"}${isBreaking ? " breaking" : ""}`}>
      <button className="ncard-main" onClick={() => onOpen(item)} disabled={busy}>
        {isBreaking && <span className="ncard-label breaking">Breaking news</span>}
        {item.type === "LIVE_COVERAGE" && <span className="ncard-label live">Live</span>}
        {item.type === "EDITORIAL_PICK" && <span className="ncard-label">Editorial pick</span>}
        {item.type === "PREMIUM_CONTENT" && <span className="ncard-label">Premium</span>}
        <div className="ncard-row">
          <Preview item={item} />
          <div className="ncard-text">
            {item.desk && <span className="ncard-desk">{item.desk}</span>}
            <h3>{item.title}</h3>
            {item.body && <p>{item.body}</p>}

            {isRoundup && (articleCount || previewHeadlines.length) ? (
              <ul className="ncard-previews">
                {previewHeadlines.slice(0, 3).map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
                {articleCount && articleCount > previewHeadlines.length ? (
                  <li className="ncard-more">+{articleCount - previewHeadlines.length} more stories</li>
                ) : null}
              </ul>
            ) : null}

            {isMarket && indexRows.length ? (
              <ul className="ncard-markets">
                {indexRows.slice(0, 4).map((row, i) => (
                  <li key={i}>
                    <span>{row.name ?? "Index"}</span>
                    <b className={(row.change ?? 0) >= 0 ? "up" : "down"}>
                      {(row.change ?? 0) >= 0 ? "▲" : "▼"} {Math.abs(row.change ?? 0).toFixed(2)}%
                    </b>
                  </li>
                ))}
              </ul>
            ) : null}

            {isLetter && (letterName || storyCount || edition) ? (
              <span className="ncard-sub">
                {[letterName, edition, storyCount ? `${storyCount} stories` : null].filter(Boolean).join(" · ")}
              </span>
            ) : null}

            <span className="ncard-sub">
              {[readTime ? `${readTime} min read` : null, relTime(item.createdAt)].filter(Boolean).join(" · ")}
            </span>
          </div>
        </div>
        {isAccount && item.url && item.url !== "/" ? (
          <span className="ncard-cta">View details →</span>
        ) : null}
      </button>
      <div className="ncard-actions">
        {item.readAt ? (
          <button onClick={() => onMarkUnread(item.id)} disabled={busy} title="Mark as unread">
            Mark unread
          </button>
        ) : (
          <button onClick={() => onMarkRead(item.id)} disabled={busy} title="Mark as read">
            Mark read
          </button>
        )}
        <button onClick={() => onDismiss(item.id)} disabled={busy} title="Dismiss">
          Dismiss
        </button>
      </div>
    </article>
  );
}
