"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  fetchPublicSportsConfig,
  fetchSportData,
  HIGHLIGHTLY_SPORTS,
  type HighlightlySport,
  type SportsConfigItem,
} from "@/lib/sportsApi";
import {
  formatMatchTimeIST,
  normalizeHighlightlyMatches,
  todayInIST,
  type HighlightlyMatchCard,
} from "@/lib/highlightlyMatches";
import styles from "./matchCentre.module.css";

type SportFilter = "all" | HighlightlySport;
type ErrorPayload = { error?: string };

function message(error: unknown) {
  return error instanceof Error ? error.message : "Sports data could not be loaded.";
}

function SportName({ id }: { id: string }) {
  return <>{HIGHLIGHTLY_SPORTS.find((sport) => sport.id === id)?.label ?? id}</>;
}

function MatchCard({
  match,
  selected,
  onSelect,
}: {
  match: HighlightlyMatchCard;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className={`${styles.matchCard} ${selected ? styles.matchSelected : ""}`}
      aria-expanded={selected}
      onClick={onSelect}
    >
      <span className={styles.matchMeta}>
        <span className={styles.league}>{match.competition}</span>
        <span className={`${styles.status} ${styles[`status_${match.state}`]}`}>
          {match.status === "LIVE" && <i aria-hidden="true" />}
          {match.status}
        </span>
      </span>
      <span className={styles.matchTime}>{formatMatchTimeIST(match.scheduledAt)}</span>
      <span className={styles.matchTeam}>
        <span className={styles.teamName}>
          {match.homeLogo && <Image src={match.homeLogo} alt="" width={24} height={24} unoptimized />}
          <span>{match.homeName}</span>
        </span>
        <strong>{match.homeScore}</strong>
      </span>
      <span className={styles.matchTeam}>
        <span className={styles.teamName}>
          {match.awayLogo && <Image src={match.awayLogo} alt="" width={24} height={24} unoptimized />}
          <span>{match.awayName}</span>
        </span>
        <strong>{match.awayScore}</strong>
      </span>
    </button>
  );
}

function DetailPanel({
  match,
  onClose,
}: {
  match: HighlightlyMatchCard;
  onClose: () => void;
}) {
  const requestKey = `${match.sport}:${match.id}`;
  const [detail, setDetail] = useState<{
    key: string;
    loading: boolean;
    error: string;
    result: { ok: boolean; data: unknown } | null;
  } | null>(null);
  const currentDetail = detail?.key === requestKey ? detail : null;

  useEffect(() => {
    const controller = new AbortController();
    let current = true;
    fetchSportData(match.sport, `matches/${match.id}`, undefined, { signal: controller.signal })
      .then((response) => {
        if (!current) return;
        let error = "";
        if (!response.ok) {
          const apiError = (response.data as ErrorPayload | null)?.error;
          error = apiError || `Match details returned status ${response.status}.`;
        }
        setDetail({ key: requestKey, loading: false, error, result: response });
      })
      .catch((reason: unknown) => {
        if (current && !controller.signal.aborted) {
          setDetail({ key: requestKey, loading: false, error: message(reason), result: null });
        }
      });
    return () => {
      current = false;
      controller.abort();
    };
  }, [match.id, match.sport, requestKey]);

  return (
    <aside className={styles.detailPanel} aria-labelledby="match-detail-title">
      <header className={styles.detailHeader}>
        <div>
          <p className={styles.eyebrow}><SportName id={match.sport} /> · {match.competition}</p>
          <h2 id="match-detail-title">Match details</h2>
        </div>
        <button type="button" className={styles.closeButton} onClick={onClose} aria-label="Close match details">×</button>
      </header>
      <div className={styles.scoreSummary}>
        <div><strong>{match.homeName}</strong><b>{match.homeScore}</b></div>
        <span>—</span>
        <div><strong>{match.awayName}</strong><b>{match.awayScore}</b></div>
      </div>
      <p className={styles.detailStatus}>{match.status} · {formatMatchTimeIST(match.scheduledAt)}</p>
      {(!currentDetail || currentDetail.loading) && <p className={styles.inlineLoading} role="status">Loading full score and match statistics…</p>}
      {currentDetail?.error && <p className={styles.error} role="alert">{currentDetail.error}</p>}
      {currentDetail?.result?.ok && (
        <details className={styles.rawDetails} open>
          <summary>Full score &amp; statistics</summary>
          <pre>{JSON.stringify(currentDetail.result.data, null, 2)}</pre>
        </details>
      )}
    </aside>
  );
}

