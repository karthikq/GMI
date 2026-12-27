"use client";

import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { useState } from "react";
import type { SportsExploreConfig } from "@/lib/layouts";
import type { Section } from "@/lib/api";
import { SPORTS_SUBSECTIONS } from "@/lib/sports/sections";
import styles from "./ExploreSports.module.css";

const FEATURED_SPORTS = [
  { name: "Cricket", slug: "cricket" },
  { name: "Football", slug: "football" },
  { name: "Tennis", slug: "tennis" },
  { name: "Badminton", slug: "badminton" },
  { name: "Hockey", slug: "hockey" },
  { name: "Kabaddi", slug: "kabaddi" },
  { name: "Chess", slug: "chess" },
  { name: "Motorsport", slug: "motorsports" },
  { name: "Basketball", slug: "basketball" },
] as const;

function SportIllustration({ slug }: { slug: string }) {
  if (slug === "football") {
    return <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="38" /><path d="m60 38 21 15-8 25H47l-8-25 21-15Zm-21 15L23 47m58 6 16-6M47 78l-13 20m44-20 13 20" /></svg>;
  }
  if (slug === "tennis" || slug === "badminton") {
    return <svg viewBox="0 0 120 120" aria-hidden="true"><ellipse cx="47" cy="43" rx="24" ry="31" /><path d="M63 65 93 105M50 71l-6 15" /><circle cx="96" cy="48" r="8" /><path d={slug === "badminton" ? "m96 48 8-13m-8 13-13-5m13 5 9 12" : "M88 48h16"} /></svg>;
  }
  if (slug === "basketball") {
    return <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="58" cy="58" r="34" /><path d="M24 58h68M58 24v68M34 34c15 14 33 32 48 48M82 34C67 48 49 66 34 82" /></svg>;
  }
  if (slug === "motorsports") {
    return <svg viewBox="0 0 120 120" aria-hidden="true"><path d="M20 70a43 43 0 0 1 86-6H77L57 81H20v-11Z" /><path d="M77 64h29v16H82a18 18 0 0 1-18-18M44 71v20" /></svg>;
  }
  if (slug === "cricket") {
    return <svg viewBox="0 0 120 120" aria-hidden="true"><path d="m48 100 25-65 17 7-25 65-17-7Zm25-65 9-23 13 5-5 25" /><circle cx="20" cy="100" r="9" /><path d="M20 72v20M10 92h20" /></svg>;
  }
  if (slug === "hockey") {
    return <svg viewBox="0 0 120 120" aria-hidden="true"><path d="m34 22 44 55a18 18 0 0 0 27 3l-9-10a6 6 0 0 1-9-1L46 16" /><path d="m22 28 17-13M26 33l-7 6" /><ellipse cx="79" cy="101" rx="19" ry="5" /></svg>;
  }
  if (slug === "kabaddi") {
    return <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="58" cy="27" r="9" /><path d="m56 39-15 22 18 12-10 25m7-37 24 1 13 19m-39-8-20 19m37-29 17-15" /></svg>;
  }
  if (slug === "chess") {
    return <svg viewBox="0 0 120 120" aria-hidden="true"><path d="M37 99h48M43 90h36l-6-13H49l-6 13Zm8-21 3-12 14-7 12 7-7 15M54 49l-6-13 10-12 8 7 11-4 8 12-8 13" /><path d="m58 24 4-8 7 8" /></svg>;
  }
  return <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="38" /><path d="M60 22v76M22 60h76M33 33l54 54M87 33 33 87" /><circle cx="60" cy="60" r="8" /></svg>;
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
      className={`${styles.card} sports-explore-card`}
      href={`/sports/${slug}`}
      aria-label={`Explore ${name}: ${articleCount} articles${storyCount > 0 ? ` and ${storyCount} stories` : ""}`}
      style={{ "--sports-card-height": `${height}px` } as CSSProperties}
    >
      {!unavailable && image && (
        <Image
          src={image}
          alt=""
          fill
          sizes="(max-width: 600px) 100vw, (max-width: 900px) 50vw, 33vw"
          loading="lazy"
          onError={() => setUnavailable(true)}
          className={`${styles.image} sports-explore-image`}
        />
      )}
      <span className={`${styles.shade} sports-explore-shade`} aria-hidden="true" />
      <span className={`${styles.illustration} sports-explore-illustration`} aria-hidden="true">
        <SportIllustration slug={slug} />
      </span>
      <span className={`${styles.cardCopy} sports-explore-copy`}>
        <span className={`${styles.name} sports-explore-name`}>{name}</span>
        <span className={`${styles.cue} sports-explore-cue`}>
          Explore <span aria-hidden="true">→</span>
        </span>
      </span>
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
  const available = SPORTS_SUBSECTIONS.map((sport) => {
    const section = subsections.find((item) => item.slug === sport.slug);
    return {
      ...sport,
      name: section?.name ?? sport.name,
      blurb: section?.blurb ?? sport.blurb,
    };
  });
  const featured = FEATURED_SPORTS.map((sport) => {
    const section = available.find((item) => item.slug === sport.slug);
    return { ...sport, name: section?.name ?? sport.name };
  });
  const featuredSlugs: ReadonlySet<string> = new Set(
    FEATURED_SPORTS.map((sport) => sport.slug),
  );
  const order = config?.order ?? [];
  const remaining = available
    .filter((sport) => !featuredSlugs.has(sport.slug))
    .sort((a, b) => {
      const aOrder = order.indexOf(a.slug);
      const bOrder = order.indexOf(b.slug);
      return (aOrder < 0 ? Number.MAX_SAFE_INTEGER : aOrder) -
        (bOrder < 0 ? Number.MAX_SAFE_INTEGER : bOrder);
    });

  if (config?.visible === false) return null;

  return (
    <section
      id="sports-explore"
      className={`${styles.section} sports-explore`}
      aria-labelledby="sports-explore-title"
    >
      <div className={`${styles.heading} sports-explore-heading`}>
        <div>
          <p className="kicker">Discover</p>
          <h2 id="sports-explore-title">Explore Sports</h2>
        </div>
        <span>32 disciplines</span>
      </div>
      <div className={`${styles.grid} sports-explore-grid`}>
        {featured.map((sport) => (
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
      {expanded && (
        <nav className={`${styles.directory} sports-directory-tiles`} aria-label="All sports">
          {remaining.map((sport) => (
            <Link
              key={sport.slug}
              href={`/sports/${sport.slug}`}
              className={`${styles.directoryTile} sports-directory-tile`}
              title={sport.blurb}
            >
              <span>{sport.name}</span>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 12h14m-6-6 6 6-6 6" />
              </svg>
            </Link>
          ))}
        </nav>
      )}
      <button
        type="button"
        className={`${styles.toggle} sports-explore-toggle`}
        aria-expanded={expanded}
        onClick={() => setExpanded((value) => !value)}
      >
        {expanded ? "Show fewer sports" : "Explore all 32 sports"}
      </button>
    </section>
  );
}
