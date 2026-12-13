import type { Metadata } from "next";
import MatchCentre from "@/components/sports/MatchCentre";
import SportsNav from "@/components/sports/SportsNav";
import { getSportsConfig } from "@/lib/sports/service";
import { DEFAULT_SPORTS_CONFIG } from "@/lib/sports/types";

export const metadata: Metadata = { title: "Sports Fixtures", description: "Upcoming sports fixtures and results." };

export default async function FixturesPage() {
  const config = await getSportsConfig().catch(() => DEFAULT_SPORTS_CONFIG);
  return (
    <>
      <header className="sports-page-head"><p className="kicker">Sports</p><h1>Fixtures & results</h1><p>Browse match schedules and completed results by date.</p></header>
      <SportsNav enabledSports={config.enabledSports} />
      <MatchCentre enabledSports={config.enabledSports} initialTab="upcoming" />
    </>
  );
}
