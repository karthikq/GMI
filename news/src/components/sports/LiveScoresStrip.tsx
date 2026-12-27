"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  fetchPublicSportsConfig,
  fetchSportData,
  HIGHLIGHTLY_SPORTS,
  type HighlightlySport,
} from "@/lib/sportsApi";
import { formatMatchTimeIST, normalizeHighlightlyMatches, todayInIST, type HighlightlyMatchCard } from "@/lib/highlightlyMatches";
import styles from "./LiveScoresStrip.module.css";

const SPORT_IDS = new Set<string>(HIGHLIGHTLY_SPORTS.map((sport) => sport.id));
const PRIORITY: HighlightlySport[] = ["cricket", "football"];

function isSupportedSport(value: string): value is HighlightlySport {
  return SPORT_IDS.has(value);
}

function ScoreCard({ match }: { match: HighlightlyMatchCard }) {
  const search = new URLSearchParams({ sport: match.sport, matchId: match.id });
  return (
    <Link className={styles.card} href={`/sports/match-centre?${search.toString()}`}>
      <div className={styles.meta}>
        <span className={styles.competition} title={match.competition}>{match.competition}</span>
        <span className={`${styles.status} ${styles[`status_${match.state}`]} ${match.status === "LIVE" ? styles.live : ""}`}>
          {match.status === "LIVE" && <i aria-hidden="true" />}
          {match.status}
        </span>
      </div>
      <p className={styles.time}>{formatMatchTimeIST(match.scheduledAt)}</p>
      <div className={styles.team}>
        <span className={styles.teamIdentity}>
          {match.homeLogo && <Image src={match.homeLogo} alt="" width={24} height={24} unoptimized />}
          <span title={match.homeName}>{match.homeCode || match.homeName}</span>
        </span>
        <strong>{match.homeScore}</strong>
      </div>
      <div className={styles.team}>
        <span className={styles.teamIdentity}>
          {match.awayLogo && <Image src={match.awayLogo} alt="" width={24} height={24} unoptimized />}
          <span title={match.awayName}>{match.awayCode || match.awayName}</span>
        </span>
        <strong>{match.awayScore}</strong>
      </div>
    </Link>
  );
}

export default function LiveScoresStrip({ activeSport = "overview" }: { activeSport?: string }) {
  const [matches, setMatches] = useState<HighlightlyMatchCard[]>([]);
  const [loading, setLoading] = useState(true);
  const rail = useRef<HTMLDivElement>(null);
  const supported = activeSport === "overview" || isSupportedSport(activeSport);

  useEffect(() => {
    const controller = new AbortController();
    let current = true;

    async function load() {
      setLoading(true);
      setMatches([]);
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
          .slice(0, 16));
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
      <div className={styles.rail} ref={rail} aria-label="Today's sports matches">
        {loading
          ? Array.from({ length: 3 }, (_, index) => <div className={styles.skeleton} key={index} aria-hidden="true" />)
          : matches.map((match) => <ScoreCard key={`${match.sport}:${match.id}`} match={match} />)}
      </div>
    </section>
  );
}
