"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import SearchBar from "@/components/search/SearchBar";

const CLOSE_ANIMATION_MS = 150;

export default function HeaderSearch() {
  const [open, setOpen] = useState(false);
  const [present, setPresent] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const openSearch = useCallback(() => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    setPresent(true);
    setOpen(true);
  }, []);

  const closeSearch = useCallback(() => {
    setOpen(false);
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      setPresent(false);
      closeTimerRef.current = null;
    }, CLOSE_ANIMATION_MS);
  }, []);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (buttonRef.current?.contains(event.target) || panelRef.current?.contains(event.target)) return;
      closeSearch();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeSearch();
        buttonRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [closeSearch, open]);

  useEffect(() => () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
  }, []);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="nav-search-toggle"
        aria-label={open ? "Close search" : "Open search"}
        aria-expanded={open}
        aria-controls={present ? "header-search-panel" : undefined}
        onClick={() => open ? closeSearch() : openSearch()}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="m16.5 16.5 4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
      {present && (
        <div
          ref={panelRef}
          id="header-search-panel"
          className={`header-search-panel${open ? "" : " is-closing"}`}
          role="region"
          aria-label="Site search"
          aria-hidden={!open}
          inert={!open}
        >
          <SearchBar
            initialQ=""
            tab="all"
            trending={[]}
            desks={[]}
            autoFocus
            idPrefix="header-srch"
          />
        </div>
      )}
    </>
  );
}
