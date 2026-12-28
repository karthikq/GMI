"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  fetchPublicSportsConfig,
  fetchSportData,
  HIGHLIGHTLY_SPORTS,
  type HighlightlySport,
  type SportsConfigItem,
} from "@/lib/sportsApi";
import {
  normalizeHighlightlyMatches,
  normalizeHighlightlyPlayers,
  todayInIST,
  type HighlightlyMatchCard,
  type HighlightlyPlayer,
} from "@/lib/highlightlyMatches";
import styles from "./MatchCentreSection.module.css";

type MatchTab = "upcoming" | "live" | "finished";
type League = { id: string; name: string; logo?: string };
type PopularArticle = { slug: string; title: string; image?: string };
type BreakingItem = { slug: string; title: string; live?: boolean };
type SelectedTeam = { sport: HighlightlySport; id: string; name: string };
type ErrorPayload = { error?: string };
const ARTICLE_API_BASE = process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === "development" ? "http://localhost:4000" : "");

function isSport(value: string): value is HighlightlySport {
  return HIGHLIGHTLY_SPORTS.some((sport) => sport.id === value);
}

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function string(value: unknown) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
}

function rows(payload: unknown, keys: string[]): unknown[] {
  if (Array.isArray(payload)) return payload;
  const root = object(payload);
  if (!root) return [];
  for (const key of keys) {
    const value = root[key];
    if (Array.isArray(value)) return value;
    if (object(value)) {
      const nested = rows(value, keys);
      if (nested.length) return nested;
    }
  }
  return [];
}

function normalizeLeagues(payload: unknown): League[] {
  return rows(payload, ["leagues", "data", "results", "response", "items"])
    .flatMap((item): League[] => {
      const league = object(item);
      if (!league) return [];
      const id = string(league.id ?? league.leagueId ?? league.league_id ?? league.competitionId);
      const name = string(league.name ?? league.title ?? league.shortName ?? league.competitionName);
      if (!id || !name) return [];
      const candidate = string(league.logo ?? league.logoUrl ?? league.image ?? league.crest ?? league.emblem);
      let logo: string | undefined;
      try {
        const parsed = new URL(candidate);
        if (parsed.protocol === "https:" || parsed.protocol === "http:") logo = parsed.toString();
      } catch {
        logo = undefined;
      }
      return [{ id, name, ...(logo ? { logo } : {}) }];
    })
    .sort((left, right) => left.name.localeCompare(right.name));
}

function teamInitials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

function dateLabel(date: string) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(`${date}T12:00:00+05:30`));
}

function kickoff(value: string | null) {
  if (!value) return "Time to be confirmed";
  const today = todayInIST();
  const dateParts = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  const part = (type: Intl.DateTimeFormatPartTypes) => dateParts.find((item) => item.type === type)?.value ?? "";
  const matchDay = `${part("year")}-${part("month")}-${part("day")}`;
  const time = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
  const date = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(value));
  return `${matchDay === today ? "Today" : date}, ${time} IST`;
}

function statusName(match: HighlightlyMatchCard) {
  if (match.state === "completed") return "FT";
  return match.status;
}

function TeamIdentity({
  match,
  side,
  selectedTeam,
  onSelect,
  showScore = true,
}: {
  match: HighlightlyMatchCard;
  side: "home" | "away";
  selectedTeam?: SelectedTeam | null;
  onSelect?: (team: SelectedTeam) => void;
  showScore?: boolean;
}) {
  const name = side === "home" ? match.homeName : match.awayName;
  const id = side === "home" ? match.homeTeamId : match.awayTeamId;
  const logo = side === "home" ? match.homeLogo : match.awayLogo;
  const score = match.state === "upcoming" ? "" : side === "home" ? match.homeScore : match.awayScore;
  const selected = selectedTeam?.sport === match.sport && selectedTeam.id === id;
  const identity = (
    <>
      {logo
        ? <Image className={styles.teamLogo} src={logo} alt="" width={24} height={24} unoptimized />
        : <span className={styles.teamMonogram} aria-hidden="true">{teamInitials(name)}</span>}
      <span className={styles.teamName} title={name}>{name}</span>
      {showScore && score && <strong className={styles.teamScore}>{score}</strong>}
    </>
  );
  return id && onSelect ? (
    <button
      type="button"
      className={`${styles.teamRow} ${styles.teamButton} ${selected ? styles.teamSelected : ""}`}
      aria-pressed={selected}
      aria-label={`Show ${name} players`}
      onClick={() => onSelect({ sport: match.sport, id, name })}
    >
      {identity}
    </button>
  ) : (
    <div className={styles.teamRow}>{identity}</div>
  );
}

