"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Section } from "@/lib/api";

// Desk-specific copy for the dropdown head. Unlisted desks fall back to the
// section's own name.
const DESK_MENU: Record<string, { heading: string; subtitle?: string; placeholder: string }> = {
  india: {
    heading: "Explore India",
    subtitle: "Browse news by state and union territory",
    placeholder: "Search states and territories…",
  },
  world: {
    heading: "Explore the World",
    subtitle: "Browse international news",
    placeholder: "Search countries and regions…",
  },
  entertainment: {
    heading: "Entertainment",
    placeholder: "Search categories…",
  },
  business: {
    heading: "Business Topics",
    placeholder: "Search topics…",
  },
  technology: {
    heading: "Technology Topics",
    placeholder: "Search topics…",
  },
  sports: {
    heading: "Explore Sports",
    placeholder: "Search sports…",
  },
};

const SHEET_WIDTH = "(max-width: 720px)";

// The reusable subsection dropdown used by every desk's secondary nav. Renders
// as a right-aligned grid panel on desktop and a bottom sheet on small screens.
// `items` are the subsections that overflowed the visible strip, already in
// display order; the search box only appears past ten items.
export default function SubsectionDropdown({
  section,
  items,
  activeSlug,
  onClose,
}: {
  section: Section;
  items: Section[];
  activeSlug?: string;
  onClose: (restoreFocus?: boolean) => void;
}) {
  const panelRef = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState("");

  const desk = DESK_MENU[section.slug] ?? {
    heading: `Explore ${section.name}`,
    placeholder: `Search ${section.name.toLowerCase()}…`,
  };

  // 1–6 → one column, 7–12 → two, 13+ → three (widths live in the stylesheet).
  const cols = items.length <= 6 ? 1 : items.length <= 12 ? 2 : 3;
  const showSearch = items.length > 10;
  const needle = filter.trim().toLowerCase();
  const filtered = needle
    ? items.filter((item) => item.name.toLowerCase().includes(needle))
    : items;

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const sheet = window.matchMedia(SHEET_WIDTH).matches;

    // Bring the current subsection into view; on desktop the search box takes
    // focus (on the sheet that would pop the keyboard over the panel itself).
    panel.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
    if (!sheet && showSearch) searchRef.current?.focus();

    // The sheet owns the page — lock body scroll until it closes.
    const previous = document.body.style.overflow;
    if (sheet) document.body.style.overflow = "hidden";
    return () => {
      if (sheet) document.body.style.overflow = previous;
    };
  }, [showSearch]);

  // Arrow keys move focus between grid links; Escape and selection close.
  const onGridKeyDown = (event: React.KeyboardEvent) => {
    const key = event.key;
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(key)) return;
    const panel = panelRef.current;
    if (!panel) return;
    const links = [...panel.querySelectorAll<HTMLAnchorElement>(".subnav-drop-grid a")];
    const index = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (index < 0) return;
    event.preventDefault();
    // Actual rendered column count — the sheet collapses to 2 or 1 via CSS.
    const grid = panel.querySelector<HTMLElement>(".subnav-drop-grid");
    const renderedCols = grid
      ? getComputedStyle(grid).gridTemplateColumns.split(" ").length
      : cols;
    const step =
      key === "ArrowRight" ? 1 : key === "ArrowLeft" ? -1 :
      key === "ArrowDown" ? renderedCols : key === "ArrowUp" ? -renderedCols :
      key === "Home" ? -index : links.length - 1 - index;
    links[Math.max(0, Math.min(links.length - 1, index + step))]?.focus();
  };

  return (
    <>
      {/* Desktop dropdowns sit inside the layout — the scrim only shows on the
          mobile sheet, where it also traps outside taps. */}
      <button
        type="button"
        className="subnav-sheet-scrim"
        aria-label="Close subsection menu"
        tabIndex={-1}
        onClick={() => onClose()}
      />
      <nav
        ref={panelRef}
        className="nav-more-panel subnav-drop"
        data-cols={cols}
        aria-label={desk.heading}
      >
        <div className="subnav-drop-head">
          <div className="subnav-drop-titles">
            <p className="subnav-drop-title">{desk.heading}</p>
            {desk.subtitle ? <p className="subnav-drop-sub">{desk.subtitle}</p> : null}
          </div>
          <button
            type="button"
            className="subnav-drop-close"
            aria-label="Close"
            onClick={() => onClose(true)}
          >
            <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
              <path
                d="m6 6 12 12M18 6 6 18"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        {showSearch && (
          <div className="subnav-drop-search">
            <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
              <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="m16.5 16.5 4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <input
              ref={searchRef}
              type="search"
              placeholder={desk.placeholder}
              aria-label="Search subsections"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            />
            {filter ? (
              <button
                type="button"
                className="subnav-drop-clear"
                aria-label="Clear search"
                onClick={() => {
                  setFilter("");
                  searchRef.current?.focus();
                }}
              >
                <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
                  <path
                    d="m6 6 12 12M18 6 6 18"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            ) : null}
          </div>
        )}

        <div className="subnav-drop-grid" onKeyDown={onGridKeyDown}>
          {filtered.map((sub) => {
            const current = sub.slug === activeSlug;
            return (
              <Link
                key={sub.slug}
                href={`/${section.slug}/${sub.slug}`}
                className="subnav-drop-link"
                aria-current={current ? "page" : undefined}
                onClick={() => onClose()}
              >
                {sub.name}
                {current ? (
                  <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
                    <path
                      d="M20 6 9 17l-5-5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                ) : null}
              </Link>
            );
          })}
          {needle && !filtered.length ? (
            <p className="subnav-drop-empty">No matches for “{filter.trim()}”.</p>
          ) : null}
        </div>
      </nav>
    </>
  );
}
