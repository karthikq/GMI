"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FootballVideo } from "@/lib/footballVideos";
import styles from "./videos.module.css";

type ViewMode = "preview" | "football" | "archive";

function formatDate(value: string) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

function PlayIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.8v12.4L18 12 8 5.8Z" /></svg>;
}

function VideoCard({
  video,
  featured = false,
  onPlay,
}: {
  video: FootballVideo;
  featured?: boolean;
  onPlay: () => void;
}) {
  return (
    <article className={`${styles.card} ${featured ? styles.featuredCard : ""}`}>
      <button
        type="button"
        className={`${styles.thumbnail} ${featured ? styles.featuredThumbnail : ""}`}
        onClick={onPlay}
        aria-label={`Watch ${video.videoTitle || video.title}`}
      >
        {video.thumbnail
          ? /* eslint-disable-next-line @next/next/no-img-element */
            <img src={video.thumbnail} alt="" loading="lazy" />
          : <span className={styles.noThumbnail}>Football highlights</span>}
        <span className={styles.thumbnailShade} />
        <span className={styles.playButton}><PlayIcon /></span>
      </button>
      <div className={styles.cardCopy}>
        <span className={styles.competition}>{video.competition || "Football"}</span>
        <button type="button" className={styles.title} onClick={onPlay}>
          {video.title || video.videoTitle}
        </button>
        <time dateTime={video.date}>{formatDate(video.date)}</time>
      </div>
    </article>
  );
}

function VideoTheater({ video, onClose }: { video: FootballVideo; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={styles.theater}
      aria-label={`Video player: ${video.videoTitle || video.title}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.theaterContent}>
        <header className={styles.theaterHeader}>
          <div>
            <span>{video.competition || "Football highlights"}</span>
            <h2>{video.videoTitle || video.title}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close video">×</button>
        </header>
        {video.embedSrc ? (
          <div className={styles.player}>
            <iframe
              src={video.embedSrc}
              title={video.videoTitle || video.title}
              sandbox="allow-scripts allow-same-origin allow-presentation"
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
        ) : (
          <p className={styles.embedFallback}>
            This video is available on ScoreBat.{" "}
            {video.matchviewUrl && <a href={video.matchviewUrl} target="_blank" rel="noreferrer">Watch on ScoreBat ↗</a>}
          </p>
        )}
      </div>
    </dialog>
  );
}

export default function FootballVideosClient({
  videos,
  mode,
  totalVideos = videos.length,
}: {
  videos: FootballVideo[];
  mode: ViewMode;
  totalVideos?: number;
}) {
  const [competition, setCompetition] = useState("all");
  const [search, setSearch] = useState("");
  const [visibleCount, setVisibleCount] = useState(24);
  const [selectedVideo, setSelectedVideo] = useState<FootballVideo | null>(null);
  const competitions = useMemo(
    () => [...new Set(videos.map((video) => video.competition).filter(Boolean))]
      .sort((left, right) => left.localeCompare(right)),
    [videos],
  );
  const filteredVideos = videos.filter((video) => {
    const matchesCompetition = competition === "all" || video.competition === competition;
    const query = search.trim().toLowerCase();
    return matchesCompetition &&
      (!query || `${video.title} ${video.videoTitle} ${video.competition}`.toLowerCase().includes(query));
  });
  const visibleVideos = mode === "archive" ? filteredVideos.slice(0, visibleCount) : filteredVideos;

  if (mode === "preview") {
    const [featured, ...clips] = videos.slice(0, 6);
    return (
      <section className={styles.preview} aria-labelledby="football-highlights-title">
        <header className={styles.sectionHeading}>
          <div>
            <p className={styles.kicker}>Video highlights · Match replays</p>
            <h2 id="football-highlights-title">Latest Football Match Highlights &amp; Clips</h2>
          </div>
        </header>
        {featured ? (
          <>
            <VideoCard video={featured} featured onPlay={() => setSelectedVideo(featured)} />
            {clips.length > 0 && (
              <div className={styles.previewGrid}>
                {clips.map((video) => (
                  <VideoCard key={video.id} video={video} onPlay={() => setSelectedVideo(video)} />
                ))}
              </div>
            )}
          </>
        ) : (
          <p className={styles.emptyState}>Football highlights are unavailable right now. Please check back soon.</p>
        )}
        <Link className={styles.outlineCta} href="/sports/football">View All Football Highlights <span aria-hidden="true">→</span></Link>
        {selectedVideo && <VideoTheater video={selectedVideo} onClose={() => setSelectedVideo(null)} />}
      </section>
    );
  }

  return (
    <div className={styles.listing}>
      <nav className={styles.competitionFilters} aria-label="Filter by competition">
        <button
          type="button"
          className={competition === "all" ? styles.activeFilter : ""}
          aria-pressed={competition === "all"}
          onClick={() => {
            setCompetition("all");
            setVisibleCount(24);
          }}
        >All Competitions</button>
        {competitions.map((item) => (
          <button
            type="button"
            key={item}
            className={competition === item ? styles.activeFilter : ""}
            aria-pressed={competition === item}
            onClick={() => {
              setCompetition(item);
              setVisibleCount(24);
            }}
          >{item}</button>
        ))}
      </nav>
      {mode === "archive" && (
        <label className={styles.search}>
          <span className={styles.visuallyHidden}>Search football videos</span>
          <input
            type="search"
            value={search}
            placeholder="Search videos or competitions"
            onChange={(event) => {
              setSearch(event.target.value);
              setVisibleCount(24);
            }}
          />
        </label>
      )}
      {visibleVideos.length ? (
        <div className={styles.videoGrid}>
          {visibleVideos.map((video) => (
            <VideoCard key={video.id} video={video} onPlay={() => setSelectedVideo(video)} />
          ))}
        </div>
      ) : (
        <p className={styles.emptyState}>No football highlights match this filter.</p>
      )}
      {mode === "archive" && filteredVideos.length > visibleCount && (
        <button className={styles.loadMore} type="button" onClick={() => setVisibleCount((count) => count + 24)}>
          Load More
        </button>
      )}
      {mode === "football" && totalVideos > 24 && (
        <Link className={styles.outlineCta} href="/sports/football/videos">Browse All Videos <span aria-hidden="true">→</span></Link>
      )}
      {selectedVideo && <VideoTheater video={selectedVideo} onClose={() => setSelectedVideo(null)} />}
    </div>
  );
}
