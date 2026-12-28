import type { Metadata } from "next";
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
        <p className={styles.kicker}>The archive · All competitions</p>
        <h1>Football Videos</h1>
        <p>Search match highlights and replays from our football video feed.</p>
      </header>
      <FootballVideosClient videos={videos} mode="archive" />
    </main>
  );
}
