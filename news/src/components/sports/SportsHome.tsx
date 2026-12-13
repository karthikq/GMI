import Link from "next/link";
import MatchCentre from "./MatchCentre";
import LiveScoreTicker from "./LiveScoreTicker";
import SportsNav from "./SportsNav";
import type { Sport } from "@/lib/sports/types";
import type { Article } from "@/lib/api";
import type { SectionBundle } from "@/lib/queries";
import SectionRenderer from "@/components/editorial/SectionRenderer";

export default function SportsHome({
  enabledSports,
  activeSport,
  newsArticles = [],
  bundle,
  signedIn = false,
  savedSlugs,
}: {
  enabledSports: Sport[];
  activeSport?: Sport;
  newsArticles?: Article[];
  bundle?: SectionBundle | null;
  signedIn?: boolean;
  savedSlugs?: ReadonlySet<string>;
}) {
  return (
    <>
      <header className="sports-page-head">
        <p className="kicker">Good Morning Indian · Sports</p>
        <h1>{activeSport ? `${activeSport === "formula-1" ? "Formula 1" : activeSport[0].toUpperCase() + activeSport.slice(1)} Centre` : "Sports Centre"}</h1>
        <p>Live scores, fixtures and the reporting behind the game.</p>
      </header>
      <SportsNav enabledSports={enabledSports} active={activeSport} />
      {activeSport ? (
        <>
          <LiveScoreTicker sports={[activeSport]} />
          {enabledSports.includes(activeSport) ? (
            <MatchCentre enabledSports={[activeSport]} initialSport={activeSport} />
          ) : (
            <div className="sports-state"><h2>{activeSport} data is not enabled</h2><p>An administrator can enable this sport and configure a licensed provider.</p></div>
          )}
        </>
      ) : bundle ? (
        <SectionRenderer bundle={bundle} page={1} basePath="/sports" signedIn={signedIn} savedSlugs={savedSlugs} />
      ) : enabledSports.length ? (
        <>
          <LiveScoreTicker />
          <MatchCentre enabledSports={enabledSports} />
        </>
      ) : (
        <div className="sports-state"><h2>Sports data is not configured</h2><p>An administrator must enable a supported sport and configure its provider.</p></div>
      )}
      <section className="sports-discover">
        <h2>More from Sports</h2>
        <div>
          <Link href="/sports/fixtures">Fixtures calendar</Link>
          <Link href="/sports/standings">Standings</Link>
          <Link href="/sports/cricket">Cricket</Link>
          <Link href="/sports/football">Football</Link>
        </div>
      </section>
      {activeSport && <section className="sports-related-news">
        <h2>Latest sports coverage</h2>
        {newsArticles.length ? (
          <ul>{newsArticles.map((article) => <li key={article.slug}><Link href={`/article/${article.slug}`}>{article.title}</Link></li>)}</ul>
        ) : <p className="side-note">No published sports stories yet.</p>}
      </section>}
    </>
  );
}
