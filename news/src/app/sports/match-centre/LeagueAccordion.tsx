"use client";

import type { HighlightlyMatchCard } from "@/lib/highlightlyMatches";
import { HIGHLIGHTLY_SPORTS } from "@/lib/sportsApi";
import FixtureCard from "./FixtureCard";
import styles from "./LeagueAccordion.module.css";

export type LeagueMatchGroup = {
  key: string;
  sport: HighlightlyMatchCard["sport"];
  competition: string;
  matches: HighlightlyMatchCard[];
};

export default function LeagueAccordion({
  group,
  expanded,
  onExpandedChange,
  selectedMatch,
  onSelectMatch,
}: {
  group: LeagueMatchGroup;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  selectedMatch: HighlightlyMatchCard | null;
  onSelectMatch: (match: HighlightlyMatchCard) => void;
}) {
  const headingId = `league-${group.key.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
  const sportLabel = HIGHLIGHTLY_SPORTS.find((sport) => sport.id === group.sport)?.label ?? group.sport;

  return (
    <section className={styles.group}>
      <button
        type="button"
        className={styles.heading}
        aria-expanded={expanded}
        aria-controls={`${headingId}-matches`}
        onClick={() => onExpandedChange(!expanded)}
      >
        <span className={styles.headingCopy}>
          <span className={styles.sport}>{sportLabel}</span>
          <span className={styles.competition}>{group.competition}</span>
        </span>
        <span className={styles.headingMeta}>
          <span>{group.matches.length} {group.matches.length === 1 ? "match" : "matches"}</span>
          <span className={`${styles.chevron} ${expanded ? styles.chevronOpen : ""}`} aria-hidden="true" />
        </span>
      </button>
      {expanded && (
        <div className={styles.matches} id={`${headingId}-matches`}>
          {group.matches.map((match) => (
            <FixtureCard
              key={`${match.sport}:${match.id}`}
              id={`match-${match.sport}-${encodeURIComponent(match.id)}`}
              match={match}
              selected={selectedMatch?.sport === match.sport && selectedMatch.id === match.id}
              onSelect={() => onSelectMatch(match)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
