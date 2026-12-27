"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  fetchPublicSportsConfig,
  fetchSportData,
  HIGHLIGHTLY_SPORTS,
  type HighlightlySport,
} from "@/lib/sportsApi";
import {
  formatMatchTimeIST,
  normalizeHighlightlyMatches,
  normalizeHighlightlyPlayers,
  todayInIST,
  type HighlightlyMatchCard,
  type HighlightlyPlayer,
} from "@/lib/highlightlyMatches";
import styles from "./LiveScoresStrip.module.css";

const SPORT_IDS = new Set<string>(HIGHLIGHTLY_SPORTS.map((sport) => sport.id));
const PRIORITY: HighlightlySport[] = ["cricket", "football"];
type SelectedTeam = { sport: HighlightlySport; id: string; name: string };
type ErrorPayload = { error?: string };

function isSupportedSport(value: string): value is HighlightlySport {
  return SPORT_IDS.has(value);
}

function TeamRow({
  name,
  code,
  logo,
  score,
  teamId,
  selected,
  onSelect,
}: {
  name: string;
  code: string;
  logo?: string;
  score: string;
  teamId: string;
  selected: boolean;
  onSelect: () => void;
}) {
  const contents = (
    <>
      <span className={styles.teamIdentity}>
        {logo
          ? <Image src={logo} alt="" width={24} height={24} unoptimized />
          : <span className={styles.monogram} aria-hidden="true">{code.slice(0, 3)}</span>}
        <span title={name}>{code || name}</span>
      </span>
      {score && <strong>{score}</strong>}
    </>
  );
  return teamId ? (
    <button
      type="button"
      className={`${styles.team} ${styles.teamButton} ${selected ? styles.teamSelected : ""}`}
      aria-pressed={selected}
      aria-label={`Show ${name} players`}
      onClick={onSelect}
    >
      {contents}
    </button>
  ) : (
    <div className={styles.team}>{contents}</div>
  );
}

