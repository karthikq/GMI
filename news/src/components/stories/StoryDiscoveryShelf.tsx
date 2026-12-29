"use client";

import { useState } from "react";
import StoryReader from "./StoryReader";
import type { Story } from "./types";
import styles from "./StoryDiscoveryShelf.module.css";

const desks = ["LIVE", "Politics", "Culture", "Sports", "Food", "Tech"];

export const mockStories: Story[] = [
  {
    id: "morning-varanasi",
    slug: "morning-in-varanasi",
    title: "Morning in Varanasi",
    category: "Culture",
    desk: "Culture",
    age: "3h ago",
    isLive: true,
    coverImage: "https://images.unsplash.com/photo-1561361513-2d000a50f0dc?auto=format&fit=crop&w=900&q=85",
    slides: [
      { id: "v1", type: "content", duration: 5, headline: "Morning in Varanasi", subheadline: "At first light, the ghats begin to stir.", image: "https://images.unsplash.com/photo-1561361513-2d000a50f0dc?auto=format&fit=crop&w=900&q=85" },
      { id: "v2", type: "content", duration: 5, headline: "A river before sunrise", subheadline: "Boats, bells and prayers move together along the Ganges.", image: "https://images.unsplash.com/photo-1548013146-72479768bada?auto=format&fit=crop&w=900&q=85" },
    ],
  },
  {
    id: "chai-revolution",
    slug: "the-morning-chai-revolution",
    title: "The Morning Chai Revolution",
    category: "Food",
    desk: "Food",
    age: "5h ago",
    coverImage: "https://images.unsplash.com/photo-1544787219-7f47ccb76574?auto=format&fit=crop&w=900&q=85",
    slides: [
      { id: "c1", type: "content", duration: 5, headline: "The Morning Chai Revolution", subheadline: "Small tea stalls are redefining India's first cup.", image: "https://images.unsplash.com/photo-1544787219-7f47ccb76574?auto=format&fit=crop&w=900&q=85" },
    ],
  },
  {
    id: "festival-lights",
    slug: "festival-of-lights",
    title: "Festival of Lights",
    category: "Culture",
    desk: "Culture",
    age: "1d ago",
    coverImage: "https://images.unsplash.com/photo-1605649487212-47bdab064df7?auto=format&fit=crop&w=900&q=85",
    slides: [
      { id: "f1", type: "content", duration: 5, headline: "Festival of Lights", subheadline: "Across India, homes glow with hope and remembrance.", image: "https://images.unsplash.com/photo-1605649487212-47bdab064df7?auto=format&fit=crop&w=900&q=85" },
    ],
  },
  {
    id: "street-politics",
    slug: "india-on-the-street",
    title: "India on the Street",
    category: "Politics",
    desk: "Politics",
    age: "2h ago",
    coverImage: "https://images.unsplash.com/photo-1529107386315-e1a2ed48a620?auto=format&fit=crop&w=900&q=85",
    slides: [
      { id: "p1", type: "content", duration: 5, headline: "India on the Street", subheadline: "The voices shaping the week's biggest debate.", image: "https://images.unsplash.com/photo-1529107386315-e1a2ed48a620?auto=format&fit=crop&w=900&q=85" },
    ],
  },
];

export default function StoryDiscoveryShelf({ stories = mockStories }: { stories?: Story[] }) {
  const [activeDesk, setActiveDesk] = useState("LIVE");
  const [readerStory, setReaderStory] = useState<Story | null>(null);
  const visibleStories = activeDesk === "LIVE" ? stories : stories.filter((story) => story.desk === activeDesk);

  return (
    <section className={styles.shelf} aria-labelledby="story-shelf-title">
      <div className={styles.headingRow}>
        <div>
          <p className={styles.kicker}>Good Morning Indian</p>
          <h2 id="story-shelf-title">Stories for your morning</h2>
        </div>
        <span className={styles.edition}>Today’s edition</span>
      </div>
      <div className={styles.deskRail} aria-label="Story desks">
        {desks.map((desk) => (
          <button key={desk} type="button" className={`${styles.desk} ${activeDesk === desk ? styles.activeDesk : ""}`}
            onClick={() => setActiveDesk(desk)} aria-pressed={activeDesk === desk}>
            <span className={styles.deskCircle}>{desk === "LIVE" ? "●" : desk.slice(0, 1)}</span>
            <span>{desk}</span>
          </button>
        ))}
      </div>
      <div className={styles.storyRail}>
        {visibleStories.map((story) => (
          <button key={story.id} type="button" className={styles.storyCard} onClick={() => setReaderStory(story)}
            aria-label={`Open ${story.title}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={story.coverImage} alt="" />
            <span className={styles.scrim} />
            <span className={`${styles.badge} ${story.isLive ? styles.liveBadge : ""}`}>{story.isLive ? "LIVE" : story.category}</span>
            <span className={styles.cardCopy}>
              <strong>{story.title}</strong>
              <small>{story.slides.length} Slide{story.slides.length === 1 ? "" : "s"}</small>
            </span>
          </button>
        ))}
        {!visibleStories.length && <p className={styles.empty}>No stories in this desk yet.</p>}
      </div>
      {readerStory && <StoryReader story={readerStory} onClose={() => setReaderStory(null)} />}
    </section>
  );
}
