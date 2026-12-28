"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import styles from "./FootballVideos.module.css";

type FootballVideo = {
  id: string;
  title: string;
  competition: string;
  date: string;
  thumbnail: string;
  matchviewUrl: string;
  videoTitle: string;
  embedSrc: string;
};

type FeedState = "loading" | "ready" | "error";

function isFootballVideo(value: unknown): value is FootballVideo {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return ["id", "title", "competition", "date", "thumbnail", "matchviewUrl", "videoTitle", "embedSrc"]
    .every((key) => typeof item[key] === "string");
}

function formatDate(value: string) {
  const date = new Date(value);
  if (!value || !Number.isFinite(date.getTime())) return value || "Date unavailable";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

function VideoThumbnail({
  item,
  onPlay,
  featured = false,
}: {
  item: FootballVideo;
  onPlay: () => void;
  featured?: boolean;
}) {
  return (
    <div className={`${styles.thumbnail} ${featured ? styles.thumbnailFeatured : ""}`}>
      {item.thumbnail
        ? /* eslint-disable-next-line @next/next/no-img-element */
          <img src={item.thumbnail} alt="" loading="lazy" />
        : <span className={styles.thumbnailFallback}>Football highlights</span>}
      <button
        className={styles.playButton}
        type="button"
        onClick={onPlay}
        aria-label={`Play ${item.videoTitle || item.title}`}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.8v12.4L18 12 8 5.8Z" /></svg>
      </button>
      <span className={styles.videoLabel}>{featured ? "FEATURED HIGHLIGHT" : "MATCH HIGHLIGHTS"}</span>
    </div>
  );
}

function VideoModal({ item, onClose }: { item: FootballVideo; onClose: () => void }) {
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
      className={styles.modal}
      aria-labelledby="football-video-modal-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.modalContent}>
        <header className={styles.modalHeader}>
          <div>
            <p>{item.competition || "Football highlights"}</p>
            <h2 id="football-video-modal-title">{item.videoTitle || item.title}</h2>
          </div>
          <button type="button" className={styles.closeButton} onClick={onClose} aria-label="Close video">×</button>
        </header>
        {item.embedSrc ? (
          <div className={styles.playerFrame}>
            <iframe
              src={item.embedSrc}
              title={item.videoTitle || item.title}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
        ) : (
          <div className={styles.embedFallback}>
            <p>This highlight is available on ScoreBat.</p>
            {item.matchviewUrl && (
              <a href={item.matchviewUrl} target="_blank" rel="noreferrer">
                Watch on ScoreBat <span aria-hidden="true">↗</span>
              </a>
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}

export default function FootballVideos() {
  const [items, setItems] = useState<FootballVideo[]>([]);
  const [feedState, setFeedState] = useState<FeedState>("loading");
  const [error, setError] = useState("");
  const [selectedCompetition, setSelectedCompetition] = useState("all");
  const [selectedVideo, setSelectedVideo] = useState<FootballVideo | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/sports/football-videos/highlights", {
      cache: "no-store",
      signal: controller.signal,
      headers: { accept: "application/json" },
    })
      .then(async (response) => {
        if (!response.headers.get("content-type")?.toLowerCase().includes("application/json")) {
          throw new Error("Football highlights returned an unexpected response.");
        }
        const payload = await response.json() as { items?: unknown; error?: string };
        if (!response.ok) throw new Error(payload.error || `Football highlights failed (${response.status}).`);
        if (!Array.isArray(payload.items)) throw new Error("Football highlights returned an invalid feed.");
        return payload.items.filter(isFootballVideo);
      })
      .then((videos) => {
        if (controller.signal.aborted) return;
        setItems(videos);
        setFeedState("ready");
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : "Football highlights could not be loaded.");
        setFeedState("error");
      });
    return () => controller.abort();
  }, [retry]);

  const competitions = useMemo(
    () => [...new Set(items.map((item) => item.competition).filter(Boolean))]
      .sort((left, right) => left.localeCompare(right)),
    [items],
  );
  const filteredItems = selectedCompetition === "all"
    ? items
    : items.filter((item) => item.competition === selectedCompetition);
  const featured = filteredItems[0];
  const clips = filteredItems.slice(1);

  return (
    <section className={styles.section} aria-labelledby="football-videos-title" aria-busy={feedState === "loading"}>
      <header className={styles.sectionHeader}>
        <div className={styles.headingCopy}>
          <p className={styles.kicker}>Video highlights · Match replays</p>
          <h2 id="football-videos-title">Latest Football Match Highlights &amp; Clips</h2>
        </div>
        <nav className={styles.filters} aria-label="Filter football highlights by competition">
          <button
            type="button"
            className={selectedCompetition === "all" ? styles.filterActive : ""}
            aria-pressed={selectedCompetition === "all"}
            onClick={() => setSelectedCompetition("all")}
          >
            All Competitions
          </button>
          {competitions.map((competition) => (
            <button
              type="button"
              key={competition}
              className={selectedCompetition === competition ? styles.filterActive : ""}
              aria-pressed={selectedCompetition === competition}
              onClick={() => setSelectedCompetition(competition)}
            >
              {competition}
            </button>
          ))}
        </nav>
      </header>

      {feedState === "loading" && (
        <div className={styles.loadingState} aria-label="Loading football highlights">
          <div className={`${styles.skeleton} ${styles.featuredSkeleton}`} />
          <div className={styles.skeletonGrid}>
            {Array.from({ length: 3 }, (_, index) => <div className={styles.skeleton} key={index} />)}
          </div>
        </div>
      )}
      {feedState === "error" && (
        <div className={styles.stateCard} role="alert">
          <h3>Highlights are unavailable</h3>
          <p>{error}</p>
          <button
            type="button"
            onClick={() => {
              setError("");
              setFeedState("loading");
              setRetry((current) => current + 1);
            }}
          >
            Try again
          </button>
        </div>
      )}
      {feedState === "ready" && !featured && (
        <div className={styles.stateCard}>
          <h3>No highlights for this competition yet</h3>
          <p>Choose another competition or check back when new match videos are available.</p>
        </div>
      )}
      {feedState === "ready" && featured && (
        <>
          <article className={styles.featuredCard}>
            <VideoThumbnail item={featured} featured onPlay={() => setSelectedVideo(featured)} />
            <div className={styles.featuredCopy}>
              <div className={styles.featuredMeta}>
                {featured.competition && <span className={styles.competitionBadge}>{featured.competition}</span>}
                <time dateTime={featured.date}>{formatDate(featured.date)}</time>
              </div>
              <h3>{featured.title}</h3>
              <p className={styles.featuredSubline}>
                {featured.videoTitle || "Match highlights and replays from around the world."}
              </p>
              <div className={styles.featuredActions}>
                <button type="button" className={styles.watchButton} onClick={() => setSelectedVideo(featured)}>
                  <span aria-hidden="true">▶</span> Watch Highlights
                </button>
                {featured.matchviewUrl && (
                  <a className={styles.matchCenterLink} href={featured.matchviewUrl} target="_blank" rel="noreferrer">
                    Match Center <span aria-hidden="true">↗</span>
                  </a>
                )}
              </div>
              <small className={styles.attribution}>Video feed by ScoreBat</small>
            </div>
          </article>

          {clips.length > 0 && (
            <div className={styles.videoGrid} aria-label="More football highlights">
              {clips.map((item) => (
                <article className={styles.videoCard} key={item.id}>
                  <VideoThumbnail item={item} onPlay={() => setSelectedVideo(item)} />
                  <div className={styles.videoCopy}>
                    {item.competition && <span className={styles.competitionBadge}>{item.competition}</span>}
                    <button type="button" className={styles.videoTitle} onClick={() => setSelectedVideo(item)}>
                      {item.videoTitle || item.title}
                    </button>
                    <time dateTime={item.date}>{formatDate(item.date)}</time>
                    <small className={styles.attribution}>ScoreBat Video Feed</small>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {selectedVideo && <VideoModal item={selectedVideo} onClose={() => setSelectedVideo(null)} />}
    </section>
  );
}
