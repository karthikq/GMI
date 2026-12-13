"use client";

import { useEffect, useState } from "react";
import type { SportsMatch } from "@/lib/sports/types";

type Summary = {
  total: number;
  votes: Record<string, { count: number; percentage: number }>;
  prediction: { teamId: string; teamName: string } | null;
  open: boolean;
};

export default function FanPrediction({ match }: { match: SportsMatch }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const refresh = async () => {
    const response = await fetch(`/api/sports/predictions?matchId=${encodeURIComponent(match.id)}&sport=${match.sport}`, { cache: "no-store" });
    const result = await response.json() as Summary & { error?: string };
    if (!response.ok) throw new Error(result.error ?? "Predictions unavailable.");
    setSummary(result);
  };
  useEffect(() => {
    let active = true;
    fetch(`/api/sports/predictions?matchId=${encodeURIComponent(match.id)}&sport=${match.sport}`, { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as Summary & { error?: string };
        if (!response.ok) throw new Error(result.error ?? "Predictions unavailable.");
        return result;
      })
      .then((result) => { if (active) setSummary(result); })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Predictions unavailable."); });
    return () => { active = false; };
  }, [match.id, match.sport]);

  const predict = async (teamId: string) => {
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/sports/predictions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ matchId: match.id, sport: match.sport, teamId }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Prediction could not be saved.");
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Prediction could not be saved.");
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="sports-prediction">
      <div className="section-head"><h2>Fan prediction</h2><span>No betting. No prizes.</span></div>
      <p className="sports-prediction-total">{summary?.total ?? 0} community predictions</p>
      <div className="sports-prediction-options">
        {match.teams.map((team) => {
          const vote = summary?.votes[team.id];
          return (
            <div className="sports-prediction-option" key={team.id}>
              {summary?.prediction ? (
                <span>{team.name} <b>{vote?.percentage ?? 0}%</b></span>
              ) : summary?.open ? (
                <button type="button" disabled={pending} onClick={() => void predict(team.id)}>
                  Predict {team.name}{vote ? ` · ${vote.percentage}%` : ""}
                </button>
              ) : (
                <span>{team.name} <b>{vote?.percentage ?? 0}%</b></span>
              )}
              {summary?.prediction?.teamId === team.id && <small>Your pick</small>}
            </div>
          );
        })}
      </div>
      {summary && !summary.open && <p className="side-note">Predictions closed when the match started.</p>}
      {error && <p className="sports-data-error" role="status">{error}</p>}
      <p className="sports-prediction-disclaimer">One prediction per signed-in reader. This is a community poll, not betting.</p>
    </section>
  );
}