function MatchCard({
  match,
  selectedTeam,
  onSelect,
  onSelectTeam,
}: {
  match: HighlightlyMatchCard;
  selectedTeam: SelectedTeam | null;
  onSelect: () => void;
  onSelectTeam: (team: SelectedTeam) => void;
}) {
  return (
    <article className={styles.matchCard}>
      <button type="button" className={styles.matchOpen} onClick={onSelect} aria-label={`View ${match.homeName} versus ${match.awayName} details`}>
        <span className={styles.cardMeta}>
          <span className={styles.cardLeague}>
            {match.competitionLogo
              ? <Image src={match.competitionLogo} alt="" width={18} height={18} unoptimized />
              : <span className={styles.leagueMonogram} aria-hidden="true">{teamInitials(match.competition)}</span>}
            <span>{match.competition}</span>
          </span>
          <span className={`${styles.status} ${styles[`status_${match.state}`]}`}>
            {match.state === "live" && <i aria-hidden="true" />}
            {statusName(match)}
          </span>
        </span>
        <span className={styles.matchTime}>{kickoff(match.scheduledAt)}</span>
      </button>
      <TeamIdentity match={match} side="home" selectedTeam={selectedTeam} onSelect={onSelectTeam} />
      <TeamIdentity match={match} side="away" selectedTeam={selectedTeam} onSelect={onSelectTeam} />
    </article>
  );
}

