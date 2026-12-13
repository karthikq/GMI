"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Sport, SportsMatch } from "@/lib/sports/types";

type TeamProfileData = {
  team: { id: string; name: string; sport: Sport };
  matches: SportsMatch[];
  statistics: { matches: number; wins: number; losses: number };
  headToHead: null | { opponentTeamId: string; played: number; wins: number; draws: number; losses: number; matches: SportsMatch[] };
  page: number;
  totalPages: number;
};
type PlayerProfileData = {
  player: { id: string; name: string };
  statistics: { matches: number; runs: number; balls: number; fours: number; sixes: number; wickets: number; bowlingRuns: number; legalBalls: number };
  performances: Array<{ _id: string; matchId: string; scheduledAt: string; batting?: { runs: number; balls: number; fours: number; sixes: number }; bowling?: { legalBalls: number; runs: number; wickets: number } }>;
  page: number;
  totalPages: number;
};

function MatchList({ matches }: { matches: SportsMatch[] }) {
  return matches.length ? <ul className="sports-profile-match-list">{matches.map((match) => (
    <li key={match.id}>
      <Link href={`/sports/match/${encodeURIComponent(match.id)}?sport=${match.sport}`}>
        <span>{match.teams[0].name} {match.scores[0]?.value ?? match.scores[0]?.runs ?? ""} — {match.scores[1]?.value ?? match.scores[1]?.runs ?? ""} {match.teams[1].name}</span>
        <small>{match.competition.name} · {new Date(match.scheduledAt).toLocaleDateString()} · {match.statusText}</small>
      </Link>
    </li>
  ))}</ul> : <p className="sports-state">No match records are available for this profile.</p>;
}

export function SportsTeamProfile({ teamId, sport, opponentTeamId }: { teamId: string; sport: Sport; opponentTeamId?: string }) {
  const [data, setData] = useState<TeamProfileData | null>(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ sport, page: String(page) });
    if (opponentTeamId) query.set("opponent", opponentTeamId);
    fetch(`/api/sports/teams/${encodeURIComponent(teamId)}?${query}`, { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json() as TeamProfileData & { error?: string };
        if (!response.ok) throw new Error(result.error ?? "Team data is unavailable.");
        setError("");
        setData(result);
      })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Team data is unavailable."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [teamId, sport, opponentTeamId, page]);
  const profileIsCurrent = data?.team.id === teamId && data.page === page &&
    (opponentTeamId ? data.headToHead?.opponentTeamId === opponentTeamId : data.headToHead === null);
  return (
    <section className="sports-catalog-panel" aria-live="polite">
      {(loading || (!profileIsCurrent && !error)) && <p className="sports-state" role="status">Loading team records…</p>}
      {error && <p className="sports-data-error" role="alert">{error}</p>}
      {data && profileIsCurrent && <>
        <h2>Team record</h2>
        <p>{data.statistics.matches} completed matches · {data.statistics.wins} wins · {data.statistics.losses} losses</p>
        {data.headToHead && <p>Head to head: {data.headToHead.played} completed meetings · {data.headToHead.wins} wins · {data.headToHead.draws} draws/no-decisions · {data.headToHead.losses} losses</p>}
        <h2>Match history</h2><MatchList matches={data.matches} />
        {data.totalPages > 1 && <div className="sports-pagination">
          <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}>Previous</button>
          <span>Page {page} of {data.totalPages}</span>
          <button type="button" disabled={page >= data.totalPages || loading} onClick={() => setPage((value) => value + 1)}>Next</button>
        </div>}
      </>}
    </section>
  );
}

export function CricketPlayerProfile({ playerId }: { playerId: string }) {
  const [data, setData] = useState<PlayerProfileData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/sports/players/${encodeURIComponent(playerId)}`, { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json() as PlayerProfileData & { error?: string };
        if (!response.ok) throw new Error(result.error ?? "Player data is unavailable.");
        setData(result);
      })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Player data is unavailable."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [playerId]);
  return (
    <section className="sports-catalog-panel" aria-live="polite">
      {loading && <p className="sports-state" role="status">Loading player statistics…</p>}
      {error && <p className="sports-data-error" role="alert">{error}</p>}
      {data && <>
        <h2>Career figures in imported Cricsheet records</h2>
        <p>{data.statistics.matches} matches · {data.statistics.runs} runs · {data.statistics.wickets} wickets · {data.statistics.fours} fours · {data.statistics.sixes} sixes</p>
        <h2>Match performances</h2>
        <ul className="sports-profile-match-list">{data.performances.map((performance) => (
          <li key={performance._id}><Link href={`/sports/match/${encodeURIComponent(performance.matchId)}?sport=cricket`}>
            <span>{performance.batting ? `${performance.batting.runs} runs from ${performance.batting.balls} balls` : "No batting record"}{performance.bowling ? ` · ${performance.bowling.wickets}/${performance.bowling.runs}` : ""}</span>
            <small>{new Date(performance.scheduledAt).toLocaleDateString()}</small>
          </Link></li>
        ))}</ul>
      </>}
    </section>
  );
}
