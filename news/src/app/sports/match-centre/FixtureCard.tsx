"use client";

import Image from "next/image";
import { formatMatchTimeIST } from "@/lib/highlightlyMatches";
import type { HighlightlyMatchCard } from "@/lib/highlightlyMatches";
import styles from "./FixtureCard.module.css";

export default function FixtureCard({
  id,
  match,
  selected,
  onSelect,
}: {
  id?: string;
  match: HighlightlyMatchCard;
  selected: boolean;
  onSelect: () => void;
}) {
  const statusLabel = match.state === "live"
    ? `${match.status}${match.statusDetail ? ` · ${match.statusDetail}` : ""}`
    : match.state === "completed"
      ? match.status
      : `UPCOMING · ${formatMatchTimeIST(match.scheduledAt)}`;

  const renderTeam = (side: "home" | "away") => {
    const name = side === "home" ? match.homeName : match.awayName;
    const logo = side === "home" ? match.homeLogo : match.awayLogo;
    const score = side === "home" ? match.homeScore : match.awayScore;

    return (
      <div className={styles.teamRow} key={side}>
        <span className={styles.teamIdentity}>
          <span className={styles.crest}>
            {logo && <Image src={logo} alt="" width={24} height={24} unoptimized />}
          </span>
          <span className={styles.teamName}>{name}</span>
        </span>
        <strong className={styles.score}>{score || "—"}</strong>
      </div>
    );
  };

  return (
    <article id={id} className={`${styles.card} ${selected ? styles.selected : ""}`}>
      <button
        type="button"
        className={styles.selectMatch}
        aria-expanded={selected}
        aria-label={`View ${match.homeName} versus ${match.awayName} details`}
        onClick={onSelect}
      >
        <span className={styles.statusLine}>
          <span className={`${styles.status} ${styles[`status_${match.state}`]}`}>
            {match.state === "live" && <i aria-hidden="true" />}
            {statusLabel}
          </span>
          <span className={styles.matchTime}>{formatMatchTimeIST(match.scheduledAt)}</span>
        </span>
        <span className={styles.competition}>{match.competition}</span>
      </button>
      <div className={styles.teams}>
        {renderTeam("home")}
        {renderTeam("away")}
      </div>
      {match.statusDetail && match.state !== "live" && (
        <p className={styles.summary}>{match.statusDetail}</p>
      )}
    </article>
  );
}
