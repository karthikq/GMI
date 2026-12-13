"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import type { Sport, SportsMatch } from "@/lib/sports/types";

type HeadToHeadData = {
  team: { id: string; name: string; sport: Sport };
  headToHead: null | {
    opponentTeamId: string;
    played: number;
    wins: number;
    draws: number;
    losses: number;
    matches: SportsMatch[];
  };
};

export default function SportsHeadToHead({
  teamIds,
  sport,
  hideWhenNoData,
  className,
  style,
}: {
  teamIds: string[];
  sport: Sport;
  hideWhenNoData: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const first = teamIds[0] ?? "";
  const second = teamIds[1] ?? "";
  const [data, setData] = useState<HeadToHeadData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(Boolean(first && second && first !== second));
  const isCurrent = data?.team.id === first && data.headToHead?.opponentTeamId === second;

  useEffect(() => {
    if (!first || !second || first === second) return;
    const controller = new AbortController();
    fetch(`/api/sports/teams/${encodeURIComponent(first)}?sport=${sport}&opponent=${encodeURIComponent(second)}`, { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json() as HeadToHeadData & { error?: string };
        if (!response.ok) throw new Error(result.error ?? "Head-to-head records are unavailable.");
        setError("");
        setData(result);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Head-to-head records are unavailable.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [first, second, sport]);

  const isLoading = loading || (Boolean(first && second && first !== second) && !isCurrent && !error);
  if (hideWhenNoData && !isLoading && !error && data?.headToHead?.played === 0) return null;
  if (hideWhenNoData && !isLoading && !data && !error) return null;
  return (
    <section className={[className, "sports-statistics-block"].filter(Boolean).join(" ")} style={style} aria-live="polite">
      <h2>Head to head</h2>
      {isLoading && <p className="sports-state" role="status">Loading head-to-head records…</p>}
      {error && <p className="sports-data-error" role="alert">{error}</p>}
      {!first || !second
        ? <p className="sports-state">Choose two teams in the Section Layouts editor.</p>
        : data?.headToHead && <>
          <p>{data.team.name} v {data.headToHead.matches[0]?.teams.find((team) => team.id === second)?.name ?? "Opponent"} · {data.headToHead.played} completed matches · {data.headToHead.wins} wins · {data.headToHead.draws} draws/no-decisions · {data.headToHead.losses} losses</p>
          <ul className="sports-profile-match-list">{data.headToHead.matches.slice(0, 5).map((match) => (
            <li key={match.id}><Link href={`/sports/match/${encodeURIComponent(match.id)}?sport=${match.sport}`}>
              <span>{match.teams[0].name} {match.scores[0]?.value ?? match.scores[0]?.runs ?? ""} — {match.scores[1]?.value ?? match.scores[1]?.runs ?? ""} {match.teams[1].name}</span>
              <small>{match.competition.name} · {new Date(match.scheduledAt).toLocaleDateString()}</small>
            </Link></li>
          ))}</ul>
        </>}
    </section>
  );
}