function ScoreCard({
  match,
  selectedTeamId,
  onSelectTeam,
}: {
  match: HighlightlyMatchCard;
  selectedTeamId?: string;
  onSelectTeam: (team: SelectedTeam) => void;
}) {
  const search = new URLSearchParams({ sport: match.sport, matchId: match.id });
  return (
    <article className={styles.card}>
      <Link className={styles.matchLink} href={`/sports/match-centre?${search.toString()}`}>
        <div className={styles.meta}>
          <span className={styles.competition} title={match.competition}>{match.competition}</span>
          <span className={`${styles.status} ${styles[`status_${match.state}`]} ${match.status === "LIVE" ? styles.live : ""}`}>
            {match.status === "LIVE" && <i aria-hidden="true" />}
            {match.status}{match.status === "LIVE" && match.statusDetail ? ` · ${match.statusDetail}` : ""}
          </span>
        </div>
        <p className={styles.time}>{formatMatchTimeIST(match.scheduledAt)}</p>
      </Link>
      <TeamRow
        name={match.homeName}
        code={match.homeCode}
        logo={match.homeLogo}
        score={match.homeScore}
        teamId={match.homeTeamId}
        selected={selectedTeamId === match.homeTeamId}
        onSelect={() => onSelectTeam({ sport: match.sport, id: match.homeTeamId, name: match.homeName })}
      />
      <TeamRow
        name={match.awayName}
        code={match.awayCode}
        logo={match.awayLogo}
        score={match.awayScore}
        teamId={match.awayTeamId}
        selected={selectedTeamId === match.awayTeamId}
        onSelect={() => onSelectTeam({ sport: match.sport, id: match.awayTeamId, name: match.awayName })}
      />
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
          setError(reason instanceof Error ? reason.message : "Could not load players for this team.");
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
          <span>Team squad</span>
          <h3 id="team-players-title">{team.name}</h3>
        </div>
        <button type="button" onClick={onClose} aria-label="Close team players">×</button>
      </header>
      {loading && <p className={styles.playersState} role="status">Loading players…</p>}
      {error && <p className={styles.playersError} role="alert">{error}</p>}
      {!loading && !error && loaded && players.length === 0 && (
        <p className={styles.playersState}>No player roster is available for this team.</p>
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

export default function LiveScoresStrip({ activeSport = "overview" }: { activeSport?: string }) {
  const [matches, setMatches] = useState<HighlightlyMatchCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedLeague, setSelectedLeague] = useState("all");
  const [selectedTeam, setSelectedTeam] = useState<SelectedTeam | null>(null);
  const rail = useRef<HTMLDivElement>(null);
  const leagueFilters = useRef<HTMLElement>(null);
  type DragState = {
    pointerId: number;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
  };
  const leagueDrag = useRef<DragState | null>(null);
  const matchDrag = useRef<DragState | null>(null);
  const suppressLeagueClick = useRef(false);
  const suppressMatchClick = useRef(false);
  const supported = activeSport === "overview" || isSupportedSport(activeSport);
  const leagueOptions = useMemo(
    () => {
      if (!isSupportedSport(activeSport)) return [];
      const options = new Map<string, { name: string; logo?: string }>();
      for (const match of matches) {
        if (match.competitionId && !options.has(match.competitionId)) {
          options.set(match.competitionId, { name: match.competition, logo: match.competitionLogo });
        }
      }
      return [...options.entries()]
        .map(([id, league]) => ({ id, ...league }))
        .sort((left, right) => left.name.localeCompare(right.name));
    },
    [activeSport, matches],
  );
  const visibleMatches = selectedLeague === "all"
    ? matches
    : matches.filter((match) => match.competitionId === selectedLeague);

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      for (const [dragRef, element] of [
        [leagueDrag, leagueFilters.current],
        [matchDrag, rail.current],
      ] as const) {
        const drag = dragRef.current;
        if (!drag || !element || event.pointerId !== drag.pointerId) continue;
        const delta = event.clientX - drag.startX;
        if (!drag.moved && Math.abs(delta) < 5) return;
        drag.moved = true;
        event.preventDefault();
        element.scrollLeft = drag.startScrollLeft - delta;
        element.classList.add(styles.dragging);
        return;
      }
    };
    const finishDrag = (event: PointerEvent) => {
      for (const [dragRef, element, suppressClick] of [
        [leagueDrag, leagueFilters.current, suppressLeagueClick],
        [matchDrag, rail.current, suppressMatchClick],
      ] as const) {
        const drag = dragRef.current;
        if (!drag || event.pointerId !== drag.pointerId) continue;
        dragRef.current = null;
        element?.classList.remove(styles.dragging);
        if (drag.moved) {
          suppressClick.current = true;
          window.setTimeout(() => { suppressClick.current = false; }, 0);
        }
        return;
      }
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", finishDrag);
    window.addEventListener("pointercancel", finishDrag);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", finishDrag);
      window.removeEventListener("pointercancel", finishDrag);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let current = true;

    async function load() {
      setLoading(true);
      setMatches([]);
      setSelectedLeague("all");
      setSelectedTeam(null);
      if (!supported) {
        setLoading(false);
        return;
      }

      try {
        const config = await fetchPublicSportsConfig(controller.signal);
        if (!current || !config.enabled) return;
        const enabled = config.sports.filter((sport) => sport.enabled && isSupportedSport(sport.id));
        const requested = activeSport === "overview"
          ? enabled
            .map((sport) => sport.id)
            .sort((left, right) => {
              const leftPriority = PRIORITY.indexOf(left);
              const rightPriority = PRIORITY.indexOf(right);
              return (leftPriority < 0 ? PRIORITY.length : leftPriority) -
                (rightPriority < 0 ? PRIORITY.length : rightPriority);
            })
          : enabled.some((sport) => sport.id === activeSport)
            ? [activeSport as HighlightlySport]
            : [];
        if (!requested.length) return;

        const date = todayInIST();
        const responses = await Promise.all(requested.map(async (sport) => {
          try {
            const response = await fetchSportData(sport, "matches", { date }, { signal: controller.signal });
            return response.ok ? normalizeHighlightlyMatches(response.data, sport) : [];
          } catch {
            return [];
          }
        }));
        if (!current) return;

        const priority = (state: HighlightlyMatchCard["state"]) =>
          state === "live" ? 0 : state === "upcoming" ? 1 : 2;
        setMatches(responses.flat()
          .sort((left, right) => priority(left.state) - priority(right.state) ||
            (left.scheduledAt ?? "").localeCompare(right.scheduledAt ?? ""))
          .slice(0, activeSport !== "overview" ? 60 : 16));
      } catch {
        if (current && !controller.signal.aborted) setMatches([]);
      } finally {
        if (current) setLoading(false);
      }
    }

    void load();
    return () => {
      current = false;
      controller.abort();
    };
  }, [activeSport, supported]);

  if (!supported || (!loading && !matches.length)) return null;

  return (
    <section className={styles.strip} aria-labelledby="live-scores-title" aria-busy={loading}>
      <header className={styles.heading}>
        <div className={styles.headingCopy}>
          <span className={styles.liveMark}><i aria-hidden="true" /> Live scores</span>
          <h2 id="live-scores-title">On the field today</h2>
        </div>
        <div className={styles.controls}>
          <Link href="/sports/match-centre">Match Centre <span aria-hidden="true">→</span></Link>
          <div className={styles.arrows} aria-label="Scroll match cards">
            <button type="button" aria-label="Scroll matches left" onClick={() => rail.current?.scrollBy({ left: -320, behavior: "smooth" })}>←</button>
            <button type="button" aria-label="Scroll matches right" onClick={() => rail.current?.scrollBy({ left: 320, behavior: "smooth" })}>→</button>
          </div>
        </div>
      </header>
      {leagueOptions.length > 1 && (
        <nav
          className={styles.leagueFilters}
          aria-label={`Filter ${activeSport} matches by league`}
          ref={leagueFilters}
          onPointerDown={(event) => {
            if (event.pointerType !== "mouse" || event.button !== 0) return;
            leagueDrag.current = {
              pointerId: event.pointerId,
              startX: event.clientX,
              startScrollLeft: event.currentTarget.scrollLeft,
              moved: false,
            };
          }}
          onClickCapture={(event) => {
            if (!suppressLeagueClick.current) return;
            event.preventDefault();
            event.stopPropagation();
            suppressLeagueClick.current = false;
          }}
        >
          <button
            type="button"
            className={selectedLeague === "all" ? styles.leagueFilterActive : ""}
            aria-pressed={selectedLeague === "all"}
            onClick={() => setSelectedLeague("all")}
          >All leagues</button>
          {leagueOptions.map((league) => (
            <button
              type="button"
              key={league.name}
              className={selectedLeague === league.id ? styles.leagueFilterActive : ""}
              aria-pressed={selectedLeague === league.id}
              onClick={() => setSelectedLeague(league.id)}
            >
              {league.logo && (
                <Image
                  src={league.logo}
                  alt=""
                  aria-hidden="true"
                  width={24}
                  height={24}
                  unoptimized
                />
              )}
              {league.name}
            </button>
          ))}
        </nav>
      )}
      <div
        className={styles.rail}
        ref={rail}
        aria-label="Today's sports matches"
        onPointerDown={(event) => {
          if (event.pointerType !== "mouse" || event.button !== 0) return;
          matchDrag.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startScrollLeft: event.currentTarget.scrollLeft,
            moved: false,
          };
        }}
        onClickCapture={(event) => {
          if (!suppressMatchClick.current) return;
          event.preventDefault();
          event.stopPropagation();
          suppressMatchClick.current = false;
        }}
      >
        {loading
          ? Array.from({ length: 3 }, (_, index) => <div className={styles.skeleton} key={index} aria-hidden="true" />)
          : visibleMatches.map((match) => (
              <ScoreCard
                key={`${match.sport}:${match.id}`}
                match={match}
                selectedTeamId={selectedTeam?.sport === match.sport ? selectedTeam.id : undefined}
                onSelectTeam={(team) => setSelectedTeam(team)}
              />
            ))}
      </div>
      {selectedTeam && (
        <TeamPlayers
          key={`${selectedTeam.sport}:${selectedTeam.id}`}
          team={selectedTeam}
          onClose={() => setSelectedTeam(null)}
        />
      )}
    </section>
  );
}
