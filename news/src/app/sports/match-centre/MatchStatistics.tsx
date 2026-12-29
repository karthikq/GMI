"use client";

import Image from "next/image";
import { useState } from "react";
import { parseCricketOvers } from "./MatchStatistics.helpers";
import styles from "./MatchStatistics.module.css";

type DataRecord = Record<string, unknown>;

export type MatchStatisticsTeam = {
  id: string;
  name: string;
  code: string;
  logo?: string;
};

type Extras = {
  byes?: number;
  legByes?: number;
  wides?: number;
  noBalls?: number;
  total?: number;
  breakdownKnown: boolean;
};

type FallOfWicket = {
  wicket: string;
  runs: string;
  over: string;
};

type Partnership = {
  wicket: string;
  runs: string;
  balls: string;
  batters: string;
};

type Innings = {
  number: number;
  teamName: string;
  team: MatchStatisticsTeam;
  runs?: number;
  wickets?: number;
  overs?: string;
  legalBalls?: number;
  fours?: number;
  sixes?: number;
  extras: Extras;
  falls: FallOfWicket[];
  partnerships: Partnership[];
};

function isRecord(value: unknown): value is DataRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizedKey(value: string) {
  return value.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/[_\s-]+/g, "").toLowerCase();
}

function valueAt(value: DataRecord, ...keys: string[]): unknown {
  const wanted = new Set(keys.map(normalizedKey));
  const found = Object.entries(value).find(([key]) => wanted.has(normalizedKey(key)));
  return found?.[1];
}

function text(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (isRecord(value)) {
    for (const key of ["name", "teamName", "label", "value", "title", "shortName"]) {
      const result = text(valueAt(value, key));
      if (result) return result;
    }
  }
  return "";
}

function numberValue(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  if (typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value.trim())) {
    const number = Number(value);
    if (Number.isFinite(number) && number >= 0) return number;
  }
  return undefined;
}

