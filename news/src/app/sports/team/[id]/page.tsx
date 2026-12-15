import type { Metadata } from "next";
import { notFound } from "next/navigation";
import SportsNav from "@/components/sports/SportsNav";
import { SportsTeamProfile } from "@/components/sports/SportsProfile";
import { getSportsConfig } from "@/lib/sports/service";
import { DEFAULT_SPORTS_CONFIG, isSport } from "@/lib/sports/types";
import { sportsDataEnabled } from "@/lib/sports/feature";

export const metadata: Metadata = { title: "Team Profile" };

export default async function TeamPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sport?: string; opponent?: string }>;
}) {
  if (!sportsDataEnabled()) notFound();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!query.sport || !isSport(query.sport)) notFound();
  const config = await getSportsConfig().catch(() => DEFAULT_SPORTS_CONFIG);
  return (
    <>
      <header className="sports-page-head"><p className="kicker">Sports</p><h1>Team profile</h1><p>Historical match records and head-to-head results.</p></header>
      <SportsNav enabledSports={config.enabledSports} active={query.sport} />
      <SportsTeamProfile teamId={id} sport={query.sport} opponentTeamId={query.opponent} />
    </>
  );
}