function TeamPlayers({ team, onClose }: { team: SelectedTeam; onClose: () => void }) {
  const [result, setResult] = useState<{ key: string; players: HighlightlyPlayer[]; error: string } | null>(null);
  const requestKey = `${team.sport}:${team.id}`;
  const current = result?.key === requestKey ? result : null;

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    fetchSportData(team.sport, "players", { limit: 1000, offset: 0, teamId: team.id }, { signal: controller.signal })
      .then((response) => {
        if (!active) return;
        if (!response.ok) {
          const error = (response.data as ErrorPayload | null)?.error || `Players request failed (${response.status}).`;
          setResult({ key: requestKey, players: [], error });
          return;
        }
        setResult({ key: requestKey, players: normalizeHighlightlyPlayers(response.data), error: "" });
      })
      .catch((reason: unknown) => {
        if (active && !controller.signal.aborted) {
          setResult({
            key: requestKey,
            players: [],
            error: reason instanceof Error ? reason.message : "Could not load players for this team.",
          });
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [requestKey, team.id, team.sport]);

  return (
    <section className={styles.roster} aria-busy={!current} aria-labelledby="sports-roster-heading">
      <header className={styles.rosterHeader}>
        <div><p>Team squad</p><h3 id="sports-roster-heading">{team.name}</h3></div>
        <button type="button" aria-label="Close team roster" onClick={onClose}>×</button>
      </header>
      {!current && <p className={styles.inlineState} role="status">Loading players…</p>}
      {current?.error && <p className={styles.error} role="alert">{current.error}</p>}
      {current && !current.error && current.players.length === 0 && <p className={styles.inlineState}>No player roster is available for this team.</p>}
      {current && !current.error && current.players.length > 0 && (
        <ul className={styles.playerGrid}>
          {current.players.map((player) => (
            <li key={player.id}>
              {player.image
                ? <Image src={player.image} alt="" width={34} height={34} unoptimized />
                : <span className={styles.playerInitial}>{teamInitials(player.name)}</span>}
              <span><strong>{player.name}</strong>{(player.position || player.number) && <small>{[player.position, player.number && `#${player.number}`].filter(Boolean).join(" · ")}</small>}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function MatchDetails({ match, onClose }: { match: HighlightlyMatchCard; onClose: () => void }) {
  const [result, setResult] = useState<{ key: string; data: unknown; error: string } | null>(null);
  const requestKey = `${match.sport}:${match.id}`;
  const current = result?.key === requestKey ? result : null;
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    fetchSportData(match.sport, `matches/${match.id}`, undefined, { signal: controller.signal })
      .then((response) => {
        if (!active) return;
        setResult({
          key: requestKey,
          data: response.data,
          error: response.ok ? "" : (response.data as ErrorPayload | null)?.error || `Match details failed (${response.status}).`,
        });
      })
      .catch((reason: unknown) => {
        if (active && !controller.signal.aborted) {
          setResult({ key: requestKey, data: null, error: reason instanceof Error ? reason.message : "Match details could not be loaded." });
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [match.id, match.sport, requestKey]);
  return (
    <aside className={styles.detailPanel} aria-labelledby="match-detail-heading">
      <header><div><p>{match.competition}</p><h3 id="match-detail-heading">Match details</h3></div><button type="button" onClick={onClose} aria-label="Close match details">×</button></header>
      <p className={styles.detailScore}>{match.homeName} <strong>{match.homeScore || "—"} – {match.awayScore || "—"}</strong> {match.awayName}</p>
      <p className={styles.detailStatus}>{statusName(match)} · {kickoff(match.scheduledAt)}</p>
      {!current && <p className={styles.inlineState} role="status">Loading score and match statistics…</p>}
      {current?.error && <p className={styles.error} role="alert">{current.error}</p>}
      {current && !current.error && <pre className={styles.matchJson}>{JSON.stringify(current.data, null, 2)}</pre>}
    </aside>
  );
}

export default function MatchCentreSection({ activeSport = "overview" }: { activeSport?: string }) {
  const initialSport = isSport(activeSport) ? activeSport : null;
  const [sports, setSports] = useState<SportsConfigItem[]>([]);
  const [configState, setConfigState] = useState<{ loading: boolean; error: string }>({ loading: true, error: "" });
  const [sport, setSport] = useState<HighlightlySport | null>(initialSport);
  const [date, setDate] = useState(todayInIST);
  const [tab, setTab] = useState<MatchTab>("live");
  const [tabTouched, setTabTouched] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [matchResult, setMatchResult] = useState<{ key: string; matches: HighlightlyMatchCard[]; error: string; leagueError: string } | null>(null);
  const [leagues, setLeagues] = useState<{ key: string; items: League[] } | null>(null);
  const [showMoreLeagues, setShowMoreLeagues] = useState(false);
  const [leagueFilter, setLeagueFilter] = useState("all");
  const [selectedMatch, setSelectedMatch] = useState<HighlightlyMatchCard | null>(null);
  const [selectedTeam, setSelectedTeam] = useState<SelectedTeam | null>(null);
  const [popular, setPopular] = useState<{ articles: PopularArticle[]; error: string } | null>(null);
  const [breaking, setBreaking] = useState<BreakingItem | null>(null);
  const [articleError, setArticleError] = useState("");
  const dateRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchPublicSportsConfig(controller.signal)
      .then((config) => {
        const enabled = config.enabled
          ? config.sports.filter((item) => item.enabled && isSport(item.id))
          : [];
        setSports(enabled);
        setSport((current) => current && enabled.some((item) => item.id === current)
          ? current
          : enabled.find((item) => item.id === "cricket")?.id ?? enabled[0]?.id ?? null);
        setConfigState({ loading: false, error: "" });
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setConfigState({
            loading: false,
            error: reason instanceof Error ? reason.message : "Sports configuration could not be loaded.",
          });
        }
      });
    return () => controller.abort();
  }, []);

  const requestKey = sport ? `${sport}:${date}:${refreshVersion}` : "";
  useEffect(() => {
    if (configState.loading || !sport) return;
    const controller = new AbortController();
    let active = true;
    const refresh = refreshVersion > 0 ? "1" : undefined;
    Promise.all([
      fetchSportData(sport, "matches", { date, ...(refresh ? { refresh } : {}) }, { signal: controller.signal })
        .then((response) => ({ response, error: "" }))
        .catch((reason: unknown) => ({
          response: null,
          error: reason instanceof Error ? reason.message : "Matches could not be loaded.",
        })),
      fetchSportData(sport, "leagues", refresh ? { refresh } : undefined, { signal: controller.signal })
        .then((response) => ({ response, error: "" }))
        .catch((reason: unknown) => ({
          response: null,
          error: reason instanceof Error ? reason.message : "Leagues could not be loaded.",
        })),
    ]).then(([matchFeed, leagueFeed]) => {
      if (!active) return;
      const matchResponse = matchFeed.response;
      const leagueResponse = leagueFeed.response;
      const matchError = matchResponse
        ? matchResponse.ok ? "" : (matchResponse.data as ErrorPayload | null)?.error || `Matches request failed (${matchResponse.status}).`
        : matchFeed.error;
      const leagueError = leagueResponse
        ? leagueResponse.ok ? "" : (leagueResponse.data as ErrorPayload | null)?.error || `Leagues request failed (${leagueResponse.status}).`
        : leagueFeed.error;
      const foundMatches = matchResponse?.ok ? normalizeHighlightlyMatches(matchResponse.data, sport) : [];
      setMatchResult({ key: requestKey, matches: foundMatches, error: matchError, leagueError });
      setLeagues({ key: sport, items: leagueResponse?.ok ? normalizeLeagues(leagueResponse.data) : [] });
      setLeagueFilter("all");
      setSelectedMatch(null);
      setSelectedTeam(null);
    }).catch((reason: unknown) => {
      if (active && !controller.signal.aborted) {
        setMatchResult({
          key: requestKey,
          matches: [],
          error: reason instanceof Error ? reason.message : "Sports data could not be loaded.",
          leagueError: "",
        });
      }
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [configState.loading, date, refreshVersion, requestKey, sport]);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch(`${ARTICLE_API_BASE}/api/articles?category=sports&sort=popular&limit=5`, { cache: "no-store", signal: controller.signal }),
      fetch(`${ARTICLE_API_BASE}/api/ticker?section=sports&breaking=true`, { cache: "no-store", signal: controller.signal }),
    ]).then(async ([popularResponse, breakingResponse]) => {
      if (controller.signal.aborted) return;
      const [popularPayload, breakingPayload] = await Promise.all([
        popularResponse.json() as Promise<{ articles?: PopularArticle[]; error?: string }>,
        breakingResponse.json() as Promise<BreakingItem[] | { error?: string }>,
      ]);
      if (!popularResponse.ok) {
        setArticleError(popularPayload.error || `Popular articles request failed (${popularResponse.status}).`);
      } else {
        setPopular({ articles: Array.isArray(popularPayload.articles) ? popularPayload.articles.slice(0, 5) : [], error: "" });
      }
      if (!breakingResponse.ok) {
        setArticleError((current) => [current, (breakingPayload as { error?: string }).error || `Breaking news request failed (${breakingResponse.status}).`].filter(Boolean).join(" "));
      } else if (Array.isArray(breakingPayload)) {
        setBreaking(breakingPayload[0] ?? null);
      }
    }).catch((reason: unknown) => {
      if (!controller.signal.aborted) setArticleError(reason instanceof Error ? reason.message : "Sports articles could not be loaded.");
    });
    return () => controller.abort();
  }, []);

  const currentResult = matchResult?.key === requestKey ? matchResult : null;
  const matches = useMemo(() => currentResult?.matches ?? [], [currentResult]);
  const allLeagues = leagues?.key === sport ? leagues.items : [];
  const fallbackLeagues = useMemo(() => {
    const found = new Map<string, League>();
    for (const match of matches) {
      if (match.competitionId && !found.has(match.competitionId)) {
        found.set(match.competitionId, {
          id: match.competitionId,
          name: match.competition,
          ...(match.competitionLogo ? { logo: match.competitionLogo } : {}),
        });
      }
    }
    return [...found.values()].sort((left, right) => left.name.localeCompare(right.name));
  }, [matches]);
  const leagueOptions = allLeagues.length ? allLeagues : fallbackLeagues;
  const counts = useMemo(() => ({
    upcoming: matches.filter((match) => match.state === "upcoming").length,
    live: matches.filter((match) => match.state === "live").length,
    finished: matches.filter((match) => match.state === "completed").length,
  }), [matches]);
  const activeTab = !tabTouched && matches.length > 0 && counts[tab] === 0
    ? counts.live ? "live" : counts.upcoming ? "upcoming" : "finished"
    : tab;

  const visibleMatches = matches
    .filter((match) => (
      activeTab === "upcoming" ? match.state === "upcoming"
        : activeTab === "live" ? match.state === "live"
          : match.state === "completed"
    ))
    .filter((match) => leagueFilter === "all" || match.competitionId === leagueFilter);
  const heroMatch = matches.find((match) => match.state === "live") ?? matches[0] ?? null;
  const sportLabel = sports.find((item) => item.id === sport)?.label ?? HIGHLIGHTLY_SPORTS.find((item) => item.id === sport)?.label ?? "Sport";
  const displayedLeagues = showMoreLeagues ? leagueOptions : leagueOptions.slice(0, 5);

  return (
    <section
      className={styles.section}
      aria-labelledby="field-today-title"
      aria-busy={configState.loading || Boolean(sport && !currentResult && !configState.error)}
    >
      <header className={styles.header}>
        <div className={styles.headerCopy}>
          <span className={styles.eyebrow}>Scores &amp; fixtures · {sportLabel}</span>
          <h2 id="field-today-title">On the field today</h2>
          <p>Follow the latest scores, fixtures and results from around the world.</p>
        </div>
        <svg className={styles.watermark} viewBox="0 0 220 140" aria-hidden="true">
          <path d="M22 18h176v104H22zM110 18v104m-88-52h176M110 47a23 23 0 0 1 0 46m-88-23a23 23 0 0 0 23 23h18V47H45a23 23 0 0 0-23 23Zm176 0a23 23 0 0 1-23 23h-18V47h18a23 23 0 0 1 23 23Z" />
          <circle cx="110" cy="70" r="13" />
        </svg>
        <div className={styles.headerActions}>
          {sports.length > 1 && (
            <label className={styles.sportSelect}>
              <span className={styles.srOnly}>Sport</span>
              <select value={sport ?? ""} onChange={(event) => {
                if (isSport(event.target.value)) setSport(event.target.value);
              }}>
                {sports.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}
              </select>
            </label>
          )}
          <Link className={styles.matchCentreLink} href="/sports/match-centre">Match Centre <span aria-hidden="true">→</span></Link>
          <button type="button" className={styles.refreshButton} aria-label="Refresh scores" title="Refresh scores" disabled={!sport} onClick={() => setRefreshVersion((version) => version + 1)}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M16.2 7.3A6.5 6.5 0 0 0 4.7 5.2L3 7m0 0V3.8M3 7h3.2M3.8 12.7a6.5 6.5 0 0 0 11.5 2.1l1.7-1.8m0 0v3.2m0-3.2h-3.2" /></svg>
          </button>
        </div>
      </header>

      {configState.error && <p className={styles.error} role="alert">{configState.error}</p>}
      {configState.loading && <p className={styles.inlineState} role="status">Loading sports…</p>}
      {!configState.loading && !configState.error && !sports.length && <p className={styles.inlineState}>No sports are currently enabled.</p>}

      {sport && (
        <>
          <nav className={styles.leagueRail} aria-label="Filter by league">
            <button type="button" className={leagueFilter === "all" ? styles.leagueActive : ""} aria-pressed={leagueFilter === "all"} onClick={() => setLeagueFilter("all")}>All Leagues</button>
            {displayedLeagues.map((league) => (
              <button type="button" key={league.id} className={leagueFilter === league.id ? styles.leagueActive : ""} aria-pressed={leagueFilter === league.id} onClick={() => setLeagueFilter(league.id)}>
                {league.logo ? <Image src={league.logo} alt="" width={18} height={18} unoptimized /> : <span className={styles.leagueMonogram}>{teamInitials(league.name)}</span>}
                {league.name}
              </button>
            ))}
            {leagueOptions.length > 5 && (
              <button type="button" className={styles.moreLeague} aria-expanded={showMoreLeagues} onClick={() => setShowMoreLeagues((value) => !value)}>
                {showMoreLeagues ? "Less" : "More"} <span aria-hidden="true">⌄</span>
              </button>
            )}
          </nav>
          {currentResult?.leagueError && <p className={styles.subtleError} role="status">{currentResult.leagueError} Showing leagues found in the match feed.</p>}

          {heroMatch && (
            <article className={styles.hero}>
              <div className={styles.heroMain}>
                <p className={styles.heroStatus}>
                  {heroMatch.state === "live" && <i aria-hidden="true" />}
                  <strong>{statusName(heroMatch)}</strong>
                  {heroMatch.statusDetail && <span>{heroMatch.statusDetail}</span>}
                  <span className={styles.heroTime}>
                    <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" /><path d="M8 4.5V8l2.5 1.5" /></svg>
                    {kickoff(heroMatch.scheduledAt)}
                  </span>
                </p>
                <div className={styles.heroTeams}>
                  <TeamIdentity match={heroMatch} side="home" showScore={false} />
                  <strong className={styles.heroScore}>{heroMatch.homeScore || "—"} <span>–</span> {heroMatch.awayScore || "—"}</strong>
                  <TeamIdentity match={heroMatch} side="away" showScore={false} />
                </div>
              </div>
              <div className={styles.heroLeague}>
                <div className={styles.heroLeagueName}>
                  {heroMatch.competitionLogo && <Image src={heroMatch.competitionLogo} alt="" width={28} height={28} unoptimized />}
                  <strong>{heroMatch.competition}</strong>
                </div>
                {heroMatch.venue && <p>{heroMatch.venue}</p>}
                <button type="button" onClick={() => setSelectedMatch(heroMatch)}>View Details <span aria-hidden="true">→</span></button>
              </div>
            </article>
          )}

          <div className={styles.tabsRow}>
            <nav className={styles.tabs} aria-label="Match status">
              {([
                ["upcoming", counts.upcoming],
                ["live", counts.live],
                ["finished", counts.finished],
              ] as [MatchTab, number][]).map(([item, count]) => (
                <button type="button" key={item} className={activeTab === item ? styles.tabActive : ""} aria-pressed={activeTab === item} onClick={() => {
                  setTab(item);
                  setTabTouched(true);
                }}>
                  {item === "live"
                    ? <i aria-hidden="true" />
                    : <svg className={styles.tabIcon} viewBox="0 0 16 16" aria-hidden="true">
                      {item === "upcoming"
                        ? <path d="M4 1.5v2m8-2v2M2.5 5h11M3.5 3.5h9a1 1 0 0 1 1 1v9h-11v-9a1 1 0 0 1 1-1Z" />
                        : <path d="m3 8 3.2 3.2L13 4.5" />}
                    </svg>}
                  {item[0].toUpperCase() + item.slice(1)} ({count})
                </button>
              ))}
            </nav>
            <div className={styles.datePicker}>
              <button type="button" onClick={() => dateRef.current?.showPicker()}>
                <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 2v3m10-3v3M3 7h14M4 4h12a1 1 0 0 1 1 1v11H3V5a1 1 0 0 1 1-1Z" /></svg>
                {dateLabel(date)} <span aria-hidden="true">⌄</span>
              </button>
              <input ref={dateRef} aria-label="Choose match date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
            </div>
          </div>

          <div className={styles.content}>
            <div className={styles.mainColumn}>
              {!currentResult && <div className={styles.matchGrid} aria-label="Loading matches">{Array.from({ length: 6 }, (_, index) => <div className={styles.skeleton} key={index} />)}</div>}
              {currentResult?.error && <p className={styles.error} role="alert">{currentResult.error}</p>}
              {currentResult && !currentResult.error && visibleMatches.length === 0 && (
                <div className={styles.emptyState}><h3>No {activeTab} matches found</h3><p>Try another date or choose a different league.</p></div>
              )}
              {currentResult && !currentResult.error && visibleMatches.length > 0 && (
                <div className={styles.matchGrid}>
                  {visibleMatches.map((match) => (
                    <MatchCard
                      key={`${match.sport}:${match.id}`}
                      match={match}
                      selectedTeam={selectedTeam}
                      onSelect={() => setSelectedMatch(match)}
                      onSelectTeam={setSelectedTeam}
                    />
                  ))}
                </div>
              )}
              {selectedTeam && <TeamPlayers key={`${selectedTeam.sport}:${selectedTeam.id}`} team={selectedTeam} onClose={() => setSelectedTeam(null)} />}
              {selectedMatch && <MatchDetails match={selectedMatch} onClose={() => setSelectedMatch(null)} />}
            </div>

            <aside className={styles.sidebar} aria-labelledby="popular-heading">
              <div className={styles.popularCard}>
                <h3 id="popular-heading">
                  <svg className={styles.flame} viewBox="0 0 20 20" aria-hidden="true"><path d="M10.2 1.8c.8 3.2-2 4.2-1.6 6.7.2 1 1 1.6 1.8 1.8-.2-2.1 1.4-3 2-4.3 2.3 2.1 3.8 4.4 3.8 7a6.2 6.2 0 0 1-12.4 0c0-2.9 1.8-5.3 4-7.3-.1 2.2.1 3 .8 3.6.1-3.1 2.8-4.1 1.6-7.5Z" /></svg>
                  Most Popular
                </h3>
                {!popular && !articleError && <p className={styles.inlineState} role="status">Loading popular stories…</p>}
                {articleError && <p className={styles.subtleError} role="alert">{articleError}</p>}
                {popular && !popular.articles.length && <p className={styles.inlineState}>No popular sports stories yet.</p>}
                {popular?.articles.length ? (
                  <ol className={styles.popularList}>
                    {popular.articles.map((article, index) => (
                      <li key={article.slug}>
                        <span className={styles.rank}>{index + 1}</span>
                        <Link href={`/article/${encodeURIComponent(article.slug)}`}>
                          {article.image
                            ? <Image src={article.image} alt="" width={60} height={54} unoptimized />
                            : <span className={styles.thumbFallback} aria-hidden="true">GMI</span>}
                          <strong>{article.title}</strong>
                        </Link>
                      </li>
                    ))}
                  </ol>
                ) : null}
              </div>
            </aside>
          </div>

          {breaking && (
            <aside className={styles.breaking}>
              <span className={styles.breakingIcon} aria-hidden="true"><svg viewBox="0 0 20 20"><path d="M3 8v4h3l5 4V4L6 8H3Zm11-1a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10" /></svg></span>
              <strong>Breaking:</strong>
              <Link href={`/article/${encodeURIComponent(breaking.slug)}`}>{breaking.title}</Link>
            </aside>
          )}
        </>
      )}
    </section>
  );
}
