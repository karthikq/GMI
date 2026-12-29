"use client";

import Link from "next/link";
import { useState } from "react";
import {
  formatMatchTimeIST,
  type HighlightlyMatchCard,
} from "@/lib/highlightlyMatches";
import { useLiveMatchPin } from "./LiveMatchPinProvider";
import LineupPreview, { type LineupTeamInfo } from "@/app/sports/match-centre/LineupPreview";
import MatchStatistics, { type MatchStatisticsTeam } from "@/app/sports/match-centre/MatchStatistics";
import { MatchDataView, findSection } from "@/app/sports/match-centre/MatchDetailsRail";
import { useMatchDetailsData } from "@/app/sports/match-centre/useMatchDetailsData";
import styles from "./GlobalLiveMatchWidget.module.css";

type DetailTab = "overview" | "lineups" | "stats" | "events" | "timeline";

const TABS: Array<{ id: DetailTab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "lineups", label: "Lineups" },
  { id: "stats", label: "Stats" },
  { id: "events", label: "Events" },
  { id: "timeline", label: "Timeline" },
];

function teamInfo(match: HighlightlyMatchCard): [LineupTeamInfo, LineupTeamInfo] {
  return [
    { id: match.homeTeamId, name: match.homeName, code: match.homeCode, ...(match.homeLogo ? { logo: match.homeLogo } : {}) },
    { id: match.awayTeamId, name: match.awayName, code: match.awayCode, ...(match.awayLogo ? { logo: match.awayLogo } : {}) },
  ];
}

function statisticsTeamInfo(match: HighlightlyMatchCard): [MatchStatisticsTeam, MatchStatisticsTeam] {
  return [
    { id: match.homeTeamId, name: match.homeName, code: match.homeCode, ...(match.homeLogo ? { logo: match.homeLogo } : {}) },
    { id: match.awayTeamId, name: match.awayName, code: match.awayCode, ...(match.awayLogo ? { logo: match.awayLogo } : {}) },
  ];
}

function DetailContent({ match, tab }: { match: HighlightlyMatchCard; tab: DetailTab }) {
  const detail = useMatchDetailsData(match);
  const data = detail?.result?.data;
  const lineups = findSection(data, ["lineup", "lineups", "roster", "squad", "players"]);
  const stats = findSection(data, ["statistics", "stats", "matchstatistics", "teamstats", "scorecard", "innings"]);
  const events = findSection(data, ["events", "commentary", "incidents", "goals", "wickets"]);
  const timeline = findSection(data, ["timeline", "matchtimeline", "timelineevents"]) ?? events;
  const teams = teamInfo(match);

  if (detail?.loading || !detail) return <p className={styles.state} role="status">Loading match information…</p>;
  if (detail.error) return <p className={styles.error} role="alert">{detail.error}</p>;
  if (!detail.result?.ok) return <p className={styles.state}>Match details are not available.</p>;

  if (tab === "lineups") {
    return (
      <LineupPreview
        lineups={lineups}
        sport={match.sport}
        teams={teams}
        matchInfo={formatMatchTimeIST(match.scheduledAt)}
        competition={match.competition}
        venue={match.venue}
      />
    );
  }
  if (tab === "stats") {
    return match.sport === "cricket"
      ? (
        <MatchStatistics
          data={data}
          teams={statisticsTeamInfo(match)}
          scoreFallbacks={[match.homeScore, match.awayScore]}
          competition={match.competition}
          venue={match.venue}
        />
      )
      : <MatchDataView label="Statistics" data={stats ?? data} />;
  }
  if (tab === "events") return <MatchDataView label="Events" data={events} />;
  if (tab === "timeline") return <MatchDataView label="Timeline" data={timeline} />;

  return (
    <div className={styles.overview}>
      <p>{match.status}{match.statusDetail ? ` · ${match.statusDetail}` : ""} · {formatMatchTimeIST(match.scheduledAt)}</p>
      <section>
        <h3>Recent events</h3>
        <MatchDataView label="Events" data={Array.isArray(events) ? events.slice(-3) : events} />
      </section>
    </div>
  );
}

function UnpinButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className={styles.unpinButton} onClick={onClick} aria-label="Unpin live match widget">
      ×
    </button>
  );
}

export default function GlobalLiveMatchWidget() {
  const { pinnedMatch, refreshError, storageError, unpinMatch } = useLiveMatchPin();
  const [expanded, setExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<DetailTab>("overview");

  if (!pinnedMatch || pinnedMatch.state !== "live") return null;

  const homeShort = pinnedMatch.homeCode || pinnedMatch.homeName;
  const awayShort = pinnedMatch.awayCode || pinnedMatch.awayName;
  const centreUrl = `/sports/match-centre?sport=${encodeURIComponent(pinnedMatch.sport)}&matchId=${encodeURIComponent(pinnedMatch.id)}`;

  if (!expanded) {
    return (
      <aside className={styles.widget} aria-label="Pinned live match">
        <div className={styles.compact}>
          <button type="button" className={styles.compactExpand} onClick={() => setExpanded(true)} aria-expanded="false">
            <span className={styles.liveLabel}><i aria-hidden="true" /> LIVE</span>
            <span className={styles.compactScore}>
              {homeShort} {pinnedMatch.homeScore || "—"} <span>–</span> {awayShort} {pinnedMatch.awayScore || "—"}
            </span>
            <span className={styles.chevron} aria-hidden="true">
              <svg viewBox="0 0 16 16">
                <path d="m3.5 6 4.5 4.5L12.5 6" />
              </svg>
            </span>
          </button>
          <UnpinButton onClick={unpinMatch} />
        </div>
      </aside>
    );
  }

  return (
    <aside className={`${styles.widget} ${styles.panel}`} aria-label="Pinned live match details">
      <header className={styles.header}>
        <div className={styles.headerCopy}>
          <span className={styles.liveLabel}><i aria-hidden="true" /> LIVE</span>
          <h2>{pinnedMatch.homeName} <span>vs</span> {pinnedMatch.awayName}</h2>
          <p>{pinnedMatch.competition}</p>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.collapseButton} onClick={() => setExpanded(false)} aria-label="Collapse live match widget" aria-expanded="true">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="m3.5 10 4.5-4.5 4.5 4.5" />
            </svg>
          </button>
          <UnpinButton onClick={unpinMatch} />
        </div>
      </header>

      <div className={styles.scoreSummary}>
        <div><strong>{pinnedMatch.homeName}</strong><b>{pinnedMatch.homeScore || "—"}</b></div>
        <span>–</span>
        <div><strong>{pinnedMatch.awayName}</strong><b>{pinnedMatch.awayScore || "—"}</b></div>
      </div>

      <div className={styles.tabs} role="tablist" aria-label="Pinned match details">
        {TABS.map((tab) => (
          <button
            type="button"
            key={tab.id}
            id={`pinned-match-tab-${tab.id}`}
            role="tab"
            aria-selected={activeTab === tab.id}
            aria-controls="pinned-match-panel"
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className={styles.tabPanel} id="pinned-match-panel" role="tabpanel" aria-labelledby={`pinned-match-tab-${activeTab}`}>
        <DetailContent match={pinnedMatch} tab={activeTab} />
      </div>

      {(refreshError || storageError) && (
        <p className={styles.notice} role="status">{storageError || `Scores may be out of date. ${refreshError}`}</p>
      )}
      <Link className={styles.matchCentreLink} href={centreUrl}>Go to Match Centre <span aria-hidden="true">→</span></Link>
    </aside>
  );
}
