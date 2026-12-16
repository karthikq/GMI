import { notFound } from "next/navigation";
import MatchCentre from "@/components/sports/MatchCentre";
import SportsNav from "@/components/sports/SportsNav";
import { getSportsConfig } from "@/lib/sports/service";
import { DEFAULT_SPORTS_CONFIG } from "@/lib/sports/types";
import { sportsDataEnabled } from "@/lib/sports/feature";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Sports fixtures and results",
  description: "Browse upcoming sports fixtures and completed results by date.",
  path: "/sports/fixtures",
});

export default async function FixturesPage() {
  if (!sportsDataEnabled()) notFound();
  const config = await getSportsConfig().catch(() => DEFAULT_SPORTS_CONFIG);
  return (
    <>
      <header className="sports-page-head"><p className="kicker">Sports</p><h1>Fixtures & results</h1><p>Browse match schedules and completed results by date.</p></header>
      <SportsNav enabledSports={config.enabledSports} />
      <MatchCentre enabledSports={config.enabledSports} initialTab="upcoming" />
    </>
  );
}
