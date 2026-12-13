"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import type { Sport } from "@/lib/sports/types";
import SportsStandings from "./SportsStandings";

type PlayerRank = { playerId: string; name: string; matches: number; runs: number; wickets: number };
type Rankings = { batting: PlayerRank[]; bowling: PlayerRank[] };

export default function SportsStatisticsBlock({
  sport,
  title,
  hideWhenNoData,
  className,
  style,
}: {
  sport: Sport;
  title: string;
  hideWhenNoData: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const [rankings, setRankings] = useState<Rankings | null>(null);
  const [loading, setLoading] = useState(sport === "cricket");
  const [error, setError] = useState("");

  useEffect(() => {
    if (sport !== "cricket") return;
    const controller = new AbortController();
    fetch("/api/sports/statistics?sport=cricket", { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json() as Rankings & { error?: string };
        if (!response.ok) throw new Error(result.error ?? "Cricket statistics are unavailable.");
        setError("");
        setRankings(result);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Cricket statistics are unavailable.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [sport]);

  if (sport === "football") {
    return <SportsStandings title={title} hideWhenNoData={hideWhenNoData} className={`${className ?? ""} sports-statistics-block`} style={style} />;
  }
  if (hideWhenNoData && !loading && !error && rankings && !rankings.batting.length && !rankings.bowling.length) return null;
  return (
    <section className={[className, "sports-statistics-block"].filter(Boolean).join(" ")} style={style} aria-live="polite">
      <h2>{title}</h2>
      {loading && <p className="sports-state" role="status">Loading cricket statistics…</p>}
      {error && <p className="sports-data-error" role="alert">{error}</p>}
      {!loading && !error && rankings && !rankings.batting.length && !rankings.bowling.length &&
        <p className="sports-state">No imported player statistics are available.</p>}
      {rankings && (
        <div className="sports-detail-columns">
          <div><h3>Most runs</h3><ol className="sports-ranking-list">{rankings.batting.map((player) => (
            <li key={player.playerId}><Link href={`/sports/player/${encodeURIComponent(player.playerId)}`}>{player.name}</Link><b>{player.runs}</b></li>
          ))}</ol></div>
          <div><h3>Most wickets</h3><ol className="sports-ranking-list">{rankings.bowling.map((player) => (
            <li key={player.playerId}><Link href={`/sports/player/${encodeURIComponent(player.playerId)}`}>{player.name}</Link><b>{player.wickets}</b></li>
          ))}</ol></div>
        </div>
      )}
      <p className="sports-source-attribution">Historical statistics from Cricsheet, licensed under <a href="https://opendatacommons.org/licenses/by/1.0/" target="_blank" rel="noreferrer">ODC Attribution 1.0</a>.</p>
    </section>
  );
}
