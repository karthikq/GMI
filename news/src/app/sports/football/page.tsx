import type { Metadata } from "next";
import FootballVideosClient from "./videos/FootballVideosClient";
import { getFootballVideos } from "@/lib/footballVideos";
import { pageMeta } from "@/lib/seo";
import styles from "./football.module.css";

export const metadata: Metadata = pageMeta({
  title: "Football Highlights",
  description: "Latest football match highlights, replays and clips.",
  path: "/sports/football",
});

export default async function FootballHighlightsPage() {
  const allVideos = await getFootballVideos().catch((error: unknown) => {
    console.error("[sports/football] Football highlights could not be loaded.", error);
    return [];
  });

  return (
    <main className={styles.page}>
      <header className={styles.heading}>
        <p className={styles.kicker}>Good Morning Indian · Football</p>
        <h1>Football Highlights</h1>
        <p>Matchday moments, goals and replays from competitions around the world.</p>
      </header>
      <FootballVideosClient
        videos={allVideos.slice(6, 24)}
        mode="football"
        totalVideos={allVideos.length}
      />
    </main>
  );
}
