import Link from "next/link";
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
        <details className={`${styles.more} sports-nav-more`}>
          <summary
            className={styles.moreSummary}
            aria-current={remaining.some((sport) => sport.slug === active) ? "page" : undefined}
          >
            More
          </summary>
          <div className={`${styles.menu} sports-nav-menu`}>
            {remaining.map((sport) => (
              <Link
                key={sport.slug}
                className={styles.menuLink}
                href={`/sports/${sport.slug}`}
                aria-current={active === sport.slug ? "page" : undefined}
              >
                {sport.name}
                {(liveCounts[sport.slug] ?? 0) > 0 && <span className="sports-live-count">{liveCounts[sport.slug]}</span>}
              </Link>
            ))}
          </div>
        </details>
      )}
    </nav>
  );
}
