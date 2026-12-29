"use client";

import { useState } from "react";
import {
  formatMatchTimeIST,
  type HighlightlyMatchCard,
} from "@/lib/highlightlyMatches";
import { useLiveMatchPin } from "@/components/sports/LiveMatchPinProvider";
import LineupPreview, { type LineupTeamInfo } from "./LineupPreview";
import MatchStatistics, { type MatchStatisticsTeam } from "./MatchStatistics";
import { useMatchDetailsData } from "./useMatchDetailsData";
import styles from "./MatchDetailsRail.module.css";

type DetailTab = "overview" | "lineups" | "stats" | "events" | "timeline";
type DataRecord = Record<string, unknown>;

function isRecord(value: unknown): value is DataRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizedKey(value: string) {
  return value.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/[_\s-]+/g, "").toLowerCase();
}

function isHiddenKey(key: string) {
  const normalized = normalizedKey(key);
  return /(^id$|_id$|uuid|^provider$|^raw$)/i.test(normalized) ||
    /^(logo|image|photo|thumbnail|url)$/i.test(normalized);
}

function dataEntries(value: DataRecord) {
  return Object.entries(value).filter(([key, item]) =>
    !isHiddenKey(key) &&
    item !== null &&
    item !== undefined &&
    item !== "" &&
    !(Array.isArray(item) && item.length === 0),
  );
}

