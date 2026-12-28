import type { SectionBundle } from "@/lib/queries";
import type { SportsExploreConfig } from "@/lib/layouts";
import Link from "next/link";
import type { Section } from "@/lib/api";
import type { WebStory } from "@/lib/webStories";
import SectionRenderer from "@/components/editorial/SectionRenderer";
import ExploreSports from "./ExploreSports";
import FootballVideos from "@/components/FootballVideos";
import MatchCentreSection from "./MatchCentreSection";
import SportsNav from "./SportsNav";
import styles from "./SportsHome.module.css";

export default function SportsHome({
  bundle,
  sportsExplore,
  signedIn = false,
  savedSlugs,
  subsections = [],
  stories = [],
  liveCounts = {},
  articleCounts = {},
  storyCounts = {},
  activeSport = "overview",
  role,
}: {
  bundle?: SectionBundle | null;
  sportsExplore?: SportsExploreConfig;
  signedIn?: boolean;
  savedSlugs?: ReadonlySet<string>;
  subsections?: readonly Section[];
  stories?: readonly WebStory[];
  liveCounts?: Readonly<Record<string, number>>;
  articleCounts?: Readonly<Record<string, number>>;
  storyCounts?: Readonly<Record<string, number>>;
  activeSport?: string;
  role?: string;
}) {
  const hasPublishedArticles = Boolean(
    bundle?.feed?.total ||
    bundle?.blocks.some(({ articles, subsections: nested }) =>
      articles.length > 0 ||
      (nested ?? []).some((subsection) => subsection.articles.length > 0),
    ),
  );

  return (
    <div className={`${styles.page} sports-public-page`}>
      <header className={`${styles.header} sports-page-head`}>
        <div className={styles.headerCopy}>
          <p className="kicker">Good Morning Indian · Sports</p>
          <h1>Sports</h1>
          <p>Reporting, analysis and stories from across Indian and global sport.</p>
        </div>
        <div className={`${styles.actions} sports-page-actions`} aria-label="Sports actions">
          <Link className={`${styles.action} sports-header-action`} href="/sports/match-centre">
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M3 5.5h14M3 10h14M3 14.5h14M6 3v5M14 8v5M9 12v5" />
            </svg>
            Match Centre
          </Link>
          {["admin", "editor", "journalist"].includes(role ?? "") &&
            <Link
              className={`${styles.action} ${styles.primaryAction} sports-header-action primary`}
              href="/admin/web-stories/new?desk=sports&returnTo=%2Fsports"
            >
              Create Web Story
            </Link>}
        </div>
      </header>
      <FootballVideos />
      <SportsNav subsections={subsections} liveCounts={liveCounts} />

      <MatchCentreSection activeSport={activeSport} />
      <ExploreSports
        config={sportsExplore}
        subsections={subsections}
        articleCounts={articleCounts}
        storyCounts={storyCounts}
      />

      {stories.length > 0 && (
        <section className={`${styles.railSection} sports-stories-section`} aria-labelledby="sports-stories-title">
          <div className={`${styles.sectionHeading} sports-section-heading`}>
            <h2 id="sports-stories-title">Sports Web Stories</h2>
            <Link href="/web-stories?desk=sports">See All Stories</Link>
          </div>
          <div className={`${styles.storyRail} sports-story-rail`}>
            {stories.slice(0, 6).map((story) => (
              <Link key={story.id} className={`${styles.storyCard} sports-story-card`} href={`/web-stories/${story.slug}/view`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={story.posters.portrait}
                  alt={story.title}
                  width="1080"
                  height="1920"
                  loading="lazy"
                />
                <span className="sports-story-overlay" />
                <span className="sports-story-copy">
                  <small>{story.subsectionId ? "Sports" : "Sports"}</small>
                  <strong>{story.title}</strong>
                  <small>{story.slides.length} slides</small>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {hasPublishedArticles && bundle ? (
        <SectionRenderer
          bundle={bundle}
          page={1}
          basePath="/sports"
          signedIn={signedIn}
          savedSlugs={savedSlugs}
        />
      ) : (
        <>
          <section className={`${styles.emptyState} sports-empty-state`} aria-labelledby="sports-empty-title">
            <svg className={styles.emptyIcon} viewBox="0 0 48 48" aria-hidden="true">
              <path d="M10 7.5h22a4 4 0 0 1 4 4v29H14a4 4 0 0 1-4-4v-29Z" />
              <path d="M14 12h18M14 19h18M14 26h12M14 33h9M36 17h4v23h-4" />
            </svg>
            <h2 id="sports-empty-title">No stories yet</h2>
            <p>Nothing has been published under Sports News so far. Be the first to publish or explore active disciplines.</p>
            <div className={styles.emptyActions}>
              <Link className={styles.outlineButton} href="#sports-explore">Explore all 32 sports</Link>
              <Link className={styles.writeButton} href="/write">Write a Story</Link>
            </div>
          </section>
          <a className={styles.backToTop} href="#top">Back to top ↑</a>
        </>
      )}
    </div>
  );
}
