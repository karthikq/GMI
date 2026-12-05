"use client";

// Follow button for desks and authors. Two placements: "full" on profile and
// directory cards (shows a dropdown with per-channel toggles + unfollow),
// "compact" inside article bylines. Updates are optimistic with rollback on
// API failure; signed-out readers are sent to /signin with a return URL.
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type Status = { following: boolean; inApp: boolean; push: boolean };
// Matches FollowStatus in lib/follows.ts — notifications nested under a key.
export type InitialFollow = { following: boolean; notifications: { inApp: boolean; push: boolean } };

const toStatus = (initial?: InitialFollow): Status =>
  initial
    ? { following: initial.following, inApp: initial.notifications.inApp, push: initial.notifications.push }
    : { following: false, inApp: true, push: true };

export default function FollowButton({
  targetType,
  targetId,
  signedIn,
  returnTo,
  variant = "full",
  initial,
  followerCount,
  selfFollow = false,
}: {
  targetType: "desk" | "author";
  targetId: string;
  signedIn: boolean;
  returnTo?: string;
  variant?: "compact" | "full";
  initial?: InitialFollow;
  followerCount?: number;
  selfFollow?: boolean;
}) {
  const [status, setStatus] = useState<Status>(() => toStatus(initial));
  const [count, setCount] = useState(followerCount ?? 0);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (selfFollow) return null;

  const muted = status.following && !status.inApp && !status.push;
  const destination = returnTo ?? pathname;

  const requireAuth = () => {
    if (!signedIn) {
      router.push(`/signin?next=${encodeURIComponent(destination)}`);
      return true;
    }
    return false;
  };

  const flash = (message: string) => {
    setError(message);
    window.setTimeout(() => setError(""), 3000);
  };

  async function apply(next: Status, run: () => Promise<Response>) {
    const before = status;
    const beforeCount = count;
    setStatus(next);
    if (next.following !== before.following) {
      setCount(beforeCount + (next.following ? 1 : -1));
    }
    setBusy(true);
    setError("");
    try {
      const res = await run();
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setStatus(before);
        setCount(beforeCount);
        flash(data?.error ?? "Couldn't update — try again.");
        return;
      }
      if (next.following === false) setOpen(false);
    } catch {
      setStatus(before);
      setCount(beforeCount);
      flash("Couldn't update — try again.");
    } finally {
      setBusy(false);
    }
  }

  const follow = () =>
    apply({ following: true, inApp: true, push: true }, () =>
      fetch("/api/follows", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ targetType, targetId }),
      }),
    );

  const unfollow = () =>
    apply({ following: false, inApp: true, push: true }, () =>
      fetch(`/api/follows?type=${targetType}&id=${encodeURIComponent(targetId)}`, {
        method: "DELETE",
        credentials: "same-origin",
      }),
    );

  const setChannel = (channel: "inApp" | "push", on: boolean) =>
    apply({ ...status, [channel]: on }, () =>
      fetch("/api/follows", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ targetType, targetId, notifications: { [channel]: on } }),
      }),
    );

  const onMainClick = () => {
    if (busy) return;
    if (!status.following) {
      if (!requireAuth()) void follow();
      return;
    }
    setOpen((value) => !value);
  };

  const label = !status.following
    ? "Follow"
    : muted
      ? "Muted"
      : "Following";

  const compact = variant === "compact";

  return (
    <span className={`follow-wrap${compact ? " compact" : ""}`} ref={root as never}>
      <button
        type="button"
        className={`follow-btn${status.following ? " on" : ""}`}
        aria-pressed={status.following}
        aria-haspopup={status.following ? "menu" : undefined}
        aria-expanded={status.following ? open : undefined}
        aria-label={
          status.following
            ? `${label}${muted ? " — notifications muted" : ""} — options`
            : `Follow ${targetType}`
        }
        disabled={busy}
        onClick={onMainClick}
      >
        {status.following && (
          <svg viewBox="0 0 24 24" width={compact ? 10 : 12} height={compact ? 10 : 12} aria-hidden="true">
            <path
              d="m5 13 4 4L19 7"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
        {label}
        {status.following && (
          <svg viewBox="0 0 24 24" width="10" height="10" aria-hidden="true">
            <path
              d="m6 9 6 6 6-6"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </button>
      {followerCount !== undefined && (
        <span className="follow-count" aria-label={`${count} followers`}>
          {count.toLocaleString("en-IN")}
        </span>
      )}
      {open && status.following && (
        <span className="follow-menu" role="menu">
          <span className="follow-menu-head">Notifications</span>
          <label className="follow-menu-item">
            <input
              type="checkbox"
              checked={status.inApp}
              disabled={busy}
              onChange={(event) => setChannel("inApp", event.target.checked)}
            />
            In-app
          </label>
          <label className="follow-menu-item">
            <input
              type="checkbox"
              checked={status.push}
              disabled={busy}
              onChange={(event) => setChannel("push", event.target.checked)}
            />
            Push
          </label>
          <button
            type="button"
            className="follow-menu-item follow-menu-danger"
            role="menuitem"
            disabled={busy}
            onClick={() => void unfollow()}
          >
            Unfollow
          </button>
        </span>
      )}
      {error && <span className="follow-error" role="status">{error}</span>}
    </span>
  );
}
