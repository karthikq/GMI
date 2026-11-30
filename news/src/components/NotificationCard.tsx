"use client";

// Reusable notification card. Renders the per-type variants — breaking,
// article, roundup, market, newsletter, announcement, account — compact and
// consistent with the editorial design. Never fabricates data: if a variant
// lacks its metadata it falls back to the plain card.
import type { InboxItem } from "@/lib/notifications/queries";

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

export default function NotificationCard({
  item,
  onOpen,
  onMarkRead,
  onMarkUnread,
  onDismiss,
  busy,
}: {
  item: InboxItem;
  onOpen: (item: InboxItem) => void;
  onMarkRead: (id: string) => void;
  onMarkUnread: (id: string) => void;
  onDismiss: (id: string) => void;
  busy?: boolean;
}) {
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
