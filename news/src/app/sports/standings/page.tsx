import { notFound } from "next/navigation";
import SportsNav from "@/components/sports/SportsNav";
import SportsStandings from "@/components/sports/SportsStandings";
import { getSportsConfig } from "@/lib/sports/service";
import { DEFAULT_SPORTS_CONFIG } from "@/lib/sports/types";
import { sportsDataEnabled } from "@/lib/sports/feature";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Football Standings",
  description: "League tables calculated from completed OpenFootball match results.",
  path: "/sports/standings",
});

export default async function StandingsPage() {
  if (!sportsDataEnabled()) notFound();
  const config = await getSportsConfig().catch(() => DEFAULT_SPORTS_CONFIG);
  return (
    <>
      <header className="sports-page-head"><p className="kicker">Sports</p><h1>Standings</h1><p>Tables calculated from completed results in the imported open-data datasets.</p></header>
      <SportsNav enabledSports={config.enabledSports} />
      <SportsStandings />
    </>
  );
}
