"use client";

// "My Following" manager: Desks / Journalists / Editors tabs backed by
// /api/follows/list. Each row exposes independent in-app and push toggle
// switches plus a Following button that opens an unfollow confirmation —
// all optimistic with rollback. Enabling push first ensures this browser
// holds a working subscription (permission prompt handled by pushClient).
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import AvatarImg from "@/components/AvatarImg";
import Modal from "@/components/Modal";
import { subscribe } from "@/lib/pushClient";

type Item = {
  targetType: "desk" | "author";
  targetId: string;
  name: string;
  href: string;
  image?: string;
  avatarSeed?: string;
  avatarStyle?: import("@/lib/generateAvatarSvg").AvatarStyle;
  detail?: string;
  role?: "journalist" | "editor";
  notifications: { inApp: boolean; push: boolean };
  since: string;
};

type TabKey = "desks" | "journalists" | "editors";
type Counts = Record<TabKey, number>;
type ListResult = {
  items: Item[];
  total: number;
  page: number;
  pages: number;
  counts: Counts;
};

const TABS: { key: TabKey; label: string }[] = [
  { key: "desks", label: "Desks" },
  { key: "journalists", label: "Journalists" },
  { key: "editors", label: "Editors" },
];

const SORTS = [
  { key: "recent", label: "Recently followed" },
  { key: "oldest", label: "Oldest followed" },
  { key: "name-asc", label: "Name A–Z" },
  { key: "name-desc", label: "Name Z–A" },
] as const;

type SortKey = (typeof SORTS)[number]["key"];

const SEARCH_HINT: Record<TabKey, string> = {
  desks: "Search desks…",
  journalists: "Search journalists…",
  editors: "Search editors…",
};

const EMPTY: Record<TabKey, { text: string; href: string; cta: string }> = {
  desks: {
    text: "You're not following any desks yet — desk follows shape the sections of your feed.",
    href: "/",
    cta: "Explore the front page",
  },
  journalists: {
    text: "You're not following any journalists yet — their stories land in your feed once you do.",
    href: "/author?role=journalist",
    cta: "Discover journalists",
  },
  editors: {
    text: "You're not following any editors yet — follow one to see their picks in your feed.",
    href: "/author?role=editor",
    cta: "Discover editors",
  },
};

const PER = 12;

function DeskIcon() {
  return (
    <span className="follow-desk-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 6.5A1.5 1.5 0 0 1 5.5 5h11A1.5 1.5 0 0 1 18 6.5V18" />
        <path d="M18 9h1.5A1.5 1.5 0 0 1 21 10.5v7A1.5 1.5 0 0 1 19.5 19h-14A1.5 1.5 0 0 1 4 17.5v-11" />
        <path d="M7 9h8M7 12.5h8M7 16h5" />
      </svg>
    </span>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
      <path d="m5 13 4 4L19 7" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </svg>
  );
}

function DotsIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor">
      <circle cx="12" cy="5" r="1.7" />
      <circle cx="12" cy="12" r="1.7" />
      <circle cx="12" cy="19" r="1.7" />
    </svg>
  );
}

