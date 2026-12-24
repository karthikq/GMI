"use client";

import { useState } from "react";
import Link from "next/link";
import styles from "./TopicPage.module.css";

type TopicFilterBarProps = {
  slug: string;
  storyCount: number;
  updatedDate: string;
  currentSort: "latest" | "most-read";
  relatedTags: { name: string; count: number }[];
};

function topicPath(name: string) {
  return `/topic/${name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}`;
}

export default function TopicFilterBar({
  slug,
  storyCount,
  updatedDate,
  currentSort,
  relatedTags,
}: TopicFilterBarProps) {
  const [following, setFollowing] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");

  async function copyTopicLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/topic/${slug}`);
      setCopyStatus("Topic link copied.");
    } catch {
      setCopyStatus("Could not copy the topic link. Please copy it from your browser.");
    }
  }

  return (
    <div className={styles.toolbar}>
      <div className={styles.topicActions}>
        <p className={styles.storyMeta}>
          {storyCount} {storyCount === 1 ? "story" : "stories"} · Updated {updatedDate}
        </p>
        <div className={styles.actionButtons}>
          <button
            type="button"
            className={`${styles.followButton}${following ? ` ${styles.following}` : ""}`}
            aria-pressed={following}
            onClick={() => setFollowing((value) => !value)}
          >
            {following ? "Following" : "Follow"}
          </button>
          <button type="button" className={styles.rssButton} onClick={copyTopicLink}>
            RSS
          </button>
        </div>
        <span className={styles.copyStatus} aria-live="polite">
          {copyStatus}
        </span>
      </div>
      <div className={styles.filterStrip}>
        <div className={styles.relatedTags} aria-label="Related topics">
          {relatedTags.map((tag) => (
            <Link key={tag.name} className={styles.tagChip} href={topicPath(tag.name)}>
              {tag.name}
            </Link>
          ))}
          <Link className={styles.allTopics} href="/archive">
            All topics →
          </Link>
        </div>
        <nav className={styles.sortTabs} aria-label="Sort topic stories">
          <Link
            className={`${styles.sortTab}${currentSort === "latest" ? ` ${styles.activeSort}` : ""}`}
            href={`/topic/${slug}`}
            aria-current={currentSort === "latest" ? "page" : undefined}
          >
            Latest
          </Link>
          <Link
            className={`${styles.sortTab}${currentSort === "most-read" ? ` ${styles.activeSort}` : ""}`}
            href={`/topic/${slug}?sort=most-read`}
            aria-current={currentSort === "most-read" ? "page" : undefined}
          >
            Most Read
          </Link>
        </nav>
      </div>
    </div>
  );
}
