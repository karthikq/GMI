import type { Metadata } from "next";
import { notFound } from "next/navigation";
import SportsNav from "@/components/sports/SportsNav";
import { CricketPlayerProfile } from "@/components/sports/SportsProfile";
import { getSportsConfig } from "@/lib/sports/service";
import { DEFAULT_SPORTS_CONFIG } from "@/lib/sports/types";
import { sportsDataEnabled } from "@/lib/sports/feature";

export const metadata: Metadata = { title: "Cricket Player Profile" };

export default async function PlayerPage({ params }: { params: Promise<{ id: string }> }) {
  if (!sportsDataEnabled()) notFound();
  const [{ id }, config] = await Promise.all([
    params,
    getSportsConfig().catch(() => DEFAULT_SPORTS_CONFIG),
  ]);
  return (
    <>
      <header className="sports-page-head"><p className="kicker">Cricket</p><h1>Player profile</h1><p>Historical scorecard and performance data imported from Cricsheet.</p></header>
      <SportsNav enabledSports={config.enabledSports} active="cricket" />
      <CricketPlayerProfile playerId={id} />
      <p className="sports-source-attribution">Historical match data: <a href="https://cricsheet.org/" target="_blank" rel="noreferrer">Cricsheet</a>, licensed under <a href="https://opendatacommons.org/licenses/by/1.0/" target="_blank" rel="noreferrer">ODC Attribution 1.0</a>.</p>
    </>
  );
}
