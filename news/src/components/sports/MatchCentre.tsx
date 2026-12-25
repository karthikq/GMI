"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { CSSProperties } from "react";
import type { Sport, SportsFeed, SportsMatch } from "@/lib/sports/types";
import { formatTeamScore } from "@/lib/sports/format";

const SPORT_LABELS: Record<Sport, string> = {
  cricket: "Cricket",
  football: "Football",
  tennis: "Tennis",
  "formula-1": "Formula 1",
  badminton: "Badminton",
  kabaddi: "Kabaddi",
};
type Tab = "live" | "upcoming" | "results";

function score(match: SportsMatch, index: number) {
  return formatTeamScore(match, index);
}

function MatchCard({ match }: { match: SportsMatch }) {
  return (
    <Link className="sports-match-card" href={`/sports/match/${encodeURIComponent(match.id)}?sport=${match.sport}`}>
      <div className="sports-match-meta">
        <span>{match.competition.name}</span>
        <span className={`sports-match-state ${match.state}`}>{match.state === "live" && <i aria-hidden="true" />}{match.statusText}</span>
      </div>
      <div className="sports-match-sides">
        {match.teams.map((team, index) => (
          <div className="sports-match-side" key={team.id}>
            <span className="sports-team-identity">
              {team.logo && <img src={team.logo} alt={`${team.name} team logo`} width="28" height="28" loading="lazy" />}
              <span>{team.name}</span>
            </span>
            <b className="sports-score">{score(match, index)}</b>
          </div>
        ))}
      </div>
      {match.sport === "football" && match.minute !== undefined && match.state === "live" &&
        <p className="sports-card-note">{match.minute}&apos;</p>}
      {match.sport === "cricket" && match.scores.some((item) => item.overs !== undefined) &&
        <p className="sports-card-note">{match.scores.map((item) => item.label).join(" · ")}</p>}
      {match.state === "upcoming" && <p className="sports-card-note">Starts {new Date(match.scheduledAt).toLocaleString()}</p>}
    </Link>
  );
}

