import Image from "next/image";
import Link from "next/link";
import type { Article } from "@/lib/api";
import { ArticleImage } from "@/components/ArticleCard";
import { formatTeamScore } from "@/lib/sports/format";
import type { SportsHomepageSections, SportsMatch } from "@/lib/sports/types";
import type { FootballVideo } from "@/lib/footballVideos";
import FootballVideosClient from "@/app/sports/football/videos/FootballVideosClient";
import styles from "@/app/sports/sports.module.css";

const EXPLORE_SPORTS = [
  { name: "Cricket", slug: "cricket", mark: "CR" },
  { name: "Football", slug: "football", mark: "FB" },
  { name: "Tennis", slug: "tennis", mark: "TN" },
  { name: "Badminton", slug: "badminton", mark: "BD" },
  { name: "Kabaddi", slug: "kabaddi", mark: "KB" },
  { name: "Athletics", slug: "athletics", mark: "AT" },
  { name: "Motorsports", slug: "motorsports", mark: "MS" },
  { name: "Basketball", slug: "basketball", mark: "BK" },
  { name: "Boxing", slug: "boxing", mark: "BX" },
] as const;

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

function LiveMatchCard({ match }: { match: SportsMatch }) {
  const isLive = match.state === "live";
  return (
    <Link
      className={styles.liveCard}
      href={`/sports/match/${encodeURIComponent(match.id)}?sport=${match.sport}`}
    >
      <div className={styles.liveMeta}>
        <span>{match.competition.name}</span>
        <b className={isLive ? styles.liveBadge : styles.upcomingBadge}>
          {isLive ? match.minute ? `${match.minute}′` : match.statusText : "UPCOMING"}
        </b>
      </div>
      {match.teams.map((team, index) => (
        <div className={styles.liveTeam} key={team.id}>
          <span className={styles.teamIdentity}>
            {team.logo
              ? <Image src={team.logo} alt="" width={24} height={24} unoptimized />
              : <span className={styles.teamInitials} aria-hidden="true">{initials(team.shortName || team.name)}</span>}
            <strong>{team.shortName || team.name}</strong>
          </span>
          <b className={styles.liveScore}>{isLive ? formatTeamScore(match, index) : "—"}</b>
        </div>
      ))}
      <small>{isLive ? match.statusText : new Date(match.scheduledAt).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      }) + " IST"}</small>
    </Link>
  );
}

function LatestSportsStories({ articles }: { articles: Article[] }) {
  return (
    <section className={styles.section} aria-labelledby="latest-sports-stories-title">
      <header className={styles.sectionHeading}>
        <div>
          <p className={styles.kicker}>Reporting · Analysis · Features</p>
          <h2 id="latest-sports-stories-title">Latest Sports Stories</h2>
        </div>
      </header>
      {articles.length ? (
        <div className={styles.articleGrid}>
          {articles.slice(0, 3).map((article) => (
            <article className={styles.articleCard} key={article.slug}>
              <Link className={styles.articleMedia} href={`/article/${article.slug}`} tabIndex={-1} aria-hidden="true">
                {article.image && <ArticleImage article={article} alt="" sizes="(max-width: 700px) 100vw, 33vw" />}
              </Link>
              <div className={styles.articleCopy}>
                <span>{article.subsectionName || article.sectionName}</span>
                <h3><Link href={`/article/${article.slug}`}>{article.title}</Link></h3>
                {article.dek && <p>{article.dek}</p>}
                <small>{article.ago}</small>
              </div>
            </article>
          ))}
        </div>
      ) : <p className={styles.emptyStories}>No recent sports stories are available right now.</p>}
    </section>
  );
}

export default function SportsHome({
  videos,
  liveMatches,
  articles,
  role,
  homepageSections,
}: {
  videos: FootballVideo[];
  liveMatches: SportsMatch[];
  articles: Article[];
  role?: string;
  homepageSections: SportsHomepageSections;
}) {
  const live = liveMatches.filter((match) => match.state === "live").slice(0, 6);
  const upcoming = liveMatches.filter((match) => match.state === "upcoming").slice(0, 6);
  const matchesToShow = live.length ? live : upcoming;

  return (
    <main className={styles.page}>
      <header className={styles.masthead}>
        <div className={styles.mastheadCopy}>
          <p className={styles.kicker}>Good Morning Indian · Sports</p>
          <h1>Sports</h1>
          <p>Reporting, analysis and stories from across Indian and global sport.</p>
        </div>
        <nav className={styles.mastheadActions} aria-label="Sports actions">
          <Link href="/sports/match-centre">Match Centre <span aria-hidden="true">→</span></Link>
          {["admin", "editor", "journalist"].includes(role ?? "") && (
            <Link href="/admin/web-stories/new?desk=sports&returnTo=%2Fsports">Create Web Story</Link>
          )}
        </nav>
      </header>
      {homepageSections.showOnFieldToday && <section className={styles.section} aria-labelledby="on-field-title">
        <header className={styles.sectionHeading}>
          <div>
            <p className={styles.kicker}>Scores · Fixtures · Results</p>
            <h2 id="on-field-title">On the Field Today</h2>
          </div>
          <Link href="/sports/match-centre">Full Match Centre <span aria-hidden="true">→</span></Link>
        </header>
        {matchesToShow.length ? (
          <div className={styles.liveRail}>
            {matchesToShow.map((match) => <LiveMatchCard key={`${match.sport}:${match.id}`} match={match} />)}
          </div>
        ) : (
          <div className={styles.upcomingEmpty}>
            <span className={styles.emptyBall} aria-hidden="true">●</span>
            <div>
              <strong>Upcoming Matches</strong>
              <p>No live or upcoming fixtures are listed right now.</p>
            </div>
            <Link href="/sports/fixtures">Browse fixtures <span aria-hidden="true">→</span></Link>
          </div>
        )}
      </section>}

      {homepageSections.showFootballHighlights && <FootballVideosClient videos={videos.slice(0, 6)} mode="preview" />}
      <LatestSportsStories articles={articles} />

      <section className={styles.section} aria-labelledby="explore-sports-title">
        <header className={styles.sectionHeading}>
          <div>
            <p className={styles.kicker}>Find your game</p>
            <h2 id="explore-sports-title">Explore by Sport</h2>
          </div>
        </header>
        <nav className={styles.sportGrid} aria-label="Explore sports">
          {EXPLORE_SPORTS.map((sport, index) => (
            <Link className={styles.sportCard} href={`/sports/${sport.slug}`} key={sport.slug}>
              <span className={styles.sportNumber}>{String(index + 1).padStart(2, "0")}</span>
              <span className={styles.sportMark} aria-hidden="true">{sport.mark}</span>
              <strong>{sport.name}</strong>
              <span className={styles.sportArrow} aria-hidden="true">↗</span>
            </Link>
          ))}
        </nav>
      </section>
    </main>
  );
}
