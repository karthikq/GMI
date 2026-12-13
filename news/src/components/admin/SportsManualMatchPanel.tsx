"use client";

import { useCallback, useEffect, useState } from "react";
import type { SportsMatch } from "@/lib/sports/types";

type ManualRow = { match: SportsMatch; manualData: Record<string, unknown>; updatedAt: string };
const localInputTime = () => {
  const date = new Date(Date.now() + 60 * 60 * 1000);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
};

export default function SportsManualMatchPanel() {
  const [matches, setMatches] = useState<ManualRow[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [sport, setSport] = useState<"cricket" | "football">("cricket");
  const [teamNames, setTeamNames] = useState(["", ""]);
  const [playerNames, setPlayerNames] = useState(["", ""]);
  const [competition, setCompetition] = useState("");
  const [scheduledAt, setScheduledAt] = useState(localInputTime);
  const [venue, setVenue] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/admin/sports/manual?page=${page}`, { cache: "no-store" });
      const data = await response.json() as { matches?: ManualRow[]; totalPages?: number; error?: string };
      if (!response.ok) throw new Error(data.error ?? "Manual matches could not be loaded.");
      setMatches(data.matches ?? []);
      setTotalPages(data.totalPages ?? 1);
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Manual matches could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const createMatch = async (event: React.FormEvent) => {
    event.preventDefault();
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/admin/sports/manual", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          sport,
          competition,
          scheduledAt,
          venue,
          teams: teamNames.map((name, index) => ({
            name,
            players: playerNames[index].split(",").map((player) => player.trim()).filter(Boolean),
          })),
        }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Match could not be created.");
      setTeamNames(["", ""]);
      setPlayerNames(["", ""]);
      setMessage("Manual match created.");
      setPage(1);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Match could not be created.");
    }
  };

  return (
    <div className="sports-admin">
      {error && <p className="sports-data-error" role="alert">{error}</p>}
      {message && <p className="sports-admin-message" role="status">{message}</p>}

      <section className="sports-admin-section">
        <div className="section-head"><h2>Create live fixture</h2></div>
        <form className="sports-manual-create" onSubmit={(event) => void createMatch(event)}>
          <label>Sport<select value={sport} onChange={(event) => setSport(event.target.value as "cricket" | "football")}><option value="cricket">Cricket</option><option value="football">Football</option></select></label>
          <label>Competition<input required maxLength={100} value={competition} onChange={(event) => setCompetition(event.target.value)} /></label>
          <label>Scheduled start<input required type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} /></label>
          <label>Venue<input maxLength={120} value={venue} onChange={(event) => setVenue(event.target.value)} /></label>
          {teamNames.map((name, index) => (
            <div className="sports-manual-team-fields" key={index}>
              <label>Team {index + 1}<input required maxLength={80} value={name} onChange={(event) => setTeamNames((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} /></label>
              <label>Players (comma-separated)<input maxLength={2000} value={playerNames[index]} onChange={(event) => setPlayerNames((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} /></label>
            </div>
          ))}
          <button type="submit">Create match</button>
        </form>
      </section>

      <section className="sports-admin-section">
        <div className="section-head"><h2>Editor-managed matches</h2><button type="button" onClick={() => void load()}>Reload</button></div>
        {loading ? <p role="status">Loading matches…</p> : matches.length ? matches.map((row) => (
          <ManualMatchCard key={row.match.id} row={row} onUpdated={load} onMessage={setMessage} onError={setError} />
        )) : <p className="side-note">No editor-managed matches yet.</p>}
        {totalPages > 1 && <nav className="sports-pagination" aria-label="Manual match pages">
          <button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
          <span>Page {page} of {totalPages}</span>
          <button type="button" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>Next</button>
        </nav>}
      </section>
    </div>
  );
}

function ManualMatchCard({
  row,
  onUpdated,
  onMessage,
  onError,
}: {
  row: ManualRow;
  onUpdated: () => Promise<void>;
  onMessage: (value: string) => void;
  onError: (value: string) => void;
}) {
  const { match } = row;
  const [teamId, setTeamId] = useState(match.teams[0].id);
  const [batter, setBatter] = useState("");
  const [bowler, setBowler] = useState("");
  const [nonStriker, setNonStriker] = useState("");
  const [runs, setRuns] = useState(0);
  const [extraType, setExtraType] = useState("");
  const [extraRuns, setExtraRuns] = useState(0);
  const [wicket, setWicket] = useState(false);
  const [dismissedPlayer, setDismissedPlayer] = useState("");
  const [wicketKind, setWicketKind] = useState("bowled");
  const [minute, setMinute] = useState(match.minute ?? 0);
  const [eventType, setEventType] = useState("goal");
  const [description, setDescription] = useState("");
  const [player, setPlayer] = useState("");
  const [assist, setAssist] = useState("");
  const [comment, setComment] = useState("");
  const [result, setResult] = useState("");
  const players = row.manualData.teamPlayers as Record<string, string[]> | undefined;
  const activeInnings = row.manualData.cricket && typeof row.manualData.cricket === "object"
    ? Number((row.manualData.cricket as { currentInnings?: number }).currentInnings ?? -1)
    : -1;

  const send = async (action: string, values: Record<string, unknown> = {}) => {
    onError("");
    onMessage("");
    try {
      const response = await fetch(`/api/admin/sports/manual/${encodeURIComponent(match.id)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, ...values }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Match update failed.");
      onMessage("Match updated.");
      await onUpdated();
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Match update failed.");
    }
  };

  return (
    <article className="sports-manual-match">
      <div className="section-head">
        <div><h3>{match.teams[0].name} vs {match.teams[1].name}</h3><p>{match.competition.name} · {match.statusText} · {new Date(row.updatedAt).toLocaleString()}</p></div>
        <span className={`sports-match-state ${match.state}`}>{match.state === "live" && <i aria-hidden="true" />}{match.state}</span>
      </div>
      <div className="sports-manual-actions">
        {match.state === "upcoming" && <button type="button" onClick={() => void send("start")}>Start match</button>}
        {match.state === "live" && (
          <>
            <label>Team<select value={teamId} onChange={(event) => setTeamId(event.target.value)}>{match.teams.map((team) => <option value={team.id} key={team.id}>{team.name}</option>)}</select></label>
            {match.sport === "cricket" ? (
              <>
                {activeInnings < 0 && <button type="button" onClick={() => void send("start-innings", { teamId })}>Start innings</button>}
                {activeInnings >= 0 && <>
                  <label>Batter<input value={batter} onChange={(event) => setBatter(event.target.value)} /></label>
                  <label>Non-striker<input value={nonStriker} onChange={(event) => setNonStriker(event.target.value)} /></label>
                  <label>Bowler<input value={bowler} onChange={(event) => setBowler(event.target.value)} /></label>
                  <label>Runs<select value={runs} onChange={(event) => setRuns(Number(event.target.value))}>{[0, 1, 2, 3, 4, 5, 6].map((value) => <option value={value} key={value}>{value}</option>)}</select></label>
                  <label>Extra<select value={extraType} onChange={(event) => setExtraType(event.target.value)}><option value="">None</option><option value="wide">Wide</option><option value="noball">No-ball</option><option value="byes">Byes</option><option value="legbyes">Leg-byes</option></select></label>
                  <label>Extra runs<input type="number" min={0} max={6} value={extraRuns} onChange={(event) => setExtraRuns(Number(event.target.value))} /></label>
                  <label><input type="checkbox" checked={wicket} onChange={(event) => setWicket(event.target.checked)} /> Wicket</label>
                  {wicket && <>
                    <label>Dismissed player<input value={dismissedPlayer} onChange={(event) => setDismissedPlayer(event.target.value)} /></label>
                    <label>Dismissal<select value={wicketKind} onChange={(event) => setWicketKind(event.target.value)}>{["bowled", "caught", "caught and bowled", "hit wicket", "lbw", "stumped", "run out", "retired hurt"].map((kind) => <option key={kind}>{kind}</option>)}</select></label>
                  </>}
                  <button type="button" onClick={() => void send("delivery", { batter, bowler, nonStriker, runs, extraType, extraRuns, wicket, dismissedPlayer, wicketKind })}>Record delivery</button>
                  <button type="button" onClick={() => void send("undo-delivery")}>Undo last delivery</button>
                  <button type="button" onClick={() => void send("end-innings")}>End innings</button>
                </>}
              </>
            ) : <>
              <label>Minute<input type="number" min={0} max={130} value={minute} onChange={(event) => setMinute(Number(event.target.value))} /></label>
              <button type="button" onClick={() => void send("minute", { minute })}>Update minute</button>
              <label>Event<select value={eventType} onChange={(event) => setEventType(event.target.value)}><option value="goal">Goal</option><option value="yellow-card">Yellow card</option><option value="red-card">Red card</option><option value="substitution">Substitution</option></select></label>
              <label>Event note<input value={description} onChange={(event) => setDescription(event.target.value)} /></label>
              <label>Player<input value={player} onChange={(event) => setPlayer(event.target.value)} /></label>
              {eventType === "goal" && <label>Assist<input value={assist} onChange={(event) => setAssist(event.target.value)} /></label>}
              <button type="button" onClick={() => void send("football-event", { teamId, minute, type: eventType, description, player, assist })}>Record event</button>
              <button type="button" onClick={() => void send("half-time")}>Half-time</button>
            </>}
            <label>Commentary<input value={comment} onChange={(event) => setComment(event.target.value)} /></label>
            <button type="button" onClick={() => void send("commentary", { text: comment })}>Publish commentary</button>
            <label>Result<select value={result} onChange={(event) => setResult(event.target.value)}><option value="">Draw / no winner</option>{match.teams.map((team) => <option value={team.id} key={team.id}>{team.name} won</option>)}</select></label>
            <button type="button" onClick={() => void send("finish", { winnerTeamId: result, result: result ? `${match.teams.find((team) => team.id === result)?.name} won` : "Match drawn" })}>End match</button>
          </>)}
      </div>
      {match.scores.map((score) => <p className="sports-card-note" key={score.label}>{score.label}: {match.sport === "football" ? score.value ?? "0" : `${score.runs ?? 0}/${score.wickets ?? 0} (${score.overs ?? 0})`}</p>)}
      {(players?.[teamId] ?? []).length > 0 && <p className="side-note">Roster: {players?.[teamId]?.join(", ")}</p>}
    </article>
  );
}
