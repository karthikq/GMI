import type { CSSProperties } from "react";
import type { LayoutBlock } from "@/lib/layouts";
import MatchCentre from "@/components/sports/MatchCentre";
import LiveScoreTicker from "@/components/sports/LiveScoreTicker";
import SportsStandings from "@/components/sports/SportsStandings";
import SportsStatisticsBlock from "@/components/sports/SportsStatisticsBlock";
import SportsHeadToHead from "@/components/sports/SportsHeadToHead";
import { SPORTS } from "@/lib/sports/types";
import { sportsDataEnabled } from "@/lib/sports/feature";

export default function SportsLayoutBlock({ block }: { block: LayoutBlock }) {
  if (!sportsDataEnabled() || !block.enabled || !block.sportsWidgetType) return null;
  const type = block.sportsWidgetType;
  const sport = block.sport;
  const sports = sport ? [sport] : ["cricket", "football"] as const;
  const initialSport = sport && SPORTS.includes(sport) ? sport : "cricket";
  const wrapperClass = [
    "ed-block",
    "sports-layout-block",
    block.deviceVisibility && `visible-${block.deviceVisibility}`,
    block.sportsLayout && `sports-layout-${block.sportsLayout}`,
  ].filter(Boolean).join(" ");
  const style = block.refreshIntervalSeconds
    ? ({ "--sports-refresh-seconds": block.refreshIntervalSeconds } as CSSProperties)
    : undefined;

  if (type === "live-score-ticker") {
    return <LiveScoreTicker
      sports={[...sports]}
      maximumMatches={block.maximumMatches ?? 6}
      refreshIntervalSeconds={block.refreshIntervalSeconds}
      className={`${wrapperClass}${block.sportsLayout === "compact" ? " sports-layout-compact" : ""}`}
    />;
  }
  if (type === "league-standings") {
    return <SportsStandings title={block.title} hideWhenNoData={block.hideEmptyBlocks !== false} className={wrapperClass} style={style} />;
  }
  if (type === "cricket-statistics" || type === "football-statistics" || type === "player-rankings") {
    const statisticsSport = type === "cricket-statistics" ? "cricket" : type === "football-statistics" ? "football" : initialSport;
    return <SportsStatisticsBlock sport={statisticsSport} title={block.title} hideWhenNoData={block.hideEmptyBlocks !== false} className={wrapperClass} style={style} />;
  }
  if (type === "head-to-head") {
    return <SportsHeadToHead teamIds={block.teamIds ?? []} sport={initialSport} hideWhenNoData={block.hideEmptyBlocks !== false} className={wrapperClass} style={style} />;
  }

  const initialTab = type === "upcoming-fixtures" || type === "fan-predictions"
    ? "upcoming"
    : type === "recent-results"
      ? "results"
      : "live";
  return (
    <MatchCentre
        initialSport={initialSport}
        enabledSports={[...sports]}
        initialTab={initialTab}
        initialCompetition={block.competitionId}
        maximumMatches={block.maximumMatches}
        compact={block.sportsLayout === "compact"}
        favouritesOnly={type === "favourite-teams"}
        refreshIntervalSeconds={block.refreshIntervalSeconds}
        hideWhenNoData={block.hideEmptyBlocks !== false}
        className={wrapperClass}
        style={style}
        footerMessage={type === "cricket-scorecard"
          ? "Select a match for the available batting, bowling and delivery details."
          : type === "football-match-centre" ? "Select a match for available events and team statistics." : undefined}
      />
  );
}
