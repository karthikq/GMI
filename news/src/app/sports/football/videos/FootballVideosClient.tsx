"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FootballVideo } from "@/lib/footballVideos";
import CompetitionFilterBar from "./CompetitionFilterBar";
import HighlightCard from "./HighlightCard";
import styles from "./videos.module.css";

type ViewMode = "preview" | "football" | "archive";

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
  const carouselRef = useRef<HTMLDivElement>(null);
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
  const scrollCarousel = (direction: -1 | 1) => {
    const carousel = carouselRef.current;
    if (!carousel) return;
    carousel.scrollBy({ left: direction * carousel.clientWidth * 0.8, behavior: "smooth" });
  };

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
            <HighlightCard video={featured} featured onPlay={() => setSelectedVideo(featured)} />
            {clips.length > 0 && (
              <div className={styles.previewGrid}>
                {clips.map((video) => (
                    <HighlightCard key={video.id} video={video} onPlay={() => setSelectedVideo(video)} />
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
      <CompetitionFilterBar
        competitions={competitions}
        value={competition}
        onChange={(value) => { setCompetition(value); setVisibleCount(24); }}
      />
      <div className={styles.utilityStrip}>
        Showing {filteredVideos.length} highlights · Updated {new Intl.DateTimeFormat("en-IN", {
          day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
        }).format(new Date())}
      </div>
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
        mode === "football" ? (
          <>
            <div className={styles.carouselControls} aria-label="Football highlights carousel controls">
              <button type="button" aria-label="Previous football highlights" onClick={() => scrollCarousel(-1)}>←</button>
              <button type="button" aria-label="Next football highlights" onClick={() => scrollCarousel(1)}>→</button>
            </div>
            <div ref={carouselRef} className={styles.videoCarousel} role="region" aria-label="All football highlights" tabIndex={0}>
              {visibleVideos.map((video) => (
                <HighlightCard key={video.id} video={video} onPlay={() => setSelectedVideo(video)} />
              ))}
            </div>
          </>
        ) : (
          <div className={styles.videoGrid}>
            {visibleVideos.map((video) => (
              <HighlightCard key={video.id} video={video} onPlay={() => setSelectedVideo(video)} />
            ))}
          </div>
        )
      ) : (
        <div className={styles.emptyState}>
          <p>No football highlights match this competition.</p>
          <button type="button" onClick={() => setCompetition("all")}>Reset Filter</button>
        </div>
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