function findSection(value: unknown, keys: string[], depth = 0): unknown {
  if (depth > 7) return undefined;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findSection(item, keys, depth + 1);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  if (!isRecord(value)) return undefined;
  for (const key of keys) {
    const found = valueAt(value, key);
    if (Array.isArray(found) || isRecord(found)) return found;
  }
  for (const item of Object.values(value)) {
    if (isRecord(item) || Array.isArray(item)) {
      const found = findSection(item, keys, depth + 1);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

function parseOvers(value: unknown): { label: string; legalBalls: number } | null {
  const source = isRecord(value)
    ? `${text(valueAt(value, "overs", "over"))}${valueAt(value, "balls", "ball") === undefined ? "" : `.${text(valueAt(value, "balls", "ball"))}`}`
    : text(value);
  return parseCricketOvers(source);
}

function ordinal(value: number) {
  const suffix = value % 100 >= 11 && value % 100 <= 13
    ? "th"
    : value % 10 === 1
      ? "st"
      : value % 10 === 2
        ? "nd"
        : value % 10 === 3
          ? "rd"
          : "th";
  return `${value}${suffix}`;
}

function inningNumber(value: unknown, fallback: number): number {
  const number = numberValue(value);
  if (number !== undefined && number >= 1) return Math.floor(number);
  const matched = text(value).match(/\b(\d+)(?:st|nd|rd|th)?\b/i);
  return matched ? Number(matched[1]) : fallback;
}

function arrayValue(value: unknown, ...keys: string[]): unknown[] {
  if (!isRecord(value)) return [];
  const found = valueAt(value, ...keys);
  return Array.isArray(found) ? found : [];
}

function sumField(rows: unknown[], keys: string[]): number | undefined {
  let total = 0;
  let found = false;
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const value = numberValue(valueAt(row, ...keys));
    if (value !== undefined) {
      found = true;
      total += value;
    }
  }
  return found ? total : undefined;
}

function teamForInnings(name: string, index: number, teams: [MatchStatisticsTeam, MatchStatisticsTeam]) {
  const normalizedName = normalizedKey(name);
  const teamValues = (team: MatchStatisticsTeam) => [normalizedKey(team.name), normalizedKey(team.code)].filter(Boolean);
  const matched = teams.find((team) => teamValues(team).includes(normalizedName)) ??
    (normalizedName.length >= 3
      ? teams.find((team) => teamValues(team).some((candidate) =>
        candidate.length >= 3 && (normalizedName.includes(candidate) || candidate.includes(normalizedName)),
      ))
      : undefined);
  return matched ?? teams[index % 2];
}

function isInningsRecord(value: DataRecord) {
  const hasRuns = ["runs", "totalRuns", "score", "r"].some((key) => valueAt(value, key) !== undefined);
  const hasWickets = ["wickets", "totalWickets", "outs", "w"].some((key) => valueAt(value, key) !== undefined);
  const hasOvers = ["overs", "over", "o"].some((key) => valueAt(value, key) !== undefined);
  const hasBatting = ["batting", "batters", "batsmen", "battingScorecard"].some((key) =>
    Array.isArray(valueAt(value, key)),
  );
  return hasBatting || (hasRuns && hasWickets && hasOvers);
}

function inningsRows(value: unknown): DataRecord[] {
  if (Array.isArray(value)) return value.filter(isRecord);
  if (!isRecord(value)) return [];
  if (isInningsRecord(value)) return [value];
  return Object.values(value).filter(isRecord);
}

function flattenRows(value: unknown, nestedKeys: string[], depth = 0): unknown[] {
  if (depth > 4 || value === null || value === undefined) return [];
  if (Array.isArray(value)) {
    return value.flatMap((item) => {
      if (!isRecord(item)) return typeof item === "string" ? [item] : [];
      const nested = arrayValue(item, ...nestedKeys);
      if (!nested.length) return [item];
      const inning = valueAt(item, "innings", "inning", "inningsNumber");
      return flattenRows(nested, nestedKeys, depth + 1).map((child) =>
        isRecord(child) && inning !== undefined && valueAt(child, "innings", "inning", "inningsNumber") === undefined
          ? { ...child, innings: inning }
          : child,
      );
    });
  }
  if (isRecord(value)) {
    const nested = arrayValue(value, ...nestedKeys);
    return nested.length ? flattenRows(nested, nestedKeys, depth + 1) : [value];
  }
  return typeof value === "string" ? [value] : [];
}

function scoreFromText(value: string) {
  const match = value.match(/(\d+)\s*\/\s*(\d+)(?:\s*\(?\s*(\d+(?:\.\d+)?)\s*(?:ov|overs)\s*\)?)?/i);
  if (!match) return null;
  return { runs: Number(match[1]), wickets: Number(match[2]), overs: match[3] };
}

function mapInningsRow(
  row: DataRecord,
  index: number,
  teams: [MatchStatisticsTeam, MatchStatisticsTeam],
  globalFalls: unknown[],
  globalPartnerships: unknown[],
): Innings {
  const score = valueAt(row, "score", "totalScore", "summary");
  const scoreRecord = isRecord(score) ? score : {};
  const parsedScore = typeof score === "string" ? scoreFromText(score) : null;
  const battingRows = arrayValue(row, "batting", "batters", "batsmen", "battingScorecard");
  const runs = numberValue(valueAt(row, "runs", "totalRuns", "total", "r")) ??
    numberValue(valueAt(scoreRecord, "runs", "totalRuns", "total", "r")) ?? parsedScore?.runs;
  const wickets = numberValue(valueAt(row, "wickets", "totalWickets", "outs", "w")) ??
    numberValue(valueAt(scoreRecord, "wickets", "totalWickets", "outs", "w")) ?? parsedScore?.wickets;
  const oversRaw = valueAt(row, "overs", "over", "o") ??
    valueAt(scoreRecord, "overs", "over", "o") ?? parsedScore?.overs;
  const overs = parseOvers(oversRaw);
  const extrasRaw = valueAt(row, "extras", "extra", "extrasBreakdown");
  const extrasRecord = isRecord(extrasRaw) ? extrasRaw : {};
  const byes = numberValue(valueAt(extrasRecord, "byes", "b")) ?? numberValue(valueAt(row, "byes", "b"));
  const legByes = numberValue(valueAt(extrasRecord, "legByes", "legbyes", "leg_byes", "lb")) ??
    numberValue(valueAt(row, "legByes", "legbyes", "leg_byes", "lb"));
  const wides = numberValue(valueAt(extrasRecord, "wides", "wide", "w")) ?? numberValue(valueAt(row, "wides", "wide"));
  const noBalls = numberValue(valueAt(extrasRecord, "noBalls", "noballs", "no_balls", "nb")) ??
    numberValue(valueAt(row, "noBalls", "noballs", "no_balls", "nb"));
  const suppliedExtrasTotal = numberValue(valueAt(extrasRecord, "total", "runs")) ??
    numberValue(valueAt(row, "totalExtras", "extrasTotal", "extraRuns")) ??
    numberValue(extrasRaw);
  const extrasBreakdownKnown = [byes, legByes, wides, noBalls].some((item) => item !== undefined);
  const extrasFromBatting = runs !== undefined
    ? sumField(battingRows, ["runs", "batterRuns"])
    : undefined;
  const inferredExtrasTotal = extrasFromBatting === undefined || runs === undefined
    ? undefined
    : Math.max(0, runs - extrasFromBatting);
  const extrasTotal = suppliedExtrasTotal ?? (extrasBreakdownKnown
    ? (byes ?? 0) + (legByes ?? 0) + (wides ?? 0) + (noBalls ?? 0)
    : inferredExtrasTotal);
  const fours = numberValue(valueAt(row, "fours", "four", "boundaryFours")) ??
    sumField(battingRows, ["fours", "four", "boundaryFours"]);
  const sixes = numberValue(valueAt(row, "sixes", "six", "boundarySixes")) ??
    sumField(battingRows, ["sixes", "six", "boundarySixes"]);
  const number = inningNumber(valueAt(row, "inningsNumber", "inningNumber", "innings", "inning", "number"), index + 1);
  const inningText = text(valueAt(row, "innings", "inning"));
  const inferredTeam = inningText
    .replace(/\s+(?:\d+(?:st|nd|rd|th)?\s+)?innings?\s*(?:\d+)?\s*$/i, "")
    .trim();
  const battingTeam = text(valueAt(row, "battingTeam", "teamName", "team", "side")) ||
    text(valueAt(scoreRecord, "battingTeam", "teamName", "team")) ||
    (/[a-z]/i.test(inferredTeam) ? inferredTeam : "");
  const team = teamForInnings(battingTeam, number - 1, teams);
  const teamName = battingTeam || team.name;
  const rowFalls = valueAt(row, "fallOfWickets", "fallOfWicket", "wicketsList");
  const rowPartnerships = valueAt(row, "partnerships", "keyPartnerships");
  const fallsSource = Array.isArray(rowFalls) && rowFalls.length ? rowFalls : globalFalls;
  const partnershipsSource = Array.isArray(rowPartnerships) && rowPartnerships.length ? rowPartnerships : globalPartnerships;
  const falls = mapFalls(flattenRows(fallsSource, ["wickets", "falls"]), number);
  const partnerships = mapPartnerships(flattenRows(partnershipsSource, ["partnerships", "items"]), number);

  return {
    number,
    teamName,
    team,
    ...(runs !== undefined ? { runs } : {}),
    ...(wickets !== undefined ? { wickets } : {}),
    ...(overs ? { overs: overs.label, legalBalls: overs.legalBalls } : {}),
    ...(fours !== undefined ? { fours } : {}),
    ...(sixes !== undefined ? { sixes } : {}),
    extras: {
      ...(byes !== undefined ? { byes } : {}),
      ...(legByes !== undefined ? { legByes } : {}),
      ...(wides !== undefined ? { wides } : {}),
      ...(noBalls !== undefined ? { noBalls } : {}),
      ...(extrasTotal !== undefined ? { total: extrasTotal } : {}),
      breakdownKnown: extrasBreakdownKnown,
    },
    falls,
    partnerships,
  };
}

function mapFalls(rows: unknown[], inning: number): FallOfWicket[] {
  return rows.flatMap((row, index) => {
    if (typeof row === "string") return [{ wicket: "", runs: "", over: row }];
    if (!isRecord(row)) return [];
    const rowInning = inningNumber(valueAt(row, "innings", "inning", "inningsNumber"), inning);
    if (rowInning !== inning) return [];
    const wicket = text(valueAt(row, "wicket", "wicketNumber", "number"));
    const runs = text(valueAt(row, "runs", "score", "totalRuns"));
    const over = text(valueAt(row, "over", "overs", "at"));
    if (!wicket && !runs && !over) return [];
    return [{ wicket: wicket || String(index + 1), runs, over }];
  });
}

function mapPartnerships(rows: unknown[], inning: number): Partnership[] {
  return rows.flatMap((row, index) => {
    if (!isRecord(row)) return [];
    const rowInning = inningNumber(valueAt(row, "innings", "inning", "inningsNumber"), inning);
    if (rowInning !== inning) return [];
    const battersValue = valueAt(row, "batters", "players", "batsmen");
    const batters = Array.isArray(battersValue)
      ? battersValue.map(text).filter(Boolean).join(" & ")
      : text(battersValue) || [
        text(valueAt(row, "batter1", "player1", "firstBatter")),
        text(valueAt(row, "batter2", "player2", "secondBatter")),
      ].filter(Boolean).join(" & ");
    const runs = text(valueAt(row, "runs", "partnershipRuns", "total"));
    const balls = text(valueAt(row, "balls", "deliveries", "overs"));
    if (!batters && !runs && !balls) return [];
    return [{
      wicket: text(valueAt(row, "wicket", "partnership", "number")) || String(index + 1),
      runs,
      balls,
      batters,
    }];
  });
}

function mapScoreFallback(score: string, index: number, teams: [MatchStatisticsTeam, MatchStatisticsTeam]): Innings | null {
  const parsed = scoreFromText(score);
  if (!parsed) return null;
  const team = teams[index];
  const overs = parseOvers(parsed.overs);
  return {
    number: index + 1,
    teamName: team.name,
    team,
    runs: parsed.runs,
    wickets: parsed.wickets,
    ...(overs ? { overs: overs.label, legalBalls: overs.legalBalls } : {}),
    extras: { breakdownKnown: false },
    falls: [],
    partnerships: [],
  };
}

function runRate(innings: Innings) {
  if (innings.runs === undefined || !innings.legalBalls) return null;
  return innings.runs / (innings.legalBalls / 6);
}

function formatNumber(value: number | undefined) {
  return value === undefined ? "—" : new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value);
}

function scoreLabel(innings: Innings) {
  if (innings.runs === undefined) return "Score unavailable";
  return `${innings.runs}${innings.wickets === undefined ? "" : `/${innings.wickets}`}`;
}

function selectInnings(data: unknown, teams: [MatchStatisticsTeam, MatchStatisticsTeam], scoreFallbacks: [string, string]) {
  let raw: unknown = Array.isArray(data) && data.some((item) => isRecord(item) && isInningsRecord(item))
    ? data.filter(isRecord)
    : isRecord(data) && isInningsRecord(data)
      ? [data]
      : findSection(data, ["scorecard", "inningsdetails", "inningdetails"]);
  if (raw === undefined) raw = findSection(data, ["innings"]);
  if (raw === undefined) raw = findSection(data, ["scores", "score"]);
  const rows = inningsRows(raw);
  if (rows.length) {
    const falls = flattenRows(findSection(data, ["fallofwickets", "fallsofwickets"]), ["wickets", "falls"]);
    const partnerships = flattenRows(findSection(data, ["partnerships", "keypartnerships"]), ["partnerships", "items"]);
    return rows.map((row, index) => mapInningsRow(row, index, teams, falls, partnerships));
  }
  return scoreFallbacks
    .map((score, index) => mapScoreFallback(score, index, teams))
    .filter((innings): innings is Innings => innings !== null);
}

function extrasText(innings: Innings) {
  return [
    innings.extras.byes !== undefined ? `${innings.extras.byes} b` : "",
    innings.extras.legByes !== undefined ? `${innings.extras.legByes} lb` : "",
    innings.extras.wides !== undefined ? `${innings.extras.wides} w` : "",
    innings.extras.noBalls !== undefined ? `${innings.extras.noBalls} nb` : "",
  ].filter(Boolean).join(" · ");
}

export default function MatchStatistics({
  data,
  teams,
  scoreFallbacks,
  competition,
  matchday,
  venue,
}: {
  data: unknown;
  teams: [MatchStatisticsTeam, MatchStatisticsTeam];
  scoreFallbacks: [string, string];
  competition: string;
  matchday?: string;
  venue?: string;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const innings = selectInnings(data, teams, scoreFallbacks);
  const selectedIndex = Math.min(activeIndex, Math.max(innings.length - 1, 0));
  const selected = innings[selectedIndex];
  const subtitle = [competition, matchday, venue].filter(Boolean).join(" · ") || "Innings and scoring details";

  if (!selected) {
    return (
      <section className={styles.card} aria-labelledby="match-statistics-title">
        <header className={styles.header}>
          <h3 id="match-statistics-title">Match Statistics</h3>
          <p>{subtitle}</p>
        </header>
        <p className={styles.emptyState}>No innings scorecard is available for this match yet.</p>
      </section>
    );
  }

  const runRateValue = runRate(selected);
  const boundaryCount = selected.fours !== undefined || selected.sixes !== undefined
    ? (selected.fours ?? 0) + (selected.sixes ?? 0)
    : undefined;
  const boundaryRuns = selected.fours !== undefined || selected.sixes !== undefined
    ? (selected.fours ?? 0) * 4 + (selected.sixes ?? 0) * 6
    : undefined;
  const runningRuns = selected.runs !== undefined && boundaryRuns !== undefined
    ? Math.max(0, selected.runs - boundaryRuns)
    : undefined;
  const boundaryPercent = selected.runs && boundaryRuns !== undefined
    ? Math.min(100, (boundaryRuns / selected.runs) * 100)
    : 0;
  const runningPercent = selected.runs && runningRuns !== undefined
    ? Math.min(100, (runningRuns / selected.runs) * 100)
    : 0;
  const extrasSummary = extrasText(selected);
  const extrasBreakdown = selected.extras.breakdownKnown;

  return (
    <section className={styles.card} aria-labelledby="match-statistics-title">
      <header className={styles.header}>
        <h3 id="match-statistics-title">Match Statistics</h3>
        <p>{subtitle}</p>
      </header>

      <div className={styles.inningsTabs} role="tablist" aria-label="Select innings">
        {innings.map((entry, index) => (
          <button
            type="button"
            key={`${entry.number}-${entry.teamName}-${index}`}
            className={`${styles.inningsTab} ${selectedIndex === index ? styles.inningsTabActive : ""}`}
            role="tab"
            aria-selected={selectedIndex === index}
            aria-controls="innings-scorecard-panel"
            id={`innings-scorecard-tab-${index}`}
            onClick={() => setActiveIndex(index)}
          >
            {entry.team.logo && <Image src={entry.team.logo} alt="" width={20} height={20} unoptimized />}
            <span className={styles.inningsTabText}>
              <span>{ordinal(entry.number)} Innings — {entry.teamName} ({entry.team.code})</span>
              <strong>{scoreLabel(entry)}</strong>
            </span>
          </button>
        ))}
      </div>

      <div
        className={styles.inningsPanel}
        id="innings-scorecard-panel"
        role="tabpanel"
        aria-labelledby={`innings-scorecard-tab-${selectedIndex}`}
      >
        <p className={styles.inningsSummary}>
          <strong>{selected.teamName}</strong>
          <span>{ordinal(selected.number)} Innings</span>
          <span>{scoreLabel(selected)}</span>
          {selected.overs && <span>({selected.overs} Overs)</span>}
          {runRateValue !== null && <span>Run Rate: {runRateValue.toFixed(2)}</span>}
        </p>

        <div className={styles.kpiGrid}>
          <div className={styles.kpi}>
            <strong>{formatNumber(selected.runs)}</strong>
            <span>Total Runs</span>
            {(selected.wickets !== undefined || selected.overs) && (
              <small>{[
                selected.wickets !== undefined ? `${selected.wickets} Wickets` : "",
                selected.overs ? `${selected.overs} Ov` : "",
              ].filter(Boolean).join(" · ")}</small>
            )}
          </div>
          <div className={styles.kpi}>
            <strong>{runRateValue === null ? "—" : runRateValue.toFixed(2)}</strong>
            <span>Run Rate</span>
            <small>Per Over</small>
          </div>
          <div className={styles.kpi}>
            <strong>{formatNumber(boundaryCount)}</strong>
            <span>Boundaries</span>
            {(selected.fours !== undefined || selected.sixes !== undefined) && (
              <small>{`${selected.fours ?? 0} Fours · ${selected.sixes ?? 0} Sixes`}</small>
            )}
          </div>
          <div className={styles.kpi}>
            <strong>{formatNumber(selected.extras.total)}</strong>
            <span>Extras</span>
            {extrasSummary && <small>{extrasSummary}</small>}
          </div>
        </div>

        {boundaryRuns !== undefined && runningRuns !== undefined && (
          <section className={styles.breakdown} aria-labelledby="scoring-breakdown-label">
            <h4 id="scoring-breakdown-label">Scoring Breakdown</h4>
            <div className={styles.breakdownItem}>
              <div><span>Runs from Boundaries</span><strong>{boundaryRuns} ({boundaryPercent.toFixed(0)}%)</strong></div>
              <div className={styles.barTrack}><span className={styles.boundaryBar} style={{ width: `${boundaryPercent}%` }} /></div>
            </div>
            <div className={styles.breakdownItem}>
              <div><span>Running / Singles &amp; Twos</span><strong>{runningRuns} ({runningPercent.toFixed(0)}%)</strong></div>
              <div className={styles.barTrack}><span className={styles.runningBar} style={{ width: `${runningPercent}%` }} /></div>
            </div>
          </section>
        )}

        {extrasBreakdown && (
          <div className={styles.extrasRow} aria-label="Extras breakdown">
            {([
              ["Byes", selected.extras.byes],
              ["Leg Byes", selected.extras.legByes],
              ["Wides", selected.extras.wides],
              ["No Balls", selected.extras.noBalls],
            ] as const).filter(([, count]) => count !== undefined).map(([label, count]) => (
              <span key={String(label)}>{label}: <strong>{formatNumber(typeof count === "number" ? count : 0)}</strong></span>
            ))}
            {selected.extras.total !== undefined && (
              <span className={styles.extraTotal}>Total: <strong>{formatNumber(selected.extras.total)} Extras</strong></span>
            )}
          </div>
        )}

        {selected.falls.length > 0 && (
          <section className={styles.detailSection}>
            <h4>Fall of Wickets</h4>
            <div className={styles.chipStrip}>
              {selected.falls.map((fall, index) => (
                <span className={styles.fallChip} key={`${fall.wicket}-${fall.runs}-${index}`}>
                  <strong>{fall.wicket && fall.runs ? `${fall.wicket}-${fall.runs}` : fall.wicket || fall.runs || "Wicket"}</strong>
                  {fall.over && <small>({fall.over.replace(/\s*ov(?:ers?)?/i, "")} ov)</small>}
                </span>
              ))}
            </div>
          </section>
        )}

        {selected.partnerships.length > 0 && (
          <section className={styles.detailSection}>
            <h4>Key Partnerships</h4>
            <div className={styles.partnershipList}>
              <div className={styles.partnershipHeading}><span>Wicket</span><span>Runs (Balls)</span><span>Batters</span></div>
              {selected.partnerships.map((partnership, index) => (
                <div className={styles.partnershipRow} key={`${partnership.wicket}-${index}`}>
                  <span>{partnership.wicket}</span>
                  <span>{[partnership.runs, partnership.balls && `(${partnership.balls})`].filter(Boolean).join(" ") || "—"}</span>
                  <span>{partnership.batters || "—"}</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </section>
  );
}
