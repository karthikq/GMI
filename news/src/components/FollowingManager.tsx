"use client";

// "My Following" manager: Desks / Journalists / Editors tabs backed by
// /api/follows/list. Each row exposes independent in-app and push toggles and
// an unfollow action — all optimistic with rollback.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import AvatarImg from "@/components/AvatarImg";

type Item = {
  targetType: "desk" | "author";
  targetId: string;
  name: string;
  href: string;
  image?: string;
  detail?: string;
  role?: "journalist" | "editor";
  notifications: { inApp: boolean; push: boolean };
  since: string;
};

type ListResult = { items: Item[]; total: number; page: number; pages: number };

const TABS = [
  { key: "desks", label: "Desks" },
  { key: "journalists", label: "Journalists" },
  { key: "editors", label: "Editors" },
] as const;

const PER = 12;

export default function FollowingManager() {
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("desks");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ListResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const requestId = useRef(0);

  const load = useCallback(async (t: string, query: string, p: number) => {
    const id = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        `/api/follows/list?tab=${t}&q=${encodeURIComponent(query)}&page=${p}&per=${PER}`,
        { credentials: "same-origin", cache: "no-store" },
      );
      if (!res.ok) throw new Error();
      const next = (await res.json()) as ListResult;
      if (id === requestId.current) setData(next);
    } catch {
      if (id === requestId.current) setError("Couldn't load your follows — try again.");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(tab, q, page), 0);
    return () => window.clearTimeout(timer);
  }, [tab, page, load]); // eslint-disable-line react-hooks/exhaustive-deps

  // Debounce search input.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      void load(tab, q, 1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const patch = (item: Item, notifications: Partial<Item["notifications"]>) => {
    const key = `${item.targetType}:${item.targetId}`;
    setBusyKey(key);
    const merged = { ...item.notifications, ...notifications };
    setData((d) =>
      d ? { ...d, items: d.items.map((i) => (i === item ? { ...i, notifications: merged } : i)) } : d,
    );
    fetch("/api/follows", {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ targetType: item.targetType, targetId: item.targetId, notifications }),
    })
      .then((res) => {
        if (!res.ok) throw new Error();
      })
      .catch(() => {
        setData((d) =>
          d ? { ...d, items: d.items.map((i) => (i === item ? { ...i, notifications: item.notifications } : i)) } : d,
        );
        setError("Couldn't save that change.");
      })
      .finally(() => setBusyKey(""));
  };

  const unfollow = (item: Item) => {
    setBusyKey(`${item.targetType}:${item.targetId}`);
    const snapshot = data;
    setData((d) => (d ? { ...d, items: d.items.filter((i) => i !== item), total: d.total - 1 } : d));
    fetch(`/api/follows?type=${item.targetType}&id=${encodeURIComponent(item.targetId)}`, {
      method: "DELETE",
      credentials: "same-origin",
    })
      .then((res) => {
        if (!res.ok) throw new Error();
      })
      .catch(() => {
        setData(snapshot);
        setError("Couldn't unfollow — try again.");
      })
      .finally(() => setBusyKey(""));
  };

  return (
    <div className="interior single">
      <header className="dir-head">
        <p className="kicker">Your account</p>
        <h1>Following</h1>
        <p className="dek">The desks and bylines shaping your feed and notifications.</p>
        <p className="side-note">
          <Link href="/feed" className="more">
            Open your Following feed →
          </Link>
        </p>
      </header>

      <nav className="desk-tabs" aria-label="Following tabs">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            className={`tag${tab === t.key ? " solid" : ""}`}
            onClick={() => {
              setTab(t.key);
              setPage(1);
            }}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <div className="dir-filters">
        <input
          type="search"
          placeholder="Search your follows…"
          value={q}
          onChange={(event) => setQ(event.target.value)}
          aria-label="Search follows"
        />
      </div>

      {error && <p className="follow-error" role="status">{error}</p>}

      {loading && !data ? (
        <p className="side-note" role="status">Loading…</p>
      ) : !data?.items.length ? (
        <p className="side-note">
          {data?.total === 0 && !q
            ? "Nothing here yet — follow desks from any section page, or journalists and editors from the newsroom directory."
            : "No matches for that search."}
          {" "}
          <Link href="/author" className="more">
            Browse the newsroom →
          </Link>
        </p>
      ) : (
        <>
          <ul className="follow-list">
            {data.items.map((item) => {
              const key = `${item.targetType}:${item.targetId}`;
              const busy = busyKey === key;
              return (
                <li key={key} className="follow-row">
                  <Link href={item.href} className="follow-row-id">
                    <AvatarImg src={item.image} className="avatar" alt={item.name} />
                    <span>
                      <strong>{item.name}</strong>
                      <em>{item.detail ?? (item.targetType === "desk" ? "News desk" : "")}</em>
                    </span>
                  </Link>
                  <span className="follow-row-toggles">
                    <label>
                      <input
                        type="checkbox"
                        checked={item.notifications.inApp}
                        disabled={busy}
                        onChange={(e) => patch(item, { inApp: e.target.checked })}
                      />
                      In-app
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={item.notifications.push}
                        disabled={busy}
                        onChange={(e) => patch(item, { push: e.target.checked })}
                      />
                      Push
                    </label>
                  </span>
                  <button
                    type="button"
                    className="tag follow-unfollow"
                    disabled={busy}
                    onClick={() => unfollow(item)}
                  >
                    Unfollow
                  </button>
                </li>
              );
            })}
          </ul>
          {data.pages > 1 && (
            <nav className="pager" aria-label="Pagination">
              {data.page > 1 && (
                <button type="button" className="tag" onClick={() => setPage((p) => p - 1)}>
                  ← Prev
                </button>
              )}
              <span>
                Page {data.page} of {data.pages}
              </span>
              {data.page < data.pages && (
                <button type="button" className="tag" onClick={() => setPage((p) => p + 1)}>
                  Next →
                </button>
              )}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
