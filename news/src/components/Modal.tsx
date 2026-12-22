"use client";

import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

const subscribeToPortalRoot = () => () => {};
const getPortalRootSnapshot = () => document.body;
const getServerPortalRootSnapshot = () => null;

export default function Modal({
  children,
  label,
  onClose,
  size = "default",
  panelClassName = "",
}: {
  children: React.ReactNode;
  label: string;
  // Route modals close via router.back(); in-page modals pass their own onClose.
  onClose?: () => void;
  size?: "default" | "wide" | "gallery";
  panelClassName?: string;
}) {
  const router = useRouter();
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  const portalRoot = useSyncExternalStore(
    subscribeToPortalRoot,
    getPortalRootSnapshot,
    getServerPortalRootSnapshot,
  );
  const close = useCallback(
    () => (onCloseRef.current ? onCloseRef.current() : router.back()),
    [router],
  );

  useEffect(() => {
    if (!portalRoot) return;

    const previouslyFocused = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    closeRef.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };

    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
      previouslyFocused?.focus();
    };
  }, [close, portalRoot]);

  const trapTabKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab") return;
    const focusable = panelRef.current?.querySelectorAll<HTMLElement>(
      'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
    );
    if (!focusable?.length) {
      event.preventDefault();
      closeRef.current?.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const modal = (
    <div className="modal">
      <button
        type="button"
        className="modal-scrim"
        aria-label="Close"
        tabIndex={-1}
        onClick={close}
      />
      <div
        ref={panelRef}
        className={`modal-panel${size === "wide" ? " wide" : ""}${size === "gallery" ? " gallery" : ""}${panelClassName ? ` ${panelClassName}` : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onKeyDown={trapTabKey}
      >
        <button
          ref={closeRef}
          type="button"
          className="modal-close"
          aria-label="Close"
          onClick={close}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
        {children}
      </div>
    </div>
  );

  return portalRoot ? createPortal(modal, portalRoot) : modal;
}
