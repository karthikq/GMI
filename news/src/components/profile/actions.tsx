"use client";

// Small interactive pieces for the profile dashboard: the avatar fallback,
// bookmark removal, the clear-history confirmation, the newsroom invite
// modal and the per-story overflow menu.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { clearReadingHistory, toggleSave } from "@/app/actions";
import AvatarImg from "@/components/AvatarImg";
import type { AvatarStyle } from "@/lib/generateAvatarSvg";
import InviteForm from "@/components/InviteForm";
import Modal from "@/components/Modal";

export function ProfileAvatar({
  src,
  name,
  avatarSeed,
  avatarStyle,
  initials,
  className,
}: {
  src?: string;
  name: string;
  avatarSeed?: string;
  avatarStyle?: AvatarStyle;
  initials: string;
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string>();
  if (avatarSeed) {
    return (
      <AvatarImg
        src={src}
        name={name}
        avatarSeed={avatarSeed}
        avatarStyle={avatarStyle}
        size={96}
        className={`${className ?? ""} user-avatar--square`}
        alt=""
      />
    );
  }
  if (!src || failedSrc === src) {
    return (
      <span className={className} aria-hidden="true">
        {initials}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className={className} onError={() => setFailedSrc(src)} />
  );
}

// Removes a bookmark, then refreshes the server components so the story
// leaves the Saved list immediately.
export function UnsaveButton({ slug, section }: { slug: string; section: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const timer = useRef<number | null>(null);
  const router = useRouter();

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  const remove = () => {
    if (pending) return;
    setError("");
    setPending(true);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      void toggleSave(slug, section).then((result) => {
        if ("error" in result) {
          setError(result.error);
          setPending(false);
          return;
        }
        router.refresh();
      }).catch(() => {
        setError("Couldn't update your saved stories. Try again.");
        setPending(false);
      });
    }, 5000);
  };

  const undo = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    setPending(false);
  };

  return (
    <div className="unsave-action">
      {pending ? (
        <span role="status">Story will be unsaved in 5 seconds. <button type="button" onClick={undo}>Undo</button></span>
      ) : (
        <button
          type="button"
          className="unsave-btn"
          onClick={remove}
          aria-label="Remove from saved stories"
        >
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
            <path
              d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2Z"
              fill="currentColor"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>
          Remove
        </button>
      )}
      {error && <span className="profile-admin-error" role="alert">{error}</span>}
    </div>
  );
}

export function ClearHistoryButton() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  const clear = async () => {
    setBusy(true);
    setError("");
    const result = await clearReadingHistory();
    setBusy(false);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setOpen(false);
    router.refresh();
  };

  return (
    <>
      <button type="button" className="button ghost small" onClick={() => setOpen(true)}>
        Clear history
      </button>
      {open &&
        createPortal(
          <Modal label="Clear reading history" onClose={() => setOpen(false)}>
            <div className="modal-confirm">
              <h2>Clear your reading history?</h2>
              <p>
                Every story will be removed from your reading history. Your saved stories and
                reading streak are not affected.
              </p>
              {error ? (
                <p className="form-note error" role="alert">
                  {error}
                </p>
              ) : null}
              <div className="modal-confirm-actions">
                <button
                  type="button"
                  className="button outline"
                  onClick={() => setOpen(false)}
                  disabled={busy}
                >
                  Cancel
                </button>
                <button type="button" className="button" onClick={clear} disabled={busy}>
                  {busy ? "Clearing…" : "Clear history"}
                </button>
              </div>
            </div>
          </Modal>,
          document.body,
        )}
    </>
  );
}

// Admin-only: opens the newsroom invitation form inside a modal.
export function InviteModalButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="newsroom-link" onClick={() => setOpen(true)}>
        Invite to newsroom
      </button>
      {open &&
        createPortal(
          <Modal label="Invite to the newsroom" onClose={() => setOpen(false)}>
            <div className="invite-modal">
              <h2>Invite to the newsroom</h2>
              <InviteForm />
              <Link href="/admin/invitations" className="more">
                Manage invitations →
              </Link>
            </div>
          </Modal>,
          document.body,
        )}
    </>
  );
}

// Per-story overflow menu on the Your stories tab.
export function StoryMenu({ slug, analytics }: { slug: string; analytics: boolean }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="story-menu" ref={root}>
      <button
        type="button"
        className="story-menu-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="More story actions"
        onClick={() => setOpen((value) => !value)}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <circle cx="5" cy="12" r="2" fill="currentColor" />
          <circle cx="12" cy="12" r="2" fill="currentColor" />
          <circle cx="19" cy="12" r="2" fill="currentColor" />
        </svg>
      </button>
      {open && (
        <div className="account-menu-panel story-menu-panel" role="menu">
          <Link
            href={`/article/${slug}`}
            className="account-menu-item"
            role="menuitem"
            onClick={() => setOpen(false)}
          >
            View story
          </Link>
          <Link
            href={`/article/${slug}/edit`}
            className="account-menu-item"
            role="menuitem"
            onClick={() => setOpen(false)}
          >
            Edit story
          </Link>
          {analytics && (
            <Link
              href="/analytics"
              className="account-menu-item"
              role="menuitem"
              onClick={() => setOpen(false)}
            >
              Article analytics
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
