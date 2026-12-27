"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Section } from "@/lib/api";
import styles from "./SportsNav.module.css";

export default function SportsNav({
  active,
  subsections = [],
  liveCounts = {},
}: {
  subsections?: readonly Section[];
  active?: string;
  liveCounts?: Readonly<Record<string, number>>;
  enabledSports?: readonly string[];
}) {
  const popular = ["cricket", "football", "tennis", "badminton", "hockey", "kabaddi", "basketball", "motorsport", "formula-1"];
  const ordered = [
    ...popular.map((slug) => subsections.find((item) => item.slug === slug || (slug === "motorsport" && item.slug === "motorsports"))),
    ...subsections,
  ].filter((item, index, all): item is Section =>
    Boolean(item) && all.findIndex((candidate) => candidate?.slug === item?.slug) === index,
  );
  const primary = ordered.slice(0, 8);
  const remaining = ordered.filter((item) => !primary.includes(item));
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !moreRef.current?.contains(event.target)) {
        setMoreOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMoreOpen(false);
      toggleRef.current?.focus();
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [moreOpen]);

  return (
    <nav className={`${styles.nav} sports-nav`} aria-label="Sports">
      <div className={`${styles.scroll} sports-nav-scroll`}>
        <Link className={styles.link} href="/sports" aria-current={!active ? "page" : undefined}>Overview</Link>
        {primary.map((sport) => (
          <Link
            key={sport.slug}
            className={styles.link}
            href={`/sports/${sport.slug}`}
            aria-current={active === sport.slug ? "page" : undefined}
          >
            {sport.name}
            {(liveCounts[sport.slug] ?? 0) > 0 && <span className="sports-live-count">{liveCounts[sport.slug]}</span>}
          </Link>
        ))}
      </div>
      {remaining.length > 0 && (
        <div className={styles.more} ref={moreRef}>
          <button
            type="button"
            className={styles.moreSummary}
            ref={toggleRef}
            aria-expanded={moreOpen}
            aria-controls="sports-nav-more-menu"
            aria-current={remaining.some((sport) => sport.slug === active) ? "page" : undefined}
            onClick={() => setMoreOpen((open) => !open)}
          >
            More
            <svg className={styles.chevron} viewBox="0 0 14 14" aria-hidden="true">
              <path d="m3.5 5 3.5 3.5L10.5 5" />
            </svg>
          </button>
          {moreOpen && (
            <div className={styles.menu} id="sports-nav-more-menu">
              {remaining.map((sport) => (
                <Link
                  key={sport.slug}
                  className={styles.menuLink}
                  href={`/sports/${sport.slug}`}
                  aria-current={active === sport.slug ? "page" : undefined}
                  onClick={() => setMoreOpen(false)}
                >
                  {sport.name}
                  {(liveCounts[sport.slug] ?? 0) > 0 && <span className="sports-live-count">{liveCounts[sport.slug]}</span>}
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </nav>
  );
}
