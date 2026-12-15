import Link from "next/link";
import {
  SPORTS_SUBSECTIONS,
} from "@/lib/sports/sections";

export default function SportsNav({
  active,
}: {
  enabledSports?: readonly string[];
  active?: string;
}) {
  return (
    <nav className="sports-nav" aria-label="Sports">
      <div className="sports-nav-scroll">
        <Link href="/sports" aria-current={!active ? "page" : undefined}>Overview</Link>
        {SPORTS_SUBSECTIONS.slice(0, 6).map((sport) => (
          <Link
            key={sport.slug}
            href={`/sports/${sport.slug}`}
            aria-current={active === sport.slug ? "page" : undefined}
          >
            {sport.name}
          </Link>
        ))}
      </div>
      <details className="sports-nav-more">
        <summary aria-current={SPORTS_SUBSECTIONS.slice(6).some((sport) => sport.slug === active) ? "page" : undefined}>
          More
        </summary>
        <div className="sports-nav-menu">
          {SPORTS_SUBSECTIONS.slice(6).map((sport) => (
            <Link
              key={sport.slug}
              href={`/sports/${sport.slug}`}
              aria-current={active === sport.slug ? "page" : undefined}
            >
              {sport.name}
            </Link>
          ))}
        </div>
      </details>
    </nav>
  );
}
