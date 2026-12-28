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
  normalizeHighlightlyPlayers,
  todayInIST,
  type HighlightlyMatchCard,
  type HighlightlyPlayer,
} from "@/lib/highlightlyMatches";
import styles from "./matchCentre.module.css";

type SportFilter = "all" | HighlightlySport;
type ErrorPayload = { error?: string };
type SelectedTeam = { sport: HighlightlySport; id: string; name: string };

function message(error: unknown) {
  return error instanceof Error ? error.message : "Sports data could not be loaded.";
}

function matchCardId(match: Pick<HighlightlyMatchCard, "sport" | "id">) {
  return `match-${match.sport}-${encodeURIComponent(match.id)}`;
}

function SportName({ id }: { id: string }) {
  return <>{HIGHLIGHTLY_SPORTS.find((sport) => sport.id === id)?.label ?? id}</>;
}

type MatchDataRecord = Record<string, unknown>;

function isMatchDataRecord(value: unknown): value is MatchDataRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isHiddenMatchDataKey(key: string) {
  const normalizedKey = key.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
  return /(^id$|_id$|uuid|^provider$|^raw$)/i.test(normalizedKey) ||
    /^(logo|image|photo|thumbnail|url)$/i.test(key);
}

function matchDataEntries(value: MatchDataRecord) {
  return Object.entries(value).filter(([key, item]) =>
    !isHiddenMatchDataKey(key) &&
    item !== null &&
    item !== undefined &&
    item !== "" &&
    !(Array.isArray(item) && item.length === 0),
  );
}

