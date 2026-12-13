"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type PredictionRow = {
  matchId: string;
  sport: string;
  teamName: string;
  matchName: string;
  matchState: string;
  correct?: boolean;
  createdAt: string;
};

export default function PredictionHistory() {
  const [rows, setRows] = useState<PredictionRow[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    fetch("/api/sports/predictions")
      .then(async (response) => {
        if (response.status === 401) return { predictions: [] as PredictionRow[] };
        const data = await response.json() as { predictions?: PredictionRow[]; error?: string };
        if (!response.ok) throw new Error(data.error ?? "Prediction history unavailable.");
        return data;
      })
      .then((data) => { if (active) setRows(data.predictions ?? []); })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Prediction history unavailable."); });
    return () => { active = false; };
  }, []);

  if (error || !rows.length) return null;
  return (
    <section className="section-block sports-prediction-history">
      <div className="section-head"><h2>Fan prediction history</h2><span>{rows.filter((row) => row.correct).length} correct picks</span></div>
      <ul>{rows.slice(0, 10).map((row, index) => (
        <li key={`${row.matchId}-${index}`}>
          <div><b>{row.matchName}</b><small>Your pick: {row.teamName} · {row.sport}</small></div>
          <span>{row.correct ? "Correct prediction badge" : row.matchState === "completed" ? "Result unavailable" : "Pending"}</span>
          {row.matchState !== "unknown" && <Link href={`/sports/match/${encodeURIComponent(row.matchId)}?sport=${row.sport}`}>Match</Link>}
        </li>
      ))}</ul>
    </section>
  );
}
