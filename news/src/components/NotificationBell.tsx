"use client";

// Header bell: unread badge + dropdown of the latest six inbox rows.
// React Query refreshes the count every 45s while the tab is visible and
// refetches on window focus; polling pauses automatically when hidden.
import {
  useDismissNotification,
  useInbox,
  useMarkAllRead,
  useMarkRead,
  useRecordClick,
  useUnreadCount,
} from "@/lib/hooks/notifications";
import type { InboxItem } from "@/lib/notifications/queries";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import NotificationToast from "./NotificationToast";

function relTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path
        d="M12 3a6 6 0 0 0-6 6v3.2c0 .6-.2 1.1-.6 1.6L4 15.5c-.8 1.1 0 2.5 1.3 2.5h13.4c1.3 0 2.1-1.4 1.3-2.5l-1.4-1.7a2.6 2.6 0 0 1-.6-1.6V9a6 6 0 0 0-6-6Z"
        fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"
      />
      <path d="M10 21a2.2 2.2 0 0 0 4 0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export default function NotificationBell({ signedIn }: { signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"all" | "unread">("all");
  const [group, setGroup] = useState<string | undefined>();
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();

  const hasIdentity = signedIn || typeof window !== "undefined";
  const unread = useUnreadCount(hasIdentity);
  const inbox = useInbox({ tab, group, limit: 6 });
  const markAll = useMarkAllRead();
  const markRead = useMarkRead();
  const dismiss = useDismissNotification();
  const click = useRecordClick();

  const count = unread.data?.count ?? 0;

  useEffect(() => {
    if (!open) return;
    function onDown(e: PointerEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function openItem(item: InboxItem) {
    click.mutate(item.type === "ARTICLE_COMMENT" ? { id: item.id, version: item.version } : item.id, {
      onSuccess: (data) => {
        setOpen(false);
        router.push(data.url ?? item.url ?? "/");
      },
      onError: () => {
        setOpen(false);
        if (item.type !== "ARTICLE_COMMENT") router.push(item.url || "/");
      },
    });
  }

  return (
    <>
    <div className="notif" ref={ref}>
      <button
        className="notif-bell"
        aria-label={count ? `Notifications, ${count} unread` : "Notifications"}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <BellIcon />
        {count > 0 && <span className="notif-count">{count > 99 ? "99+" : count}</span>}
      </button>
      {open && (
        <div className="notif-panel" role="menu">
          <div className="notif-head">
            <strong>Notifications</strong>
            <button
              className="notif-markall"
              onClick={() => markAll.mutate()}
              disabled={!count || markAll.isPending}
            >
              Mark all as read
            </button>
          </div>
          <div className="notif-tabs">
            <button className={tab === "all" ? "active" : ""} onClick={() => setTab("all")}>All</button>
            <button className={tab === "unread" ? "active" : ""} onClick={() => setTab("unread")}>Unread</button>
            <span className="notif-filters">
              {(["news", "newsletters", "account"] as const).map((g) => (
                <button
                  key={g}
                  className={group === g ? "active" : ""}
                  onClick={() => setGroup((cur) => (cur === g ? undefined : g))}
                >
                  {g === "news" ? "News" : g === "newsletters" ? "Newsletters" : "Account"}
                </button>
              ))}
            </span>
          </div>
          <div className="notif-list">
            {inbox.isLoading && <p className="notif-empty">Loading…</p>}
            {inbox.isError && <p className="notif-empty">Couldn’t load notifications.</p>}
            {inbox.data?.items.length === 0 && (
              <p className="notif-empty">
                {tab === "unread" ? "You're all caught up." : "No notifications yet."}
              </p>
            )}
            {inbox.data?.items.map((item) => (
              <div key={item.id} className={`notif-item${item.readAt ? "" : " unread"}`}>
                <button className="notif-item-main" onClick={() => openItem(item)}>
                  {item.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.image} alt="" className="notif-thumb" loading="lazy" />
                  ) : null}
                  <span className="notif-item-text">
                    {item.type === "BREAKING_NEWS" && <span className="notif-breaking">Breaking</span>}
                    <strong>{item.title}</strong>
                    {item.body && <span className="notif-item-body">{item.body}</span>}
                    <time>{relTime(item.createdAt)}</time>
                  </span>
                </button>
                <div className="notif-item-actions">
                  {!item.readAt && (
                    <button
                      aria-label="Mark as read"
                      title="Mark as read"
                      onClick={() =>
                        markRead.mutate(
                          item.type === "ARTICLE_COMMENT"
                            ? { id: item.id, version: item.version }
                            : item.id,
                        )
                      }
                    >
                      ✓
                    </button>
                  )}
                  {item.type !== "ARTICLE_COMMENT" && <button
                    aria-label="Dismiss"
                    title="Dismiss"
                    onClick={() => dismiss.mutate(item.id)}
                  >
                    ×
                  </button>}
                </div>
              </div>
            ))}
          </div>
          <div className="notif-foot">
            <Link href="/notifications" onClick={() => setOpen(false)}>View all notifications</Link>
            <Link href="/profile#notifications" onClick={() => setOpen(false)}>Settings</Link>
          </div>
        </div>
      )}
    </div>
    <NotificationToast signedIn={signedIn} />
    </>
  );
}