function labelFor(key: string) {
  const known: Record<string, string> = {
    dismissalBatsman: "Dismissal batsman",
    homeTeam: "Home team",
    awayTeam: "Away team",
    startTime: "Start time",
    dateTime: "Date and time",
    notOut: "Not out",
    shortName: "Short name",
  };
  return known[key] ?? key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function hasData(value: unknown, depth = 0): boolean {
  if (depth > 6 || value === null || value === undefined || value === "") return false;
  if (Array.isArray(value)) return value.some((item) => hasData(item, depth + 1));
  if (isRecord(value)) return dataEntries(value).some(([, item]) => hasData(item, depth + 1));
  return ["string", "number", "boolean"].includes(typeof value);
}

export function findSection(value: unknown, candidates: string[], depth = 0): unknown {
  if (depth > 5) return undefined;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findSection(item, candidates, depth + 1);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  if (!isRecord(value)) return undefined;
  const entries = Object.entries(value);
  const match = entries.find(([key]) => candidates.includes(normalizedKey(key)));
  if (match) return match[1];
  for (const [, item] of entries) {
    if (isRecord(item) || Array.isArray(item)) {
      const found = findSection(item, candidates, depth + 1);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

function displayText(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map(displayText).filter(Boolean).join(", ");
  if (isRecord(value)) {
    for (const key of ["name", "title", "label", "value", "round"]) {
      const text = displayText(value[key]);
      if (text) return text;
    }
  }
  return "";
}

function itemTitle(value: DataRecord, label: string, index: number) {
  const title = [value.name, value.title, value.playerName, value.teamName, value.label]
    .find((item) => typeof item === "string" && item.trim());
  if (typeof title === "string") return title;
  if (value.innings !== undefined) return `Innings ${String(value.innings)}`;
  if (value.over !== undefined) return `Over ${String(value.over)}`;
  return `${label} ${index + 1}`;
}

function MatchDataValue({ label, value, depth = 0 }: { label: string; value: unknown; depth?: number }) {
  if (depth > 6 || !hasData(value, depth)) return null;

  if (Array.isArray(value)) {
    const records = value.filter(isRecord);
    const primitives = value.filter((item) => !isRecord(item) && hasData(item));
    return (
      <div className={styles.dataSection}>
        <h4>{labelFor(label)}</h4>
        {records.length > 0 && (
          <div className={styles.dataGrid}>
            {records.map((item, index) => (
              <MatchDataValue
                key={`${label}-${index}`}
                label={itemTitle(item, labelFor(label), index)}
                value={item}
                depth={depth + 1}
              />
            ))}
          </div>
        )}
        {primitives.length > 0 && (
          <div className={styles.dataChips}>
            {primitives.map((item, index) => <span key={`${label}-${index}`}>{String(item)}</span>)}
          </div>
        )}
      </div>
    );
  }

  if (isRecord(value)) {
    const entries = dataEntries(value);
    const fields = entries.filter(([, item]) => !Array.isArray(item) && !isRecord(item));
    const nested = entries.filter(([, item]) => Array.isArray(item) || isRecord(item));
    if (!fields.length && !nested.length) return null;
    return (
      <div className={depth ? styles.dataCard : styles.dataRoot}>
        {depth > 0 && <h5>{label}</h5>}
        {fields.length > 0 && (
          <dl className={styles.dataFields}>
            {fields.map(([key, item]) => (
              <div key={key}>
                <dt>{labelFor(key)}</dt>
                <dd>{String(item)}</dd>
              </div>
            ))}
          </dl>
        )}
        {nested.map(([key, item]) => (
          <MatchDataValue key={key} label={labelFor(key)} value={item} depth={depth + 1} />
        ))}
      </div>
    );
  }

  return <p className={styles.dataNote}>{String(value)}</p>;
}

export function MatchDataView({ label, data }: { label: string; data: unknown }) {
  if (!hasData(data)) return <p className={styles.noData}>No {label.toLowerCase()} are available for this match yet.</p>;
  return <MatchDataValue label={label} value={data} />;
}

function trimmedData(value: unknown, limit: number): unknown {
  if (Array.isArray(value)) return value.slice(-limit);
  if (isRecord(value)) {
    const entries = Object.entries(value);
    if (entries.length <= limit) return value;
    return Object.fromEntries(entries.slice(-limit));
  }
  return value;
}

function numberValue(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value.replace(/[% ,]/g, ""));
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function comparisonStats(value: unknown) {
  if (Array.isArray(value)) {
    return value.flatMap((item) => {
      if (!isRecord(item)) return [];
      const home = numberValue(item.home ?? item.homeValue ?? item.homeTeam ?? item.team1);
      const away = numberValue(item.away ?? item.awayValue ?? item.awayTeam ?? item.team2);
      if (home === null || away === null) return [];
      return [{ label: String(item.name ?? item.label ?? "Statistic"), home, away }];
    }).slice(0, 5);
  }
  if (!isRecord(value)) return [];
  return Object.entries(value).flatMap(([key, item]) => {
    if (!isRecord(item)) return [];
    const home = numberValue(item.home ?? item.homeValue ?? item.homeTeam ?? item.team1);
    const away = numberValue(item.away ?? item.awayValue ?? item.awayTeam ?? item.team2);
    if (home === null || away === null) return [];
    return [{ label: labelFor(key), home, away }];
  }).slice(0, 5);
}

function statPercentage(value: number, other: number) {
  const total = Math.abs(value) + Math.abs(other);
  return total ? Math.max(4, Math.min(96, (Math.abs(value) / total) * 100)) : 50;
}

export default function MatchDetailsRail({
  match,
  onClose,
}: {
  match: HighlightlyMatchCard | null;
  onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState<DetailTab>("overview");
  const currentDetail = useMatchDetailsData(match);
  const {
    ready: pinStateReady,
    storageError: pinStorageError,
    isDismissed,
    isPinned,
    pinMatch,
    unpinMatch,
    dismissPrompt,
  } = useLiveMatchPin();

  const tabs: Array<{ id: DetailTab; label: string }> = [
    { id: "overview", label: "Overview" },
    { id: "lineups", label: "Lineups" },
    { id: "stats", label: "Stats" },
    { id: "events", label: "Events" },
    { id: "timeline", label: "Timeline" },
  ];

  const data = currentDetail?.result?.data;
  const matchIsPinned = match ? isPinned(match) : false;
  const showPinPrompt = Boolean(
    match?.state === "live" &&
    pinStateReady &&
    !matchIsPinned &&
    !isDismissed(match),
  );
  const lineups = findSection(data, ["lineup", "lineups", "roster", "squad", "players"]);
  const stats = findSection(data, ["statistics", "stats", "matchstatistics", "teamstats", "scorecard", "innings"]);
  const events = findSection(data, ["events", "commentary", "incidents", "goals", "wickets"]);
  const timeline = findSection(data, ["timeline", "matchtimeline", "timelineevents"]) ?? events;
  const matchday = displayText(findSection(data, ["matchday", "matchdayname", "round", "matchround"]));
  const comparisons = comparisonStats(stats);
  const lineupTeams: [LineupTeamInfo, LineupTeamInfo] = match
    ? [
      { id: match.homeTeamId, name: match.homeName, code: match.homeCode, ...(match.homeLogo ? { logo: match.homeLogo } : {}) },
      { id: match.awayTeamId, name: match.awayName, code: match.awayCode, ...(match.awayLogo ? { logo: match.awayLogo } : {}) },
    ]
    : [{ id: "", name: "", code: "" }, { id: "", name: "", code: "" }];
  const statisticsTeams: [MatchStatisticsTeam, MatchStatisticsTeam] = match
    ? [
      { id: match.homeTeamId, name: match.homeName, code: match.homeCode, ...(match.homeLogo ? { logo: match.homeLogo } : {}) },
      { id: match.awayTeamId, name: match.awayName, code: match.awayCode, ...(match.awayLogo ? { logo: match.awayLogo } : {}) },
    ]
    : [{ id: "", name: "", code: "" }, { id: "", name: "", code: "" }];
  const lineupPreview = match && (
    <LineupPreview
      lineups={lineups}
      sport={match.sport}
      teams={lineupTeams}
      matchInfo={formatMatchTimeIST(match.scheduledAt)}
      competition={match.competition}
      venue={match.venue}
    />
  );

  return (
    <div className={`${styles.overlay} ${match ? "" : styles.emptyRail}`}>
      <button type="button" className={styles.backdrop} onClick={onClose} aria-label="Close match details" />
      <aside className={styles.rail} aria-labelledby="match-detail-title" aria-busy={!currentDetail || currentDetail.loading}>
        <header className={styles.header}>
          <div className={styles.headerCopy}>
            {match ? (
              <>
                <span className={`${styles.status} ${match.state === "live" ? styles.live : ""}`}>
                  {match.state === "live" && <i aria-hidden="true" />}
                  {match.status}{match.statusDetail ? ` · ${match.statusDetail}` : ""}
                </span>
                <h2 id="match-detail-title">{match.homeName} <span>vs</span> {match.awayName}</h2>
                <p>{match.competition} · {match.sport}</p>
                {(matchday || match.venue) && (
                  <small>{[matchday && `Matchday ${matchday}`, match.venue].filter(Boolean).join(" · ")}</small>
                )}
              </>
            ) : (
              <>
                <p className={styles.eyebrow}>Match centre</p>
                <h2 id="match-detail-title">Match details</h2>
                <p>Select a fixture to see its score, lineups and events.</p>
              </>
            )}
          </div>
          <div className={styles.headerActions}>
            {match?.state === "live" && (
              <button
                type="button"
                className={`${styles.pinButton} ${matchIsPinned ? styles.pinnedButton : ""}`}
                onClick={() => matchIsPinned ? unpinMatch() : match && pinMatch(match)}
                aria-label={matchIsPinned ? "Unpin live match widget" : "Pin live match widget to all pages"}
              >
                {matchIsPinned ? "Pinned" : "Pin to all pages"}
              </button>
            )}
            <button type="button" className={styles.closeButton} onClick={onClose} aria-label="Close match details">×</button>
          </div>
        </header>

        {showPinPrompt && match && (
          <div className={styles.pinPrompt} role="status">
            <p>Match is live — pin score widget across all pages?</p>
            <div>
              <button type="button" onClick={() => pinMatch(match)}>Pin widget</button>
              <button type="button" onClick={() => dismissPrompt(match)}>Dismiss</button>
            </div>
          </div>
        )}
        {pinStorageError && <p className={styles.pinStorageError} role="alert">{pinStorageError}</p>}

        {match && (
          <>
            <div className={styles.scoreSummary}>
              <div><strong>{match.homeName}</strong><b>{match.homeScore || "—"}</b></div>
              <span>—</span>
              <div><strong>{match.awayName}</strong><b>{match.awayScore || "—"}</b></div>
            </div>
            <p className={styles.matchMeta}>{formatMatchTimeIST(match.scheduledAt)}{match.venue ? ` · ${match.venue}` : ""}</p>

            <div className={styles.tabs} role="tablist" aria-label="Match detail sections">
              {tabs.map((tab) => (
                <button
                  type="button"
                  key={tab.id}
                  id={`match-tab-${tab.id}`}
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  aria-controls="match-tabpanel"
                  className={activeTab === tab.id ? styles.tabActive : ""}
                  onClick={() => setActiveTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className={styles.tabPanel} id="match-tabpanel" role="tabpanel" aria-labelledby={`match-tab-${activeTab}`}>
              {(!currentDetail || currentDetail.loading) && (
                <p className={styles.state} role="status">Loading match information…</p>
              )}
              {currentDetail?.error && <p className={styles.error} role="alert">{currentDetail.error}</p>}
              {currentDetail?.result?.ok && (
                <>
                  {activeTab === "overview" && (
                    <div className={styles.overview}>
                      {comparisons.length > 0 && (
                        <section className={styles.overviewSection}>
                          <h3>Match stats</h3>
                          <div className={styles.statList}>
                            {comparisons.map((stat) => (
                              <div className={styles.stat} key={stat.label}>
                                <div><b>{stat.home}</b><span>{stat.label}</span><b>{stat.away}</b></div>
                                <div className={styles.statBars} aria-hidden="true">
                                  <span style={{ width: `${statPercentage(stat.home, stat.away)}%` }} />
                                  <span style={{ width: `${statPercentage(stat.away, stat.home)}%` }} />
                                </div>
                              </div>
                            ))}
                          </div>
                        </section>
                      )}
                      {lineupPreview}
                      <section className={styles.overviewSection}>
                        <h3>Recent events</h3>
                        <MatchDataView label="Events" data={trimmedData(events, 3)} />
                      </section>
                    </div>
                  )}
                  {activeTab === "lineups" && lineupPreview}
                  {activeTab === "stats" && (
                    match?.sport === "cricket"
                      ? (
                        <MatchStatistics
                          data={data}
                          teams={statisticsTeams}
                          scoreFallbacks={[match.homeScore, match.awayScore]}
                          competition={match.competition}
                          matchday={matchday}
                          venue={match.venue}
                        />
                      )
                      : <MatchDataView label="Statistics" data={stats ?? data} />
                  )}
                  {activeTab === "events" && <MatchDataView label="Events" data={events} />}
                  {activeTab === "timeline" && <MatchDataView label="Timeline" data={timeline} />}
                </>
              )}
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
