import type { SectionBundle } from "@/lib/queries";
import type { SportsExploreConfig } from "@/lib/layouts";
import SectionRenderer from "@/components/editorial/SectionRenderer";
import ExploreSports from "./ExploreSports";
import SportsNav from "./SportsNav";

export default function SportsHome({
  bundle,
  sportsExplore,
  signedIn = false,
  savedSlugs,
}: {
  bundle?: SectionBundle | null;
  sportsExplore?: SportsExploreConfig;
  signedIn?: boolean;
  savedSlugs?: ReadonlySet<string>;
}) {
  return (
    <>
      <header className="sports-page-head">
        <p className="kicker">Good Morning Indian · Sports</p>
        <h1>Sports</h1>
        <p>Reporting, analysis and stories from across Indian and global sport.</p>
      </header>
      <SportsNav />
      <ExploreSports config={sportsExplore} />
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
    </>
  );
}
