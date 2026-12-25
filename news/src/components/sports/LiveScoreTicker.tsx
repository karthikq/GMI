"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Sport, SportsMatch } from "@/lib/sports/types";
import { formatTeamScore } from "@/lib/sports/format";

function MatchTickerCard({ match, stale }: { match: SportsMatch; stale: boolean }) {
  return (
    <Link href={`/sports/match/${encodeURIComponent(match.id)}?sport=${match.sport}`} className="sports-ticker-card">
      <span className="sports-ticker-competition">{match.competition.name}</span>
      <span className="sports-ticker-teams">
        {match.teams.map((team, index) => (
          <span key={team.id} className="sports-ticker-team">
            {team.logo && <img src={team.logo} alt={`${team.name} team logo`} width="20" height="20" loading="lazy" />}
            {team.shortName}
            <b>{formatTeamScore(match, index)}</b>
          </span>
        ))}
      </span>
      <span className="sports-ticker-status">{!stale && match.state === "live" && <i aria-hidden="true" />}{stale ? "Delayed · " : ""}{match.state === "upcoming" ? `Starts ${new Date(match.scheduledAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : match.statusText}</span>
    </Link>
  );
}

export default function LiveScoreTicker({
  sports = ["cricket", "football"],
  maximumMatches = 6,
  refreshIntervalSeconds = 60,
  className = "",
}: {
  sports?: Sport[];
  maximumMatches?: number;
  refreshIntervalSeconds?: number;
  className?: string;
}) {
  const [matches, setMatches] = useState<SportsMatch[]>([]);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const responses = await Promise.all(sports.flatMap((sport) =>
          (["live", "upcoming"] as const).map((status) =>
            fetch(`/api/sports/matches?sport=${sport}&status=${status}`, { cache: "no-store" }),
          ),
        ));
        const feeds = await Promise.all(responses.map(async (response) => {
          if (!response.ok) return null;
          return response.json() as Promise<{ matches: SportsMatch[]; lastUpdated: string; stale: boolean }>;
        }));
        if (!active) return;
        const available = feeds.filter((feed): feed is NonNullable<typeof feed> => feed !== null);
        const nextMatches = available.flatMap((feed) => feed.matches)
          .sort((a, b) => {
            if (a.state !== b.state) return a.state === "live" ? -1 : 1;
            return Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt);
          })
          .slice(0, maximumMatches);
        setMatches(nextMatches);
        setUpdatedAt(available.map((feed) => feed.lastUpdated).sort().at(-1) ?? null);
        setStale(available.some((feed) => feed.stale));
        if (active && nextMatches.some((match) => match.state === "live")) {
          timer = setTimeout(load, Math.max(15, refreshIntervalSeconds) * 1000);
        }
      } catch {
        if (active) setMatches([]);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        clearTimeout(timer);
        void load();
      } else {
        clearTimeout(timer);
      }
    };
    void load();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [sports, maximumMatches, refreshIntervalSeconds]);

  if (!matches.length) return null;
  return (
    <section className={`sports-ticker ${className}`} aria-label="Live sports scores">
      <div className="sports-ticker-label"><i aria-hidden="true" />Live scores</div>
      <div className="sports-ticker-scroll">
        {matches.map((match) => <MatchTickerCard key={`${match.sport}:${match.id}`} match={match} stale={stale} />)}
      </div>
      {updatedAt && <span className="sports-ticker-updated">{stale ? "Delayed · " : ""}Updated {new Date(updatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>}
    </section>
  );
}