export default function FollowingManager() {
  const [tab, setTab] = useState<TabKey>("desks");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("recent");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ListResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const [menuKey, setMenuKey] = useState("");
  const [confirming, setConfirming] = useState<Item | null>(null);
  const requestId = useRef(0);
  const menuRoot = useRef<HTMLSpanElement>(null);

  const load = useCallback(async (t: string, query: string, s: string, p: number) => {
    const id = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        `/api/follows/list?tab=${t}&q=${encodeURIComponent(query)}&sort=${s}&page=${p}&per=${PER}`,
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

  // One debounced pass for every control — tab, search, sort and pagination
  // changes coalesce into a single request instead of firing per keystroke.
  useEffect(() => {
    const timer = window.setTimeout(() => void load(tab, q, sort, page), 250);
    return () => window.clearTimeout(timer);
  }, [tab, q, sort, page, load]);

  // Close the mobile row menu on outside press / Escape.
  useEffect(() => {
    if (!menuKey) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRoot.current?.contains(event.target as Node)) setMenuKey("");
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuKey("");
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuKey]);

  const patch = async (item: Item, notifications: Partial<Item["notifications"]>) => {
    const key = `${item.targetType}:${item.targetId}`;
    if (busyKey) return;
    setBusyKey(key);
    setError("");
    // Turning push on means this browser needs a live subscription first —
    // the API write only happens once permission is sorted out.
    if (notifications.push === true && !item.notifications.push) {
      const result = await subscribe();
      if ("error" in result) {
        setError(result.error);
        setBusyKey("");
        return;
      }
    }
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
    const key = `${item.targetType}:${item.targetId}`;
    if (busyKey) return;
    setBusyKey(key);
    const snapshot = data;
    setConfirming(null);
    setData((d) => {
      if (!d) return d;
      const total = Math.max(0, d.total - 1);
      return {
        ...d,
        items: d.items.filter((i) => i !== item),
        total,
        pages: Math.max(1, Math.ceil(total / PER)),
        counts: { ...d.counts, [tab]: Math.max(0, d.counts[tab] - 1) },
      };
    });
    if (data && data.items.length === 1 && page > 1) setPage((p) => p - 1);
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

  const counts = data?.counts;

  return (
    <div className="interior single following-page">
      <header className="dir-head following-head">
        <div className="following-head-text">
          <p className="kicker">Your account</p>
          <h1>Following</h1>
          <p className="dek">Manage the desks and people shaping your news feed.</p>
        </div>
        <Link href="/feed" className="button ghost small following-feed-link">
          View your feed →
        </Link>
      </header>

      <div className="follow-stats" aria-label="Following overview">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            className={`follow-stat${tab === t.key ? " active" : ""}`}
            onClick={() => {
              setTab(t.key);
              setPage(1);
            }}
            aria-label={`${t.label} followed: ${counts ? counts[t.key] : "loading"}`}
          >
            <span className="follow-stat-num">{counts ? counts[t.key] : "–"}</span>
            <span className="follow-stat-label">{t.label} followed</span>
          </button>
        ))}
      </div>

      <nav className="follow-tabs" aria-label="Following categories">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            className={`follow-tab${tab === t.key ? " active" : ""}`}
            aria-pressed={tab === t.key}
            onClick={() => {
              setTab(t.key);
              setPage(1);
            }}
          >
            {t.label}
            <span className="follow-tab-count">{counts ? counts[t.key] : "–"}</span>
          </button>
        ))}
      </nav>

      <div className="dir-filters following-filters">
        <span className="follow-search">
          <SearchIcon />
          <input
            type="search"
            placeholder={SEARCH_HINT[tab]}
            value={q}
            onChange={(event) => {
              setQ(event.target.value);
              setPage(1);
            }}
            aria-label={`Search ${TABS.find((t) => t.key === tab)?.label.toLowerCase()}`}
          />
        </span>
        <select
          value={sort}
          aria-label="Sort follows"
          onChange={(event) => {
            setSort(event.target.value as SortKey);
            setPage(1);
          }}
        >
          {SORTS.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {error && <p className="follow-error" role="status">{error}</p>}

      {loading && !data ? (
        <ul className="follow-list" aria-busy="true" aria-label="Loading your follows">
          {Array.from({ length: 5 }, (_, i) => (
            <li key={i} className="follow-row follow-skel">
              <span className="skel-avatar" />
              <span className="skel-lines">
                <span />
                <span />
              </span>
            </li>
          ))}
        </ul>
      ) : !data?.items.length ? (
        <div className="follow-empty">
          {q ? (
            <>
              <p>No matches for “{q}” — check the spelling or try a different name.</p>
              <button type="button" className="more" onClick={() => { setQ(""); setPage(1); }}>
                Clear search →
              </button>
            </>
          ) : (
            <>
              <p>{EMPTY[tab].text}</p>
              <Link href={EMPTY[tab].href} className="more">
                {EMPTY[tab].cta} →
              </Link>
            </>
          )}
        </div>
      ) : (
        <>
          <ul className={`follow-list${loading ? " is-loading" : ""}`} aria-busy={loading}>
            {data.items.map((item) => {
              const key = `${item.targetType}:${item.targetId}`;
              const busy = busyKey === key;
              return (
                <li key={key} className="follow-row">
                  <Link href={item.href} className="follow-row-id">
                    {item.targetType === "desk" ? (
                      <DeskIcon />
                    ) : (
                      <AvatarImg
                        src={item.image}
                        name={item.name}
                        avatarSeed={item.avatarSeed}
                        avatarStyle={item.avatarStyle}
                        className="avatar"
                        alt=""
                      />
                    )}
                    <span className="follow-row-text">
                      <strong>{item.name}</strong>
                      <em>{item.detail ?? (item.targetType === "desk" ? "News desk" : "")}</em>
                    </span>
                  </Link>
                  <span className="follow-row-toggles" role="group" aria-label={`Notifications for ${item.name}`}>
                    <label className="cms-switch follow-switch">
                      <input
                        type="checkbox"
                        role="switch"
                        checked={item.notifications.inApp}
                        disabled={busy}
                        onChange={(e) => void patch(item, { inApp: e.target.checked })}
                      />
                      <span className="switch" aria-hidden="true" />
                      <span>In-app</span>
                    </label>
                    <label className="cms-switch follow-switch">
                      <input
                        type="checkbox"
                        role="switch"
                        checked={item.notifications.push}
                        disabled={busy}
                        onChange={(e) => void patch(item, { push: e.target.checked })}
                      />
                      <span className="switch" aria-hidden="true" />
                      <span>Push</span>
                    </label>
                  </span>
                  <button
                    type="button"
                    className="follow-btn on follow-row-action"
                    aria-haspopup="dialog"
                    disabled={busy}
                    onClick={() => setConfirming(item)}
                  >
                    <CheckIcon />
                    Following
                  </button>
                  <span className="follow-row-menu" ref={menuKey === key ? menuRoot : undefined}>
                    <button
                      type="button"
                      className="follow-menu-btn"
                      aria-label={`Options for ${item.name}`}
                      aria-haspopup="menu"
                      aria-expanded={menuKey === key}
                      disabled={busy}
                      onClick={() => setMenuKey((current) => (current === key ? "" : key))}
                    >
                      <DotsIcon />
                    </button>
                    {menuKey === key && (
                      <span className="follow-menu right" role="menu">
                        <button
                          type="button"
                          className="follow-menu-item follow-menu-danger"
                          role="menuitem"
                          onClick={() => {
                            setMenuKey("");
                            setConfirming(item);
                          }}
                        >
                          Unfollow
                        </button>
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          {data.pages > 1 && (
            <nav className="pager" aria-label="Pagination">
              {data.page > 1 ? (
                <button type="button" className="tag" onClick={() => setPage((p) => p - 1)}>
                  ← Prev
                </button>
              ) : (
                <span />
              )}
              <span>
                Page {data.page} of {data.pages}
              </span>
              {data.page < data.pages ? (
                <button type="button" className="tag" onClick={() => setPage((p) => p + 1)}>
                  Next →
                </button>
              ) : (
                <span />
              )}
            </nav>
          )}
        </>
      )}

      {confirming && (
        <Modal label={`Unfollow ${confirming.name}`} onClose={() => setConfirming(null)}>
          <div className="modal-confirm">
            <h2>Unfollow {confirming.name}?</h2>
            <p>
              You&apos;ll stop seeing {confirming.targetType === "desk" ? "this desk" : "their work"} in
              your feed and notifications. You can follow again any time.
            </p>
            <div className="modal-confirm-actions">
              <button type="button" className="button outline" onClick={() => setConfirming(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="button"
                disabled={busyKey === `${confirming.targetType}:${confirming.targetId}`}
                onClick={() => unfollow(confirming)}
              >
                Unfollow
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
