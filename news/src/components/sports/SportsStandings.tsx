"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";

type StandingsData = {
  competitions: Array<{ id: string; name: string }>;
  selectedCompetition: string | null;
  selectedSeason: string | null;
  seasons: string[];
  standings: Array<{
    teamId: string; team: string; played: number; won: number; drawn: number; lost: number;
    goalsFor: number; goalsAgainst: number; goalDifference: number; points: number;
  }>;
  totalMatches: number;
};

export default function SportsStandings({
  hideWhenNoData = false,
  title,
  className,
  style,
}: {
  hideWhenNoData?: boolean;
  title?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const [competition, setCompetition] = useState("");
  const [season, setSeason] = useState("");
  const [data, setData] = useState<StandingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const selectionPending = Boolean(data && (
    (competition && data.selectedCompetition !== competition) ||
    (season && data.selectedSeason !== season)
  ));
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (competition) params.set("competition", competition);
    if (season) params.set("season", season);
    fetch(`/api/sports/standings?${params}`, { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json() as StandingsData & { error?: string };
        if (!response.ok) throw new Error(result.error ?? "Standings are unavailable.");
        setError("");
        setData(result);
        if (!competition && result.selectedCompetition) setCompetition(result.selectedCompetition);
        if (!season && result.selectedSeason) setSeason(result.selectedSeason);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Standings are unavailable.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [competition, season]);

  if (hideWhenNoData && data && !selectionPending && !loading && !error && !data.standings.length) return null;

  return (
    <section className={[className, "sports-catalog-panel"].filter(Boolean).join(" ")} style={style} aria-live="polite">
      {title && <div className="section-head"><h2>{title}</h2><Link href="/sports/standings" className="more">Standings →</Link></div>}
      <div className="sports-filter-row">
        <label><span>Competition</span>
          <select value={competition || data?.selectedCompetition || ""} onChange={(event) => { setCompetition(event.target.value); setSeason(""); }}>
            {data?.competitions.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label><span>Season</span>
          <select value={season || data?.selectedSeason || ""} onChange={(event) => setSeason(event.target.value)}>
            {data?.seasons.map((item) => <option value={item} key={item}>{item}</option>)}
          </select>
        </label>
      </div>
      {(loading || selectionPending) && <p className="sports-state" role="status">Loading standings…</p>}
      {error && <p className="sports-data-error" role="alert">{error}</p>}
      {!loading && !selectionPending && !error && !data?.standings.length &&
        <p className="sports-state">No completed OpenFootball match results are available to calculate standings.</p>}
      {!selectionPending && !!data?.standings.length && (
        <div className="sports-table-scroll">
          <table className="sports-standings-table">
            <thead><tr><th scope="col">#</th><th scope="col">Team</th><th scope="col">P</th><th scope="col">W</th><th scope="col">D</th><th scope="col">L</th><th scope="col">GF</th><th scope="col">GA</th><th scope="col">GD</th><th scope="col">Pts</th></tr></thead>
            <tbody>{data.standings.map((row, index) => (
              <tr key={row.teamId}>
                <td>{index + 1}</td>
                <th scope="row"><Link href={`/sports/team/${encodeURIComponent(row.teamId)}?sport=football`}>{row.team}</Link></th>
                <td>{row.played}</td><td>{row.won}</td><td>{row.drawn}</td><td>{row.lost}</td>
                <td>{row.goalsFor}</td><td>{row.goalsAgainst}</td><td>{row.goalDifference}</td><td><strong>{row.points}</strong></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {data && !selectionPending && <p className="sports-last-updated">Calculated from {data.totalMatches} completed matches in imported datasets. Basic points only; competition-specific groupings and tie-break rules may differ.</p>}
    </section>
  );
}
