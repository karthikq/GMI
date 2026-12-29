import type { Metadata } from "next";
import Link from "next/link";
import { pageMeta } from "@/lib/seo";
import { getFootballVideos } from "@/lib/footballVideos";
import FootballVideosClient from "./FootballVideosClient";
import styles from "./videosPage.module.css";

export const metadata: Metadata = pageMeta({
  title: "All Football Videos",
  description: "Search and watch football match highlights and clips.",
  path: "/sports/football/videos",
});

export default async function AllFootballVideosPage() {
  const videos = await getFootballVideos().catch((error: unknown) => {
    console.error("[sports/football/videos] Football highlights could not be loaded.", error);
    return [];
  });

  return (
    <main className={styles.page}>
      <header className={styles.heading}>
        <div className={styles.headingCopy}>
          <p className={styles.kicker}>GOOD MORNING INDIAN · FOOTBALL</p>
          <h1>Football Highlights</h1>
          <p>Matchday moments, goals and replays from competitions around the world.</p>
        </div>
        <nav className={styles.subnav} aria-label="Football sections">
          <Link href="/latest">Latest News</Link>
          <Link href="/sports/football/live">Live Scores</Link>
          <Link href="/sports/football">Competitions</Link>
          <Link href="/sports/football/videos" aria-current="page">Video Archive</Link>
        </nav>
      </header>
      <FootballVideosClient videos={videos} mode="archive" />
    </main>
  );
}
