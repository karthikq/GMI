"use client";

import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { useState } from "react";
import type { SportsExploreConfig } from "@/lib/layouts";
import type { Section } from "@/lib/api";

function SportIllustration({ slug }: { slug: string }) {
  const icon = slug.includes("cricket") ? "bat"
    : slug.includes("football") ? "football"
      : slug.includes("tennis") || slug.includes("table-tennis") ? "racket"
        : slug.includes("basket") ? "basketball"
          : slug.includes("motors") ? "helmet"
            : "generic";
  if (icon === "football") return <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="38" fill="none" stroke="currentColor" strokeWidth="4"/><path d="m60 38 21 15-8 25H47l-8-25 21-15Zm-21 15L23 47m58 6 16-6M47 78l-13 20m44-20 13 20" fill="none" stroke="currentColor" strokeWidth="4"/></svg>;
  if (icon === "racket") return <svg viewBox="0 0 120 120" aria-hidden="true"><ellipse cx="47" cy="43" rx="24" ry="31" fill="none" stroke="currentColor" strokeWidth="5"/><path d="M63 65 93 105M50 71l-6 15" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round"/><circle cx="96" cy="48" r="9" fill="currentColor"/></svg>;
  if (icon === "basketball") return <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="58" cy="58" r="34" fill="none" stroke="currentColor" strokeWidth="5"/><path d="M24 58h68M58 24v68M34 34c15 14 33 32 48 48M82 34C67 48 49 66 34 82" fill="none" stroke="currentColor" strokeWidth="3"/><path d="M96 42v42h14" fill="none" stroke="currentColor" strokeWidth="6"/></svg>;
  if (icon === "helmet") return <svg viewBox="0 0 120 120" aria-hidden="true"><path d="M20 70a43 43 0 0 1 86-6H77l-20 17H20V70Z" fill="none" stroke="currentColor" strokeWidth="5"/><path d="M77 64h29v16H82a18 18 0 0 1-18-18M44 71v20" fill="none" stroke="currentColor" strokeWidth="5"/></svg>;
  if (icon === "bat") return <svg viewBox="0 0 120 120" aria-hidden="true"><path d="m48 100 25-65 17 7-25 65-17-7Zm25-65 9-23 13 5-5 25M70 44l18-8" fill="none" stroke="currentColor" strokeWidth="5"/><circle cx="20" cy="100" r="9" fill="currentColor"/><path d="M20 72v20M10 92h20" fill="none" stroke="currentColor" strokeWidth="4"/></svg>;
  return <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="38" fill="none" stroke="currentColor" strokeWidth="4"/><path d="M60 22v76M22 60h76M33 33l54 54M87 33 33 87" fill="none" stroke="currentColor" strokeWidth="2"/><circle cx="60" cy="60" r="8" fill="currentColor"/></svg>;
}

function SportsImageCard({
  name,
  slug,
  image,
  height,
  articleCount,
  storyCount,
}: {
  name: string;
  slug: string;
  image: string;
  height: number;
  articleCount: number;
  storyCount: number;
}) {
  const [unavailable, setUnavailable] = useState(false);
  return (
    <Link
      className="sports-explore-card"
      href={`/sports/${slug}`}
      aria-label={`Explore ${name}`}
      style={{ "--sports-card-height": `${height}px` } as CSSProperties}
    >
      {!unavailable && image ? (
        <Image
          src={image}
          alt=""
          fill
          sizes="(max-width: 680px) 50vw, (max-width: 1000px) 33vw, 33vw"
          loading="lazy"
          onError={() => setUnavailable(true)}
          className="sports-explore-image"
        />
      ) : <SportIllustration slug={slug} />}
      <span className="sports-explore-shade" aria-hidden="true" />
      <span className="sports-explore-name">{name}</span>
      <span className="sports-explore-count">{articleCount} articles{storyCount > 0 ? ` · ${storyCount} stories` : ""}</span>
      <svg className="sports-explore-arrow" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 12h14m-6-6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" />
      </svg>
    </Link>
  );
}

export default function ExploreSports({
  config,
  subsections = [],
  articleCounts = {},
  storyCounts = {},
}: {
  config?: SportsExploreConfig;
  subsections?: readonly Section[];
  articleCounts?: Readonly<Record<string, number>>;
  storyCounts?: Readonly<Record<string, number>>;
}) {
  const [expanded, setExpanded] = useState(false);
  const order = config?.order ?? subsections.map((item) => item.slug);
  const sports = order
    .map((slug) => subsections.find((item) => item.slug === slug))
    .filter((item): item is Section => Boolean(item));
  const enabled = sports.filter((item) => item.active !== false);
  const initiallyVisible = Math.min(
    Math.max(config?.initiallyVisible ?? 9, 1),
    enabled.length,
  );
  const cards = enabled.slice(0, initiallyVisible);
  const remaining = enabled.slice(initiallyVisible);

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
        <span>{enabled.length} subsections</span>
      </div>
      <div className="sports-explore-grid">
        {cards.map((sport) => (
          <SportsImageCard
            key={sport.slug}
            name={sport.name}
            slug={sport.slug}
            image={config?.backgroundImages[sport.slug] ?? `/sports/${sport.slug}.webp`}
            height={config?.cardHeight ?? 190}
            articleCount={articleCounts[sport.slug] ?? 0}
            storyCount={storyCounts[sport.slug] ?? 0}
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
              title={sport.blurb}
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
