import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fetchSectionBundle } from "@/lib/queries";
import { getSportsMatchById } from "@/lib/sports/service";
import { isSport, type MatchEvent, type SportsMatch } from "@/lib/sports/types";
import { formatTeamScore } from "@/lib/sports/format";
import FanPrediction from "@/components/sports/FanPrediction";
import { sportsDataEnabled } from "@/lib/sports/feature";

export const metadata: Metadata = { title: "Match Centre" };

function CricketDetails({ match }: { match: SportsMatch }) {
  const innings = match.scores;
  const commentary = Array.isArray(match.details?.commentary) ? match.details.commentary : [];
  const fallOfWickets = Array.isArray(match.details?.fallOfWickets) ? match.details.fallOfWickets : [];
  const partnerships = Array.isArray(match.details?.partnerships) ? match.details.partnerships : [];
  const scorecard = Array.isArray(match.details?.scorecard) ? match.details.scorecard : [];
  return (
    <div className="sports-detail-columns">
      <section className="sports-detail-panel">
        <h2>Batting scorecard</h2>
        {innings.length ? innings.map((item) => (
          <div className="sports-scorecard-row" key={item.label}>
            <b>{item.label}</b><span>{item.runs ?? "—"}/{item.wickets ?? "—"}</span><span>{item.overs === undefined ? "Overs unavailable" : `${item.overs} overs`}</span>
          </div>
        )) : <p className="side-note">Batting scorecard is not supplied by this feed.</p>}
        {scorecard.length ? scorecard.map((raw, index) => {
          const entry = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
          const batters = Array.isArray(entry.batting) ? entry.batting as Array<Record<string, unknown>> : [];
          const bowlers = Array.isArray(entry.bowling) ? entry.bowling as Array<Record<string, unknown>> : [];
          return (
            <div className="sports-cricket-innings" key={index}>
              <h3>{String(entry.battingTeam ?? `Innings ${index + 1}`)}</h3>
              {batters.map((batter, batterIndex) => (
                <p className="sports-cricket-stat-line" key={`batter-${batterIndex}`}>
                  {typeof batter.playerId === "string"
                    ? <Link href={`/sports/player/${encodeURIComponent(batter.playerId)}`}>{String(batter.player ?? "Batter")}</Link>
                    : <span>{String(batter.player ?? "Batter")}</span>}
                  <b>{String(batter.runs ?? 0)}</b>
                  <small>{String(batter.balls ?? 0)} balls · {String(batter.fours ?? 0)}×4 · {String(batter.sixes ?? 0)}×6 · {String(batter.dismissal ?? "not out")}</small>
                </p>
              ))}
              {bowlers.map((bowler, bowlerIndex) => (
                <p className="sports-cricket-stat-line" key={`bowler-${bowlerIndex}`}>
                  {typeof bowler.playerId === "string"
                    ? <Link href={`/sports/player/${encodeURIComponent(bowler.playerId)}`}>{String(bowler.player ?? "Bowler")}</Link>
                    : <span>{String(bowler.player ?? "Bowler")}</span>}
                  <b>{String(bowler.wickets ?? 0)}/{String(bowler.runs ?? 0)}</b>
                  <small>{String(bowler.overs ?? 0)} overs</small>
                </p>
              ))}
            </div>
          );
        }) : <p className="side-note">Individual batting and bowling figures are not supplied by this feed.</p>}
      </section>
      <section className="sports-detail-panel">
        <h2>Run rates</h2>
        <p>Current run rate <strong>{match.details?.currentRunRate ?? "—"}</strong></p>
        <p>Required run rate <strong>{match.details?.requiredRunRate ?? "—"}</strong></p>
        <h3>Fall of wickets</h3>
        {fallOfWickets.length ? <ul>{fallOfWickets.map((item, index) => {
          if (!item || typeof item !== "object") return <li key={index}>{String(item)}</li>;
          const wicket = item as Record<string, unknown>;
          return <li key={index}>{String(wicket.battingTeam ?? "")} {String(wicket.wicket ?? "")} — {String(wicket.runs ?? "")}/{String(wicket.wicket ?? "")} at {String(wicket.over ?? "")} · {String(wicket.batter ?? "")} ({String(wicket.kind ?? "")})</li>;
        })}</ul> : <p className="side-note">Not supplied by provider.</p>}
        <h3>Partnerships</h3>
        {partnerships.length ? <ul>{partnerships.map((item, index) => {
          if (!item || typeof item !== "object") return <li key={index}>{String(item)}</li>;
          const partnership = item as Record<string, unknown>;
          return <li key={index}>Innings {String(partnership.innings ?? "")}, partnership {String(partnership.partnership ?? "")}: {String(partnership.runs ?? "")} runs from {String(partnership.balls ?? "")} balls</li>;
        })}</ul> : <p className="side-note">Not supplied by provider.</p>}
      </section>
      <section className="sports-detail-panel">
        <h2>Recent deliveries & commentary</h2>
        {commentary.length ? <ol>{commentary.slice(-12).map((item, index) => {
          if (!item || typeof item !== "object") return <li key={index}>{String(item)}</li>;
          const ball = item as Record<string, unknown>;
          return <li key={index}>{String(ball.over ?? "")} · {String(ball.batter ?? "")} vs {String(ball.bowler ?? "")} · {String(ball.description ?? JSON.stringify(ball))}</li>;
        })}</ol> : <p className="side-note">Ball-by-ball commentary is not available from the current provider feed.</p>}
      </section>
    </div>
  );
}

