"use client";

import { useEffect, useRef, useState } from "react";
import SearchBar from "@/components/search/SearchBar";

export default function HeaderSearch() {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (buttonRef.current?.contains(event.target) || panelRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="nav-search-toggle"
        aria-label={open ? "Close search" : "Open search"}
        aria-expanded={open}
        aria-controls={open ? "header-search-panel" : undefined}
        onClick={() => setOpen((current) => !current)}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="m16.5 16.5 4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
      {open && (
        <div
          ref={panelRef}
          id="header-search-panel"
          className="header-search-panel"
          role="region"
          aria-label="Site search"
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