export default function MatchCentreDashboard() {
  const initialMatch = useRef<{ sport: HighlightlySport; id: string } | null>(null);
  const [sports, setSports] = useState<SportsConfigItem[]>([]);
  const [globallyEnabled, setGloballyEnabled] = useState<boolean | null>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [configError, setConfigError] = useState("");
  const [selectedSport, setSelectedSport] = useState<SportFilter>("all");
  const [date, setDate] = useState(todayInIST);
  const [matches, setMatches] = useState<HighlightlyMatchCard[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedMatch, setSelectedMatch] = useState<HighlightlyMatchCard | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let current = true;
    fetchPublicSportsConfig(controller.signal)
      .then((config) => {
        if (!current) return;
        setGloballyEnabled(config.enabled);
        const enabled = config.sports.filter((sport) => sport.enabled);
        setSports(enabled);
        if (enabled.length) {
          const search = new URLSearchParams(window.location.search);
          const requested = search.get("sport");
          const requestedId = search.get("matchId");
          const isEnabledRequest = requested && enabled.some((sport) => sport.id === requested);
          if (isEnabledRequest && requestedId) {
            initialMatch.current = { sport: requested as HighlightlySport, id: requestedId };
          }
          setSelectedSport(isEnabledRequest
            ? requested as HighlightlySport
            : "all");
        }
      })
      .catch((reason: unknown) => {
        if (current && !controller.signal.aborted) setConfigError(message(reason));
      })
      .finally(() => {
        if (current) setConfigLoading(false);
      });
    return () => {
      current = false;
      controller.abort();
    };
  }, []);

  const enabledSports = useMemo(
    () => sports.map((sport) => sport.id).filter((id): id is HighlightlySport =>
      HIGHLIGHTLY_SPORTS.some((sport) => sport.id === id),
    ),
    [sports],
  );

  useEffect(() => {
    if (configLoading) return;
    const controller = new AbortController();
    let current = true;
    async function load() {
      if (!globallyEnabled || !enabledSports.length) {
        setMatches([]);
        setLoading(false);
        return;
      }

      const requested = selectedSport === "all"
        ? enabledSports
        : enabledSports.includes(selectedSport)
          ? [selectedSport]
          : [];
      if (!requested.length) {
        setMatches([]);
        setLoading(false);
        return;
      }

      setLoading(true);
      setMatches([]);
      setError("");
      setSelectedMatch(null);
      try {
        const feeds = await Promise.all(requested.map(async (sport) => {
          try {
            const response = await fetchSportData(sport, "matches", { date }, { signal: controller.signal });
            return {
              matches: response.ok ? normalizeHighlightlyMatches(response.data, sport) : [],
              error: response.ok ? "" : (response.data as ErrorPayload | null)?.error || `Could not load ${sport} matches (${response.status}).`,
            };
          } catch (reason) {
            return { matches: [], error: message(reason) };
          }
        }));
        if (!current) return;
        const received = feeds.flatMap((feed) => feed.matches);
        received.sort((left, right) => {
          const priority = (state: HighlightlyMatchCard["state"]) => state === "live" ? 0 : state === "upcoming" ? 1 : 2;
          return priority(left.state) - priority(right.state) ||
            (left.scheduledAt ?? "").localeCompare(right.scheduledAt ?? "");
        });
        setMatches(received);
        setError(feeds.map((feed) => feed.error).filter(Boolean).join(" "));
        const target = initialMatch.current;
        if (target) {
          const match = received.find((item) => item.sport === target.sport && item.id === target.id);
          if (match) setSelectedMatch(match);
          initialMatch.current = null;
        }
      } catch (reason) {
        if (current && !controller.signal.aborted) setError(message(reason));
      } finally {
        if (current) setLoading(false);
      }
    }

    void load();
    return () => {
      current = false;
      controller.abort();
    };
  }, [configLoading, date, enabledSports, globallyEnabled, selectedSport]);

  const groups = useMemo(() => {
    const byLeague = new Map<string, { sport: HighlightlySport; competition: string; matches: HighlightlyMatchCard[] }>();
    for (const match of matches) {
      const key = `${match.sport}:${match.competition}`;
      const group = byLeague.get(key) ?? { sport: match.sport, competition: match.competition, matches: [] };
      group.matches.push(match);
      byLeague.set(key, group);
    }
    return Array.from(byLeague.values());
  }, [matches]);

  const noMatches = !configLoading && !loading && !matches.length;

  return (
    <div className={styles.page}>
      <header className={styles.pageHeader}>
        <div>
          <p className={styles.eyebrow}>Good Morning Indian · Sports</p>
          <h1>Match Centre</h1>
          <p>Scores, fixtures and match details across the sports you follow.</p>
        </div>
        <label className={styles.datePicker}>
          <span>Match date</span>
          <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </label>
      </header>

      <nav className={styles.filters} aria-label="Filter matches by sport">
        <button
          type="button"
          className={selectedSport === "all" ? styles.filterActive : ""}
          aria-pressed={selectedSport === "all"}
          disabled={!sports.length || !globallyEnabled}
          onClick={() => setSelectedSport("all")}
        >All sports</button>
        {sports.map((sport) => (
          <button
            type="button"
            key={sport.id}
            className={selectedSport === sport.id ? styles.filterActive : ""}
            aria-pressed={selectedSport === sport.id}
            onClick={() => setSelectedSport(sport.id)}
          >{sport.label}</button>
        ))}
      </nav>

      {configLoading && <p className={styles.state} role="status">Loading enabled sports…</p>}
      {!configLoading && configError && <div className={styles.error} role="alert">{configError}</div>}
      {!configLoading && !configError && globallyEnabled === false && (
        <div className={styles.emptyState}><h2>Live sports data is paused</h2><p>The sports API has been disabled by an administrator.</p></div>
      )}
      {!configLoading && !configError && globallyEnabled && !sports.length && (
        <div className={styles.emptyState}><h2>No sports are enabled</h2><p>There are no Highlightly sports available right now.</p></div>
      )}
      {loading && <div className={styles.matchGrid} aria-label="Loading matches">{Array.from({ length: 6 }, (_, index) => <div className={styles.skeleton} key={index} />)}</div>}
      {!loading && error && <p className={styles.error} role="alert">{error}</p>}
      {noMatches && !error && globallyEnabled && Boolean(sports.length) && (
        <div className={styles.emptyState}>
          <h2>No matches scheduled</h2>
          <p>No matches were returned for {date}. Try another date or sport.</p>
        </div>
      )}
      {!loading && groups.map((group) => (
        <section className={styles.leagueGroup} key={`${group.sport}:${group.competition}`}>
          <header className={styles.leagueHeading}>
            <div><p className={styles.eyebrow}><SportName id={group.sport} /></p><h2>{group.competition}</h2></div>
            <span>{group.matches.length} {group.matches.length === 1 ? "match" : "matches"}</span>
          </header>
          <div className={styles.matchGrid}>
            {group.matches.map((match) => (
              <MatchCard
                key={`${match.sport}:${match.id}`}
                match={match}
                selected={selectedMatch?.sport === match.sport && selectedMatch.id === match.id}
                onSelect={() => setSelectedMatch((current) =>
                  current?.sport === match.sport && current.id === match.id ? null : match,
                )}
              />
            ))}
          </div>
        </section>
      ))}
      {selectedMatch && <DetailPanel match={selectedMatch} onClose={() => setSelectedMatch(null)} />}
    </div>
  );
}