function FootballDetails({ match }: { match: SportsMatch }) {
  const events = (match.details?.events ?? []) as MatchEvent[];
  const statistics = match.details?.statistics ?? {};
  const statRows = Object.entries(statistics);
  return (
    <div className="sports-detail-columns">
      <section className="sports-detail-panel">
        <h2>Match events</h2>
        {events.length ? <ol className="sports-event-timeline">{events.map((event, index) => (
          <li key={`${event.minute}-${index}`}><time>{event.minute === undefined ? "—" : `${event.minute}'`}</time><b>{event.type}</b><span>{event.description}{event.player ? ` · ${event.player}` : ""}{event.team ? ` · ${event.team}` : ""}</span></li>
        ))}</ol> : <p className="side-note">Goals, cards and substitutions are not included in the configured fixture response.</p>}
      </section>
      <section className="sports-detail-panel">
        <h2>Team statistics</h2>
        {statRows.length ? <dl>{statRows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl> : <p className="side-note">Possession, shots and shots on target are not available in the configured feed.</p>}
        <h3>Lineups & formations</h3>
        <p className="side-note">Team lineups and visual formations are not included in the configured fixture response.</p>
      </section>
    </div>
  );
}

export default async function MatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sport?: string }>;
}) {
  if (!sportsDataEnabled()) notFound();
  const [{ id }, { sport: rawSport }] = await Promise.all([params, searchParams]);
  if (!rawSport || !isSport(rawSport)) notFound();
  let matchId: string;
  try {
    matchId = decodeURIComponent(id);
  } catch {
    notFound();
  }
  const feed = await getSportsMatchById(matchId, rawSport).catch(() => null);
  const match = feed?.matches[0];
  if (!match) notFound();
  const related = await fetchSectionBundle({ sectionSlug: "sports", page: 1 }).catch(() => null);
  const articles = related?.blocks.flatMap((block) => block.articles).slice(0, 3) ?? [];
  return (
    <article className="sports-match-detail">
      <h1 className="sr-only">{match.teams[0].name} vs {match.teams[1].name}</h1>
      <p className="kicker"><Link href={`/sports/${match.sport}`}>{match.sport === "formula-1" ? "Formula 1" : match.sport}</Link> · {match.competition.name}</p>
      <header className="sports-detail-score">
        <div className="sports-detail-team">{match.teams[0].logo && <img src={match.teams[0].logo} alt={`${match.teams[0].name} team logo`} width="44" height="44" />}
          <h2><Link href={`/sports/team/${encodeURIComponent(match.teams[0].id)}?sport=${match.sport}&opponent=${encodeURIComponent(match.teams[1].id)}`}>{match.teams[0].name}</Link></h2>
          <strong>{formatTeamScore(match, 0)}</strong></div>
        <div className={`sports-match-state ${match.state}`}>{match.state === "live" && <i aria-hidden="true" />}{match.statusText}{match.minute !== undefined ? ` · ${match.minute}'` : ""}</div>
        <div className="sports-detail-team">{match.teams[1].logo && <img src={match.teams[1].logo} alt={`${match.teams[1].name} team logo`} width="44" height="44" />}
          <h2><Link href={`/sports/team/${encodeURIComponent(match.teams[1].id)}?sport=${match.sport}&opponent=${encodeURIComponent(match.teams[0].id)}`}>{match.teams[1].name}</Link></h2>
          <strong>{formatTeamScore(match, 1)}</strong></div>
      </header>
      {feed?.stale && <p className="sports-stale-notice" role="status">This score may be delayed. Last successful update: {new Date(feed.lastUpdated).toLocaleString()}.</p>}
      {match.provider === "cricsheet" && <p className="sports-source-attribution">Historical match data: <a href="https://cricsheet.org/" target="_blank" rel="noreferrer">Cricsheet</a>, licensed under <a href="https://opendatacommons.org/licenses/by/1-0/" target="_blank" rel="noreferrer">ODC Attribution 1.0</a>. Data has been parsed and normalized.</p>}
      <p className="sports-detail-meta">{match.venue ? `${match.venue} · ` : ""}{new Date(match.scheduledAt).toLocaleString()} · Updated {new Date(feed?.lastUpdated ?? match.scheduledAt).toLocaleTimeString()}</p>
      <section className="sports-detail-panel"><h2>Match summary</h2><p>{match.statusText}. {match.sport === "cricket" && match.scores.length > 0 ? match.scores.map((score) => `${score.label}: ${score.runs ?? "—"}/${score.wickets ?? "—"}${score.overs === undefined ? "" : ` (${score.overs} overs)`}`).join(" · ") : `${match.teams[0].name} ${match.scores[0]?.value ?? "—"} – ${match.scores[1]?.value ?? "—"} ${match.teams[1].name}`}</p></section>
      <FanPrediction match={match} />
      {match.sport === "cricket" ? <CricketDetails match={match} /> : <FootballDetails match={match} />}
      <section className="sports-related-news"><h2>Related sports news</h2>{articles.length ? <ul>{articles.map((article) => <li key={article.slug}><Link href={`/article/${article.slug}`}>{article.title}</Link></li>)}</ul> : <p className="side-note">No related coverage is available yet.</p>}</section>
    </article>
  );
}
