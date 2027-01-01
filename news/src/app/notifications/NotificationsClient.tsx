"use client";

import NotificationCard from "@/components/NotificationCard";
import {
  useDismissNotification,
  useMarkAllRead,
  useMarkRead,
  useMarkUnread,
  useRecordClick,
  useUnreadCount,
} from "@/lib/hooks/notifications";
import type { InboxItem } from "@/lib/notifications/queries";
import { groupSimilarNotifications } from "@/lib/notifications/grouping";
import { installId } from "@/lib/pushClient";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

type Filter = "all" | "unread" | "breaking" | "articles" | "comments" | "desks" | "newsletters" | "account";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "breaking", label: "Breaking" },
  { id: "articles", label: "Articles" },
  { id: "comments", label: "Comments" },
  { id: "desks", label: "Desk updates" },
  { id: "newsletters", label: "Newsletters" },
  { id: "account", label: "Account" },
];

const TYPE_FILTERS: Record<Exclude<Filter, "all" | "unread">, string[]> = {
  breaking: ["BREAKING_NEWS", "LIVE_COVERAGE"],
  articles: ["ARTICLE", "ARTICLE_ROUNDUP", "EDITORIAL_PICK", "PREMIUM_CONTENT", "TRENDING", "RECOMMENDED", "BOOKMARKED_ARTICLE_UPDATE"],
  comments: ["ARTICLE_COMMENT"],
  desks: ["DESK_UPDATE", "MARKET_UPDATE"],
  newsletters: ["NEWSLETTER"],
  account: ["ANNOUNCEMENT", "SUBSCRIPTION", "PROMOTIONAL", "SYSTEM"],
};

const PAGE_SIZE = 20;

function dayGroup(iso: string): "Today" | "Yesterday" | "Earlier" {
  const d = new Date(iso);
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startYesterday = startToday - 86_400_000;
  const t = d.getTime();
  if (t >= startToday) return "Today";
  if (t >= startYesterday) return "Yesterday";
  return "Earlier";
}

async function fetchPage(filter: Filter, cursor: string | null) {
  const qs = new URLSearchParams({ limit: String(PAGE_SIZE), anonId: installId() });
  if (filter === "unread") qs.set("tab", "unread");
  else qs.set("tab", "all");
  if (filter !== "all" && filter !== "unread") qs.set("types", TYPE_FILTERS[filter].join(","));
  if (cursor) qs.set("cursor", cursor);
  const res = await fetch(`/api/notifications?${qs}`, { credentials: "same-origin" });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? "Couldn't load notifications.");
  }
  return (await res.json()) as { items: InboxItem[]; nextCursor: string | null };
}

