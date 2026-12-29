"use client";

import type { FootballVideo } from "@/lib/footballVideos";
import { competitionLabel } from "./CompetitionFilterBar";
import styles from "./HighlightCard.module.css";

function formatDate(value: string) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(date);
}

export default function HighlightCard({
  video,
  featured = false,
  onPlay,
}: {
  video: FootballVideo;
  featured?: boolean;
  onPlay: () => void;
}) {
  const title = video.title || video.videoTitle;
  const date = formatDate(video.date);
  const duration = video.duration?.trim();
  return (
    <article className={`${styles.card} ${featured ? styles.featured : ""}`}>
      <button type="button" className={styles.thumbnail}
        onClick={onPlay}
        aria-label={`${title}, ${video.competition || "Football"}, ${date}`}>
        {video.thumbnail
          ? /* eslint-disable-next-line @next/next/no-img-element */
            <img src={video.thumbnail} alt="" loading="lazy" />
          : <span className={styles.placeholder}>Football highlights</span>}
        <span className={styles.scrim} />
        <span className={styles.playBadge}>▶ {featured ? "PLAY HIGHLIGHTS" : "PLAY"}</span>
        {duration && <span className={styles.duration}>{duration}</span>}
      </button>
      <div className={styles.copy}>
        <span className={styles.competition}>{competitionLabel(video.competition || "Football")}</span>
        <h3>{title}</h3>
        {featured && video.summary && <p>{video.summary}</p>}
        <time dateTime={video.date}>{date}</time>
      </div>
    </article>
  );
}