export default function MatchCentre({
  initialSport = "cricket",
  enabledSports,
  compact = false,
  initialTab = "live",
  initialCompetition = "",
  maximumMatches,
  favouritesOnly = false,
  refreshIntervalSeconds,
  hideWhenNoData = false,
  className = "",
  style,
  footerMessage,
}: {
  initialSport?: Sport;
  enabledSports: Sport[];
  compact?: boolean;
  initialTab?: Tab;
  initialCompetition?: string;
  maximumMatches?: number;
  favouritesOnly?: boolean;
  refreshIntervalSeconds?: number;
  hideWhenNoData?: boolean;
  className?: string;
  style?: CSSProperties;
  footerMessage?: string;
}) {
  const [sport, setSport] = useState<Sport>(enabledSports.includes(initialSport) ? initialSport : enabledSports[0] ?? "cricket");
  const [tab, setTab] = useState<Tab>(initialTab);
  const [date, setDate] = useState("");
  const [competition, setCompetition] = useState(initialCompetition);
  const [favouritesFilter, setFavouritesFilter] = useState(favouritesOnly);
  const [favouriteTeams, setFavouriteTeams] = useState<string[]>([]);
  const [favouriteCompetitions, setFavouriteCompetitions] = useState<string[]>([]);
  const [feed, setFeed] = useState<SportsFeed | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    fetch("/api/sports/follows")
      .then(async (response) => response.ok ? response.json() as Promise<{ teams: string[]; competitions: string[] }> : null)
      .then((result) => {
        if (!active || !result) return;
        setFavouriteTeams(result.teams);
        setFavouriteCompetitions(result.competitions);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ sport, status: tab, page: String(page) });
    if (date) params.set("date", date);
    if (competition) params.set("competition", competition);
    if (favouritesFilter && favouriteTeams.length) params.set("teamIds", favouriteTeams.join(","));
    if (favouritesFilter && favouriteCompetitions.length) params.set("competitionIds", favouriteCompetitions.join(","));
    try {
      const response = await fetch(`/api/sports/matches?${params}`, { cache: "no-store", signal });
      const data = await response.json() as SportsFeed & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Scores could not be loaded.");
      setFeed(data);
    } catch (reason) {
      if (signal?.aborted) return;
      setFeed(null);
      setError(reason instanceof Error ? reason.message : "Scores could not be loaded.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [sport, tab, date, competition, favouritesFilter, favouriteTeams, favouriteCompetitions, page]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => { void load(controller.signal); }, 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [load, refreshKey]);

  useEffect(() => {
    if (tab !== "live" || !feed?.matches.some((match) => match.state === "live")) return;
    const interval = refreshIntervalSeconds ?? feed?.refreshIntervalSeconds ?? 60;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setRefreshKey((key) => key + 1);
    }, Math.max(15, interval) * 1000);
    const refresh = () => {
      if (document.visibilityState === "visible") setRefreshKey((key) => key + 1);
    };
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [feed, refreshIntervalSeconds, tab]);

  const competitions = feed?.competitions ?? [];
  const noImportedCompetitions = competitions.length === 0;
  const emptyFavourites = favouritesFilter && favouriteTeams.length === 0 && favouriteCompetitions.length === 0;
  const filteredMatches = emptyFavourites ? [] : feed?.matches;
  const visibleMatches = maximumMatches ? filteredMatches?.slice(0, maximumMatches) : filteredMatches;
  const emptyTitle = tab === "live"
    ? "No live matches currently covered"
    : noImportedCompetitions
      ? "Sports data is not synchronized yet"
      : tab === "upcoming"
        ? "No upcoming fixtures found"
        : "No results found";
  const emptyDescription = noImportedCompetitions
    ? "No imported competitions are available. An administrator can run synchronization from Admin → Sports Data."
    : tab === "live"
      ? "OpenFootball and Cricsheet provide historical data, not live coverage. Check Results for completed matches."
      : date
        ? "No imported matches were found for this date. Clear the date filter to browse all available matches."
        : "Try a different sport or competition.";
  if (hideWhenNoData && feed && !feed.matches.length && !loading && !error) return null;
  const moveDate = (days: number) => {
    const base = date ? new Date(`${date}T12:00:00`) : new Date();
    base.setDate(base.getDate() + days);
    setDate(base.toISOString().slice(0, 10));
  };

  return (
    <section className={`match-centre${compact ? " compact" : ""}${className ? ` ${className}` : ""}`} style={style}>
      <header className="match-centre-heading">
        <div><p className="kicker">Scores & fixtures</p><h2>Match Centre</h2></div>
        <label className="sports-select-label">
          <span>Sport</span>
          <select value={sport} onChange={(event) => { setSport(event.target.value as Sport); setCompetition(""); setPage(1); }}>
            {enabledSports.map((item) => <option value={item} key={item}>{SPORT_LABELS[item]}</option>)}
          </select>
        </label>
      </header>
      <div className="match-centre-controls">
        <button type="button" className="sports-refresh" onClick={() => setRefreshKey((key) => key + 1)}>Refresh scores</button>
        <div className="sports-tabs" role="tablist" aria-label="Match status">
          {(["live", "upcoming", "results"] as Tab[]).map((item) => (
            <button type="button" role="tab" aria-selected={tab === item} key={item} onClick={() => { setTab(item); setPage(1); }}>
              {item === "results" ? "Results" : item[0].toUpperCase() + item.slice(1)}
            </button>
          ))}
        </div>
        <div className="sports-filter-row">
          <label>
            <span className="sr-only">Competition</span>
            <select value={competition} onChange={(event) => { setCompetition(event.target.value); setPage(1); }}>
              <option value="">All competitions</option>
              {competitions.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
            </select>
          </label>
          <div className="sports-date-controls">
            <button type="button" aria-label="Previous day" onClick={() => { moveDate(-1); setPage(1); }}>‹</button>
            <input aria-label="Choose fixture date" type="date" value={date} onChange={(event) => { setDate(event.target.value); setPage(1); }} />
            <button type="button" aria-label="Next day" onClick={() => { moveDate(1); setPage(1); }}>›</button>
            {date && <button type="button" onClick={() => { setDate(""); setPage(1); }}>Any date</button>}
          </div>
          <label className="sports-favourites-toggle">
            <input type="checkbox" checked={favouritesFilter} onChange={(event) => { setFavouritesFilter(event.target.checked); setPage(1); }} />
            Favourite teams
          </label>
        </div>
      </div>

      {feed?.stale && <p className="sports-stale-notice" role="status">Scores may be delayed. Last successful update: {new Date(feed.lastUpdated).toLocaleString()}.</p>}
      {feed?.error && <p className="sports-data-error" role="status">{feed.error}</p>}
      {feed?.warnings?.map((warning) => <p className="sports-data-error" role="status" key={warning}>{warning}</p>)}
      {error && <div className="sports-state error" role="alert"><h3>Scores unavailable</h3><p>{error}</p><button type="button" onClick={() => setRefreshKey((key) => key + 1)}>Try again</button></div>}
      {loading && !feed && !error && <div className="sports-state" role="status"><span className="sports-loading-bar" />Loading scores…</div>}
      {!loading && !error && emptyFavourites && <div className="sports-state"><h3>No favourite teams yet</h3><p>Follow a team from a match card to see its fixtures here.</p></div>}
      {!loading && !error && feed && !feed.matches.length && !emptyFavourites &&
        <div className="sports-state">
          <h3>{emptyTitle}</h3>
          <p>{emptyDescription}</p>
        </div>}
      {visibleMatches?.length ? (
        <div className="sports-match-grid">
          {visibleMatches.map((match) => <MatchCard key={match.id} match={match} />)}
        </div>
      ) : null}
      {visibleMatches?.length && footerMessage ? <p className="side-note">{footerMessage}</p> : null}
      {!hideWhenNoData && (feed?.totalPages ?? 0) > 1 && (
        <nav className="sports-pagination" aria-label="Match pages">
          <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button>
          <span>Page {feed?.page ?? page} of {feed?.totalPages}</span>
          <button type="button" disabled={page >= (feed?.totalPages ?? 1) || loading} onClick={() => setPage((value) => value + 1)}>Next</button>
        </nav>
      )}
      {feed?.lastUpdated && <p className="sports-last-updated">Last updated {new Date(feed.lastUpdated).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>}
      {visibleMatches?.map((match) => (
        <FavouriteTeamActions match={match} key={`follow-${match.id}`} followedTeams={favouriteTeams} followedCompetitions={favouriteCompetitions} onUpdate={(type, id, following) => {
          if (type === "sports-competition") {
            setFavouriteCompetitions((current) => following ? [...new Set([...current, id])] : current.filter((value) => value !== id));
            return;
          }
          setFavouriteTeams((current) => following ? [...new Set([...current, id])] : current.filter((value) => value !== id));
        }} />
      ))}
      <div className="sports-more-links">
        <Link href="/sports/fixtures">Fixtures calendar</Link>
        <Link href="/sports/standings">Competition standings</Link>
      </div>
    </section>
  );
}

function FavouriteTeamActions({ match, followedTeams, followedCompetitions, onUpdate }: {
  match: SportsMatch;
  followedTeams: string[];
  followedCompetitions: string[];
  onUpdate: (type: "sports-team" | "sports-competition", id: string, following: boolean) => void;
}) {
  const [message, setMessage] = useState("");

  const toggle = async (type: "sports-team" | "sports-competition", id: string, isFollowing: boolean) => {
    try {
      const response = await fetch(isFollowing
        ? `/api/sports/follows?type=${type}&id=${encodeURIComponent(id)}`
        : "/api/sports/follows", {
        method: isFollowing ? "DELETE" : "POST",
        headers: isFollowing ? undefined : { "content-type": "application/json" },
        body: isFollowing ? undefined : JSON.stringify({ type, id }),
      });
      if (response.status === 401) {
        setMessage("Sign in to follow teams.");
        return;
      }
      if (!response.ok) throw new Error("Could not update team follow.");
      onUpdate(type, id, !isFollowing);
      setMessage(isFollowing ? "Team unfollowed." : "Team followed.");
    } catch {
      setMessage("Could not update team follow.");
    }
  };
  return (
    <div className="sports-match-follow-actions" aria-label={`Follow ${match.teams[0].name} or ${match.teams[1].name}`}>
      {match.teams.map((team) => (
        <button type="button" key={team.id} onClick={() => void toggle("sports-team", team.id, followedTeams.includes(team.id))}>
          {followedTeams.includes(team.id) ? "Following" : `Follow ${team.shortName}`}
        </button>
      ))}
      <button type="button" onClick={() => void toggle("sports-competition", match.competition.id, followedCompetitions.includes(match.competition.id))}>
      {followedCompetitions.includes(match.competition.id) ? "Following competition" : `Follow ${match.competition.name}`}
      </button>
      {message && <span role="status">{message}</span>}
    </div>
  );
}