function matchDataLabel(key: string) {
  const knownLabels: Record<string, string> = {
    dismissalBatsman: "Dismissal batsman",
    homeTeam: "Home team",
    awayTeam: "Away team",
    startTime: "Start time",
    dateTime: "Date and time",
    notOut: "Not out",
    shortName: "Short name",
  };
  return knownLabels[key] ?? key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function hasMatchData(value: unknown, depth = 0): boolean {
  if (depth > 6 || value === null || value === undefined || value === "") return false;
  if (Array.isArray(value)) return value.some((item) => hasMatchData(item, depth + 1));
  if (isMatchDataRecord(value)) {
    return matchDataEntries(value).some(([, item]) => hasMatchData(item, depth + 1));
  }
  return ["string", "number", "boolean"].includes(typeof value);
}

function matchDataItemTitle(value: MatchDataRecord, label: string, index: number) {
  const title = [value.name, value.title, value.playerName, value.teamName, value.label]
    .find((item) => typeof item === "string" && item.trim());
  if (typeof title === "string") return title;
  if (value.innings !== undefined) return `Innings ${String(value.innings)}`;
  if (value.over !== undefined) return `Over ${String(value.over)}`;
  return `${label} ${index + 1}`;
}

function MatchDataValue({
  label,
  value,
  depth = 0,
}: {
  label: string;
  value: unknown;
  depth?: number;
}) {
  if (depth > 6 || !hasMatchData(value, depth)) return null;

  if (Array.isArray(value)) {
    const records = value.filter(isMatchDataRecord);
    const primitives = value.filter((item) => !isMatchDataRecord(item) && hasMatchData(item));
    return (
      <section className={styles.detailDataSection}>
        <h3>{matchDataLabel(label)}</h3>
        {records.length > 0 && (
          <div className={styles.detailDataGrid}>
            {records.map((item, index) => (
              <MatchDataValue
                key={`${label}-${index}`}
                label={matchDataItemTitle(item, matchDataLabel(label), index)}
                value={item}
                depth={depth + 1}
              />
            ))}
          </div>
        )}
        {primitives.length > 0 && (
          <div className={styles.detailDataChips}>
            {primitives.map((item, index) => <span key={`${label}-${index}`}>{String(item)}</span>)}
          </div>
        )}
        {value.length > records.length + primitives.length && (
          <p className={styles.detailDataNote}>Some entries contain no displayable details.</p>
        )}
      </section>
    );
  }

  if (isMatchDataRecord(value)) {
    const entries = matchDataEntries(value);
    const fields = entries.filter(([, item]) => !Array.isArray(item) && !isMatchDataRecord(item));
    const nested = entries.filter(([, item]) => Array.isArray(item) || isMatchDataRecord(item));
    if (!fields.length && !nested.length) return null;
    return (
      <section className={depth === 0 ? styles.detailDataRoot : styles.detailDataCard}>
        {depth > 0 && <h4>{label}</h4>}
        {fields.length > 0 && (
          <dl className={styles.detailDataFields}>
            {fields.map(([key, item]) => (
              <div key={key}>
                <dt>{matchDataLabel(key)}</dt>
                <dd>{String(item)}</dd>
              </div>
            ))}
          </dl>
        )}
        {nested.map(([key, item]) => (
          <MatchDataValue key={key} label={key} value={item} depth={depth + 1} />
        ))}
      </section>
    );
  }

  return (
    <section className={styles.detailDataSection}>
      <h3>{matchDataLabel(label)}</h3>
      <p className={styles.detailDataNote}>{String(value)}</p>
    </section>
  );
}

function MatchDataView({ data }: { data: unknown }) {
  if (!hasMatchData(data)) {
    return <p className={styles.detailDataEmpty}>No scorecard or statistics are available for this match yet.</p>;
  }
  return <MatchDataValue label="Match details" value={data} />;
}

function MatchCard({
  match,
  selected,
  selectedTeam,
  onSelect,
  onSelectTeam,
}: {
  match: HighlightlyMatchCard;
  selected: boolean;
  selectedTeam: SelectedTeam | null;
  onSelect: () => void;
  onSelectTeam: (team: SelectedTeam) => void;
}) {
  const renderTeam = (side: "home" | "away") => {
    const name = side === "home" ? match.homeName : match.awayName;
    const id = side === "home" ? match.homeTeamId : match.awayTeamId;
    const logo = side === "home" ? match.homeLogo : match.awayLogo;
    const score = side === "home" ? match.homeScore : match.awayScore;
    const isSelected = selectedTeam?.sport === match.sport && selectedTeam.id === id;
    const contents = (
      <>
        <span className={styles.teamName}>
          {logo && <Image src={logo} alt="" width={24} height={24} unoptimized />}
          <span>{name}</span>
        </span>
        {score && <strong>{score}</strong>}
      </>
    );

    return id ? (
      <button
        type="button"
        key={side}
        className={`${styles.matchTeam} ${styles.teamSelect} ${isSelected ? styles.teamSelected : ""}`}
        aria-pressed={isSelected}
        aria-label={`Show ${name} players`}
        onClick={() => onSelectTeam({ sport: match.sport, id, name })}
      >
        {contents}
      </button>
    ) : (
      <div className={styles.matchTeam} key={side}>{contents}</div>
    );
  };

  return (
    <article
      id={matchCardId(match)}
      className={`${styles.matchCard} ${selected ? styles.matchSelected : ""}`}
    >
      <button type="button" className={styles.matchDetailsButton} aria-expanded={selected} onClick={onSelect}>
        <span className={styles.matchMeta}>
          <span className={styles.league}>{match.competition}</span>
          <span className={`${styles.status} ${styles[`status_${match.state}`]}`}>
            {match.status === "LIVE" && <i aria-hidden="true" />}
            {match.status}
          </span>
        </span>
        <span className={styles.matchTime}>{formatMatchTimeIST(match.scheduledAt)}</span>
      </button>
      {renderTeam("home")}
      {renderTeam("away")}
    </article>
  );
}

function TeamPlayers({ team, onClose }: { team: SelectedTeam; onClose: () => void }) {
  const [players, setPlayers] = useState<HighlightlyPlayer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let current = true;
    fetchSportData(team.sport, "players", { limit: 1000, offset: 0, teamId: team.id }, { signal: controller.signal })
      .then((response) => {
        if (!current) return;
        if (!response.ok) {
          const payload = response.data as ErrorPayload | null;
          throw new Error(payload?.error || `Players request failed (${response.status}).`);
        }
        setPlayers(normalizeHighlightlyPlayers(response.data));
        setLoaded(true);
      })
      .catch((reason: unknown) => {
        if (current && !controller.signal.aborted) {
          setError(message(reason));
        }
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
      controller.abort();
    };
  }, [team.id, team.sport]);

  return (
    <section className={styles.playersPanel} aria-labelledby="team-players-title" aria-busy={loading}>
      <header className={styles.playersHeading}>
        <div>
          <p className={styles.eyebrow}>Team squad</p>
          <h2 id="team-players-title">{team.name}</h2>
        </div>
        <button type="button" className={styles.closeButton} onClick={onClose} aria-label="Close team players">×</button>
      </header>
      {loading && <p className={styles.inlineLoading} role="status">Loading players…</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
      {!loading && !error && loaded && players.length === 0 && (
        <p className={styles.inlineLoading}>No player roster is available for this team.</p>
      )}
      {!loading && !error && players.length > 0 && (
        <ul className={styles.playerGrid}>
          {players.map((player) => (
            <li key={player.id}>
              {player.image
                ? <Image src={player.image} alt="" width={36} height={36} unoptimized />
                : <span className={styles.playerInitial} aria-hidden="true">{player.name.slice(0, 1).toUpperCase()}</span>}
              <span className={styles.playerInfo}>
                <strong>{player.name}</strong>
                {(player.position || player.number) && (
                  <small>{[player.position, player.number && `#${player.number}`].filter(Boolean).join(" · ")}</small>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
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
          <MatchDataView data={currentDetail.result.data} />
        </details>
      )}
    </aside>
  );
}

export default function MatchCentreDashboard() {
  const initialMatch = useRef<{ sport: HighlightlySport; id: string } | null>(null);
  const scrollToInitialMatch = useRef(false);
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
  const [selectedTeam, setSelectedTeam] = useState<SelectedTeam | null>(null);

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
      setSelectedTeam(null);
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
          if (match) {
            scrollToInitialMatch.current = true;
            setSelectedMatch(match);
          }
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

  useEffect(() => {
    if (!selectedMatch || !scrollToInitialMatch.current) return;
    scrollToInitialMatch.current = false;
    document.getElementById(matchCardId(selectedMatch))?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "center",
    });
  }, [selectedMatch]);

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

  const selectedTeamGroup = selectedTeam
    ? groups.find((group) => group.sport === selectedTeam.sport &&
      group.matches.some((match) => match.homeTeamId === selectedTeam.id || match.awayTeamId === selectedTeam.id))
    : undefined;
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
                selectedTeam={selectedTeam}
                onSelectTeam={setSelectedTeam}
                onSelect={() => setSelectedMatch((current) =>
                  current?.sport === match.sport && current.id === match.id ? null : match,
                )}
              />
            ))}
          </div>
          {selectedTeam && selectedTeamGroup === group && (
            <TeamPlayers
              key={`${selectedTeam.sport}:${selectedTeam.id}`}
              team={selectedTeam}
              onClose={() => setSelectedTeam(null)}
            />
          )}
        </section>
      ))}
      {selectedMatch && <DetailPanel match={selectedMatch} onClose={() => setSelectedMatch(null)} />}
    </div>
  );
}
