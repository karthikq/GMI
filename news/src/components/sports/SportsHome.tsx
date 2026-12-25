import type { SectionBundle } from "@/lib/queries";
import type { SportsExploreConfig } from "@/lib/layouts";
import Link from "next/link";
import type { Section } from "@/lib/api";
import type { WebStory } from "@/lib/webStories";
import type { SportsMatch } from "@/lib/sports/types";
import SectionRenderer from "@/components/editorial/SectionRenderer";
import ExploreSports from "./ExploreSports";
import SportsNav from "./SportsNav";

export default function SportsHome({
  bundle,
  sportsExplore,
  signedIn = false,
  savedSlugs,
  subsections = [],
  stories = [],
  matches = [],
  liveCounts = {},
  articleCounts = {},
  storyCounts = {},
  role,
}: {
  bundle?: SectionBundle | null;
  sportsExplore?: SportsExploreConfig;
  signedIn?: boolean;
  savedSlugs?: ReadonlySet<string>;
  subsections?: readonly Section[];
  stories?: readonly WebStory[];
  matches?: readonly SportsMatch[];
  liveCounts?: Readonly<Record<string, number>>;
  articleCounts?: Readonly<Record<string, number>>;
  storyCounts?: Readonly<Record<string, number>>;
  role?: string;
}) {
  return (
    <div className="sports-public-page">
      <header className="sports-page-head">
        <div>
          <p className="kicker">Good Morning Indian · Sports</p>
          <h1>Sports</h1>
          <p>Reporting, analysis and stories from across Indian and global sport.</p>
        </div>
        <div className="sports-page-actions" aria-label="Sports actions">
          <Link className="sports-header-action" href="/sports/match">Match Centre</Link>
          {["admin", "editor", "journalist"].includes(role ?? "") &&
            <Link className="sports-header-action primary" href="/admin/web-stories/new?desk=sports&returnTo=%2Fsports">Create Web Story</Link>}
        </div>
      </header>
      <SportsNav subsections={subsections} liveCounts={liveCounts} />

      {matches.length > 0 && (
        <section className="sports-live-section" aria-labelledby="sports-live-title">
          <div className="sports-section-heading">
            <h2 id="sports-live-title">Live &amp; Upcoming</h2>
            <Link href="/sports/match">View All Matches</Link>
          </div>
          <div className="sports-match-rail">
            {matches.slice(0, 8).map((match) => (
              <Link
                key={match.id}
                className="sports-editorial-match-card"
                href={`/sports/match/${encodeURIComponent(match.id)}?sport=${match.sport}`}
              >
                <div className="sports-editorial-match-meta">
                  <span>{match.competition.name}</span>
                  <span className={`sports-match-state ${match.state}`}>
                    {match.state === "live" && <i aria-hidden="true" />}
                    {match.statusText}
                  </span>
                </div>
                {match.teams.map((team, index) => (
                  <div className="sports-editorial-team" key={team.id}>
                    <span>{team.logo ? <img src={team.logo} alt={`${team.name} team logo`} loading="lazy" width="28" height="28" /> : null}{team.shortName || team.name}</span>
                    <b>{match.scores[index]?.runs !== undefined
                      ? `${match.scores[index].runs}/${match.scores[index].wickets ?? 0}${match.scores[index].overs !== undefined ? ` · ${match.scores[index].overs} ov` : ""}`
                      : match.scores[index]?.value || ""}</b>
                  </div>
                ))}
                {match.state === "upcoming" && <small>{new Date(match.scheduledAt).toLocaleString()}</small>}
                {match.venue && <small>{match.venue}</small>}
              </Link>
            ))}
          </div>
        </section>
      )}

      {stories.length > 0 && (
        <section className="sports-stories-section" aria-labelledby="sports-stories-title">
          <div className="sports-section-heading">
            <h2 id="sports-stories-title">Sports Web Stories</h2>
            <Link href="/web-stories?desk=sports">See All Stories</Link>
          </div>
          <div className="sports-story-rail">
            {stories.slice(0, 6).map((story) => (
              <Link key={story.id} className="sports-story-card" href={`/web-stories/${story.slug}`}>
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

      <ExploreSports
        config={sportsExplore}
        subsections={subsections}
        articleCounts={articleCounts}
        storyCounts={storyCounts}
      />

      {bundle ? (
        <SectionRenderer
          bundle={bundle}
          page={1}
          basePath="/sports"
          signedIn={signedIn}
          savedSlugs={savedSlugs}
        />
      ) : (
        <p className="sports-empty">Sports stories will appear here as they are published.</p>
      )}
    </div>
  );
}
