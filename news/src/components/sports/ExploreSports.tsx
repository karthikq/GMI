"use client";

import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { useState } from "react";
import type { SportsExploreConfig } from "@/lib/layouts";
import {
  SPORTS_SUBSECTIONS,
  SPORTS_SUBSECTION_DESCRIPTIONS,
  type SportsSubsectionName,
} from "@/lib/sports/sections";

function SportsImageCard({
  name,
  slug,
  image,
  height,
}: {
  name: SportsSubsectionName;
  slug: string;
  image: string;
  height: number;
}) {
  const [unavailable, setUnavailable] = useState(false);
  return (
    <Link
      className="sports-explore-card"
      href={`/sports/${slug}`}
      aria-label={`Explore ${name}`}
      style={{ "--sports-card-height": `${height}px` } as CSSProperties}
    >
      {!unavailable && (
        <Image
          src={image}
          alt=""
          fill
          sizes="(max-width: 680px) 50vw, (max-width: 1000px) 33vw, 33vw"
          loading="lazy"
          onError={() => setUnavailable(true)}
          className="sports-explore-image"
        />
      )}
      <span className="sports-explore-shade" aria-hidden="true" />
      <span className="sports-explore-name">{name}</span>
      <svg className="sports-explore-arrow" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 12h14m-6-6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" />
      </svg>
    </Link>
  );
}

export default function ExploreSports({
  config,
}: {
  config?: SportsExploreConfig;
}) {
  const [expanded, setExpanded] = useState(false);
  const order = config?.order ?? SPORTS_SUBSECTIONS.map((item) => item.slug);
  const sports = order
    .map((slug) => SPORTS_SUBSECTIONS.find((item) => item.slug === slug))
    .filter((item): item is (typeof SPORTS_SUBSECTIONS)[number] => Boolean(item));
  const initiallyVisible = Math.min(
    Math.max(config?.initiallyVisible ?? 9, 1),
    sports.length,
  );
  const cards = sports.slice(0, initiallyVisible);
  const remaining = sports.slice(initiallyVisible);

  if (config?.visible === false) return null;

  return (
    <section
      className={`sports-explore sports-explore-columns-${config?.columns ?? 3}`}
      style={{ "--sports-card-height": `${config?.cardHeight ?? 190}px` } as CSSProperties}
      aria-labelledby="sports-explore-title"
    >
      <div className="sports-explore-heading">
        <div>
          <p className="kicker">Discover</p>
          <h2 id="sports-explore-title">Explore Sports</h2>
        </div>
        <span>{sports.length} subsections</span>
      </div>
      <div className="sports-explore-grid">
        {cards.map((sport) => (
          <SportsImageCard
            key={sport.slug}
            name={sport.name}
            slug={sport.slug}
            image={config?.backgroundImages[sport.slug] ?? `/sports/${sport.slug}.webp`}
            height={config?.cardHeight ?? 190}
          />
        ))}
      </div>
      {expanded && remaining.length > 0 && (
        <nav className="sports-directory-tiles" aria-label="All sports subsections">
          {remaining.map((sport) => (
            <Link
              key={sport.slug}
              href={`/sports/${sport.slug}`}
              className="sports-directory-tile"
              title={SPORTS_SUBSECTION_DESCRIPTIONS[sport.name]}
            >
              <span>{sport.name}</span>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12h14m-6-6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" />
              </svg>
            </Link>
          ))}
        </nav>
      )}
      {config?.showAllButton !== false && remaining.length > 0 && (
        <button
          type="button"
          className="sports-explore-toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "Show fewer sports" : `Explore all ${sports.length} sports`}
        </button>
      )}
    </section>
  );
}