export default function NotificationsClient() {
  const [filter, setFilter] = useState<Filter>("all");
  const [items, setItems] = useState<InboxItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const qc = useQueryClient();

  const unread = useUnreadCount();
  const markAll = useMarkAllRead();
  const markRead = useMarkRead();
  const markUnread = useMarkUnread();
  const dismiss = useDismissNotification();
  const click = useRecordClick();

  const load = useCallback(
    async (f: Filter, cur: string | null, append: boolean) => {
      try {
        const page = await fetchPage(f, cur);
        setItems((prev) => (append ? [...prev, ...page.items] : page.items));
        setCursor(page.nextCursor);
        setError("");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't load notifications.");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [],
  );

  // Reset paging state when the filter changes — adjusted during render per
  // React's derived-state pattern; the fetch itself happens in the effect.
  const [prevFilter, setPrevFilter] = useState(filter);
  if (prevFilter !== filter) {
    setPrevFilter(filter);
    setItems([]);
    setLoading(true);
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load(filter, null, false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [filter, load]);

  // Refetch when React Query invalidations land (e.g. mark-all from the bell).
  useEffect(() => {
    return qc.getQueryCache().subscribe((event) => {
      if (event.type === "updated" && JSON.stringify(event.query.queryKey).includes("notifications")) {
        load(filter, null, false);
      }
    });
  }, [qc, filter, load]);

  function open(item: InboxItem, version?: number, url?: string) {
    click.mutate(
      item.type === "ARTICLE_COMMENT" ? { id: item.id, version } : item.id,
      {
      onSuccess: (data) => router.push(url ?? data.url ?? item.url ?? "/"),
      onError: () => {
        if (item.type === "ARTICLE_COMMENT") {
          setError("New comments arrived. The notification was refreshed; open it again.");
          void load(filter, null, false);
          return;
        }
        router.push(item.url || "/");
      },
      },
    );
  }

  function more() {
    if (!cursor) return;
    setLoadingMore(true);
    load(filter, cursor, true);
  }

  const groups = new Map<string, InboxItem[]>();
  for (const item of items) {
    const g = dayGroup(item.createdAt);
    const list = groups.get(g) ?? [];
    list.push(item);
    groups.set(g, list);
  }

  return (
    <div className="notifpage">
      <header className="notifpage-head">
        <div>
          <h1>Notifications</h1>
          <p className="notifpage-sub">
            {unread.data?.count ? `${unread.data.count} unread` : "You're all caught up"}
          </p>
        </div>
        <button
          className="button ghost"
          onClick={() => markAll.mutate()}
          disabled={!unread.data?.count || markAll.isPending}
        >
          Mark all as read
        </button>
      </header>

      <nav className="notifpage-filters" aria-label="Notification filters">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            className={filter === f.id ? "active" : ""}
            onClick={() => setFilter(f.id)}
          >
            {f.label}
          </button>
        ))}
        <Link href="/profile/notifications" className="notifpage-prefs">Notification settings</Link>
      </nav>

      {loading && (
        <div className="ncard-list">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="ncard skeleton" aria-hidden="true">
              <div className="ncard-row">
                <div className="ncard-thumb sk" />
                <div className="ncard-text">
                  <span className="sk-line w60" />
                  <span className="sk-line w90" />
                  <span className="sk-line w40" />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && error && (
        <div className="notifpage-state">
          <p>{error}</p>
          <button className="button ghost" onClick={() => { setLoading(true); load(filter, null, false); }}>
            Try again
          </button>
        </div>
      )}

      {!loading && !error && items.length === 0 && (
        <div className="notifpage-state">
          <h2>Nothing here yet</h2>
          <p>
            {filter === "unread"
              ? "You've read everything — nice work."
              : "When there's news for you, it'll land here."}
          </p>
          <Link href="/" className="button ghost">Back to today’s edition</Link>
        </div>
      )}

      {!loading && !error && items.length > 0 && (
        <>
          {["Today", "Yesterday", "Earlier"].map((g) => {
            const list = groups.get(g);
            if (!list?.length) return null;
            return (
              <section key={g}>
                <h2 className="notifpage-group">{g}</h2>
                <div className="ncard-list">
                  {groupSimilarNotifications(list).map((similar) => {
                    const [latest, ...older] = similar;
                    if (!latest) return null;
                    const unreadCount = similar.filter((item) => !item.readAt).length;
                    const displayLatest =
                      unreadCount > 0 && latest.readAt
                        ? { ...latest, readAt: undefined }
                        : latest;
                    const renderCard = (item: InboxItem, groupActions = false) => (
                      <NotificationCard
                        key={item.id}
                        item={item}
                        onOpen={open}
                        onMarkRead={(id, version) => {
                          if (groupActions) {
                            similar.forEach((notification) => markRead.mutate(notification.id));
                          } else {
                            markRead.mutate(
                              item.type === "ARTICLE_COMMENT" ? { id, version } : id,
                            );
                          }
                        }}
                        onMarkUnread={(id) => {
                          if (groupActions) {
                            similar.forEach((notification) => markUnread.mutate(notification.id));
                          } else {
                            markUnread.mutate(id);
                          }
                        }}
                        onDismiss={(id) => {
                          if (groupActions) {
                            similar.forEach((notification) => dismiss.mutate(notification.id));
                          } else {
                            dismiss.mutate(id);
                          }
                        }}
                        busy={markRead.isPending || markUnread.isPending || dismiss.isPending}
                      />
                    );

                    if (similar.length === 1) return renderCard(latest);
                    return (
                      <div className="ncard-similar-group" key={latest.id}>
                        <p className="ncard-similar-summary">
                          {similar.length} similar notifications
                          {unreadCount ? ` · ${unreadCount} unread` : ""}
                        </p>
                        {renderCard(displayLatest, true)}
                        <details className="ncard-similar-details">
                          <summary>Show {older.length} older notifications</summary>
                          <div className="ncard-list">
                            {older.map((item) => renderCard(item))}
                          </div>
                        </details>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
          {cursor && (
            <div className="notifpage-more">
              <button className="button ghost" onClick={more} disabled={loadingMore}>
                {loadingMore ? "Loading…" : "Load earlier notifications"}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
