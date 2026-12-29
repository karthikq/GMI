"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import {
  normalizeHighlightlyPlayers,
  type HighlightlyMatchCard,
} from "@/lib/highlightlyMatches";
import { fetchSportData } from "@/lib/sportsApi";
import styles from "./LineupPreview.module.css";

type DataRecord = Record<string, unknown>;

export type LineupTeamInfo = {
  id: string;
  name: string;
  code?: string;
  logo?: string;
};

type Player = {
  name: string;
  number: string;
  role: string;
  battingStyle: string;
  bowlingStyle: string;
  captain: boolean;
  wicketkeeper: boolean;
  stats: Array<{ label: string; value: string }>;
};

type TeamLineup = {
  teamName: string;
  logo?: string;
  coach: string;
  captain: string;
  players: Player[];
  substitutes: Player[];
};

const STAT_LABELS: Record<string, string> = {
  runs: "Runs",
  average: "Avg",
  avg: "Avg",
  wickets: "Wkts",
  economy: "Econ",
  econ: "Econ",
  strikerate: "SR",
  goals: "Goals",
  assists: "Assists",
  appearances: "Apps",
};

function isRecord(value: unknown): value is DataRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizedKey(value: string) {
  return value.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/[_\s-]+/g, "").toLowerCase();
}

function valueAt(value: DataRecord, ...keys: string[]): unknown {
  const wanted = new Set(keys.map(normalizedKey));
  const entry = Object.entries(value).find(([key]) => wanted.has(normalizedKey(key)));
  return entry?.[1];
}

function text(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (isRecord(value)) {
    for (const key of ["name", "title", "label", "value", "shortName"]) {
      const result = text(valueAt(value, key));
      if (result) return result;
    }
  }
  return "";
}

function truthy(value: unknown): boolean {
  return value === true || value === 1 || (typeof value === "string" && /^(true|yes|1)$/i.test(value));
}

function arrayAt(value: DataRecord, keys: string[]): unknown[] {
  for (const key of keys) {
    const candidate = valueAt(value, key);
    if (Array.isArray(candidate)) return candidate;
  }
  return [];
}

function statEntries(value: unknown, depth = 0): Array<[string, unknown]> {
  if (depth > 3) return [];
  if (Array.isArray(value)) {
    return value.filter(isRecord).flatMap((item) => {
      const key = text(valueAt(item, "name", "type", "label"));
      const statValue = valueAt(item, "value", "total", "average");
      if (key && statValue !== undefined && !isRecord(statValue) && !Array.isArray(statValue)) {
        return [[key, statValue]];
      }
      return statEntries(item, depth + 1);
    });
  }
  if (!isRecord(value)) return [];
  return Object.entries(value).flatMap(([key, statValue]) => {
    if (isRecord(statValue)) {
      const nestedValue = valueAt(statValue, "value", "total");
      if (nestedValue !== undefined && !isRecord(nestedValue) && !Array.isArray(nestedValue)) {
        return [[key, nestedValue]];
      }
      return statEntries(statValue, depth + 1);
    }
    if (Array.isArray(statValue)) return statEntries(statValue, depth + 1);
    return [[key, statValue]];
  });
}

function normalizePlayer(value: unknown, index: number): Player | null {
  if (!isRecord(value)) return null;
  const rawData = valueAt(value, "player");
  const data = isRecord(rawData) ? rawData : value;
  const name = text(valueAt(data, "name", "fullName", "playerName")) || text(valueAt(value, "name", "playerName"));
  if (!name) return null;

  const role = text(valueAt(data, "role", "position", "pos", "type", "playingRole")) ||
    text(valueAt(value, "role", "position", "pos", "type"));
  const battingStyle = text(valueAt(data, "battingStyle", "batting_style"));
  const bowlingStyle = text(valueAt(data, "bowlingStyle", "bowling_style"));
  const roleFlags = `${role} ${text(valueAt(data, "designation", "speciality", "specialty"))} ${text(valueAt(value, "wicketkeeper", "keeper"))}`.toLowerCase();
  const captain = truthy(valueAt(value, "captain", "isCaptain", "is_captain")) ||
    truthy(valueAt(data, "captain", "isCaptain", "is_captain")) ||
    /\bcaptain\b|\(c\)|^\s*c\s*$/i.test(`${roleFlags} ${text(valueAt(value, "captain"))}`);
  const wicketkeeper = truthy(valueAt(value, "wicketkeeper", "isWicketkeeper", "is_wicketkeeper")) ||
    truthy(valueAt(data, "wicketkeeper", "isWicketkeeper", "is_wicketkeeper")) ||
    /\bwicket.?keeper\b|\bkeeper\b|\bwk\b/i.test(roleFlags);

  const statsSource = valueAt(data, "stats", "statistics") ?? valueAt(value, "stats", "statistics");
  const stats = statEntries(statsSource ?? data).flatMap(([key, statValue]) => {
    const label = STAT_LABELS[normalizedKey(key)];
    const display = text(statValue);
    return label && display ? [{ label, value: display }] : [];
  }).slice(0, 3);

  const jersey = text(valueAt(data, "number", "jerseyNumber", "jersey_number", "jersey", "squadNumber", "shirtNumber")) ||
    text(valueAt(value, "number", "jerseyNumber", "jersey", "shirtNumber"));
  const order = text(valueAt(value, "battingOrder", "batting_order", "order", "grid")) ||
    text(valueAt(data, "battingOrder", "batting_order", "order"));

  return {
    name,
    number: jersey || order || String(index + 1),
    role,
    battingStyle,
    bowlingStyle,
    captain,
    wicketkeeper,
    stats,
  };
}

function teamLineupEntries(value: unknown): DataRecord[] {
  if (Array.isArray(value)) return value.filter(isRecord);
  if (!isRecord(value)) return [];

  const entries = arrayAt(value, ["teams", "lineups", "teamLineups", "team_lineups"]);
  if (entries.length) return entries.filter(isRecord);

  const home = valueAt(value, "home", "homeTeam", "home_team", "team1");
  const away = valueAt(value, "away", "awayTeam", "away_team", "team2");
  if (isRecord(home) || isRecord(away)) {
    const teams = [home, away].filter(isRecord);
    if (teams.some((team) => arrayAt(team, ["startXI", "startingXI", "starting_xi", "players", "playingXI", "playing_xi", "squad"]).length)) {
      return teams;
    }
  }

  if (arrayAt(value, ["startXI", "startingXI", "starting_xi", "players", "playingXI", "playing_xi", "squad"]).length) {
    return [value];
  }
  return [];
}

function lineupTeamName(entry: DataRecord): string {
  return text(valueAt(entry, "teamName", "name")) || text(valueAt(entry, "team"));
}

function teamMatches(entry: DataRecord, team: LineupTeamInfo) {
  const name = lineupTeamName(entry).toLowerCase();
  return Boolean(name && name === team.name.toLowerCase());
}

function playerList(entry: DataRecord, keys: string[]): Player[] {
  return arrayAt(entry, keys).map(normalizePlayer).filter((player): player is Player => player !== null);
}

function makeTeamLineup(entry: DataRecord | undefined, team: LineupTeamInfo): TeamLineup {
  if (!entry) {
    return { teamName: team.name, logo: team.logo, coach: "", captain: "", players: [], substitutes: [] };
  }
  const rawPlayers = arrayAt(entry, ["startXI", "startingXI", "starting_xi", "players", "playingXI", "playing_xi", "squad"]);
  const players = rawPlayers.map(normalizePlayer).filter((player): player is Player => player !== null);
  const substitutes = playerList(entry, ["substitutes", "substitute", "bench", "reserves", "reserve"]);
  const teamDetails = valueAt(entry, "team");
  const teamObject = isRecord(teamDetails) ? teamDetails : {};
  const captainFromEntry = text(valueAt(entry, "captain", "captainName"));
  const captainFromRoster = players.find((player) => player.captain)?.name ?? "";
  const logo = text(valueAt(teamObject, "logo", "image")) || team.logo;
  return {
    teamName: lineupTeamName(entry) || team.name,
    logo,
    coach: text(valueAt(entry, "coach", "manager", "headCoach")) || text(valueAt(teamObject, "coach")),
    captain: captainFromEntry || captainFromRoster,
    players,
    substitutes,
  };
}

function groupForRole(role: string): "top" | "middle" | "bowlers" | null {
  const normalized = role.toLowerCase();
  if (/opener|opening|top.?order|batter|batsman/.test(normalized)) return "top";
  if (/all.?round|middle.?order|utility/.test(normalized)) return "middle";
  if (/bowler|pace|fast|spin|spinner/.test(normalized)) return "bowlers";
  return null;
}

function abbreviation(team: LineupTeamInfo) {
  return team.code?.trim().toUpperCase() || team.name.split(/\s+/).map((part) => part[0]).join("").slice(0, 3).toUpperCase();
}

export default function LineupPreview({
  lineups,
  sport,
  teams,
  matchInfo,
  competition,
  venue,
}: {
  lineups: unknown;
  sport: HighlightlyMatchCard["sport"];
  teams: [LineupTeamInfo, LineupTeamInfo];
  matchInfo: string;
  competition: string;
  venue?: string;
}) {
  const [activeTeam, setActiveTeam] = useState(0);
  const entries = teamLineupEntries(lineups);
  const teamData: [TeamLineup, TeamLineup] = [
    makeTeamLineup(entries.find((entry) => teamMatches(entry, teams[0])) ?? entries[0], teams[0]),
    makeTeamLineup(entries.find((entry) => teamMatches(entry, teams[1])) ?? entries[1], teams[1]),
  ];
  const lineup = teamData[activeTeam];
  const activeTeamInfo = teams[activeTeam];
  const rosterKey = `${sport}:${activeTeamInfo.id}`;
  const [rosterRequests, setRosterRequests] = useState<Record<string, {
    players: Player[];
    error: string;
  }>>({});
  const fetchedRoster = rosterRequests[rosterKey];
  const shouldFetchRoster = sport === "cricket" && Boolean(activeTeamInfo.id && !lineup.players.length);

  useEffect(() => {
    if (!shouldFetchRoster || fetchedRoster) return;
    const controller = new AbortController();
    let current = true;
    fetchSportData(sport, "players", {
      limit: 1000,
      offset: 0,
      teamId: activeTeamInfo.id,
    }, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) {
          const error = (response.data as { error?: string } | null)?.error;
          throw new Error(error || `Players request failed (${response.status}).`);
        }
        const players = normalizeHighlightlyPlayers(response.data).map((player, index): Player => ({
          name: player.name,
          number: player.number || String(index + 1),
          role: player.position,
          battingStyle: "",
          bowlingStyle: "",
          captain: false,
          wicketkeeper: false,
          stats: [],
        }));
        if (current) setRosterRequests((requests) => ({
          ...requests,
          [rosterKey]: { players, error: "" },
        }));
      })
      .catch((reason: unknown) => {
        if (current && !controller.signal.aborted) {
          setRosterRequests((requests) => ({
            ...requests,
            [rosterKey]: {
              players: [],
              error: reason instanceof Error ? reason.message : "Players could not be loaded.",
            },
          }));
        }
      });
    return () => {
      current = false;
      controller.abort();
    };
  }, [activeTeamInfo.id, fetchedRoster, rosterKey, shouldFetchRoster, sport]);

  const players = lineup.players.length ? lineup.players : fetchedRoster?.players ?? [];
  const categorized = players.reduce(
    (groups, player) => {
      const group = groupForRole(player.role);
      if (group) groups[group].push(player);
      else groups.other.push(player);
      return groups;
    },
    { top: [] as Player[], middle: [] as Player[], bowlers: [] as Player[], other: [] as Player[] },
  );
  const hasRoleGroups = categorized.top.length + categorized.middle.length + categorized.bowlers.length > 0;
  const playerGroups = hasRoleGroups
    ? [
      { title: "TOP-ORDER BATTERS", players: categorized.top },
      { title: "MIDDLE-ORDER & ALL-ROUNDERS", players: categorized.middle },
      { title: "BOWLERS", players: categorized.bowlers },
      { title: "PLAYING XI", players: categorized.other },
    ].filter((group) => group.players.length > 0)
    : [{ title: "PLAYING XI", players }];
  const meta = [
    players.length ? `Squad · ${players.length} players` : "",
    lineup.coach ? `Coach · ${lineup.coach}` : "",
    lineup.captain ? `Captain · ${lineup.captain}` : "",
  ].filter(Boolean);
  const subtitle = ["Match info", matchInfo, competition, venue].filter(Boolean).join(" · ");

  return (
    <section className={styles.card} aria-labelledby="lineup-preview-title">
      <header className={styles.header}>
        <h3 id="lineup-preview-title">Lineup Preview</h3>
        <p>{subtitle}</p>
      </header>

      <div className={styles.teamTabs} role="tablist" aria-label="Select team lineup">
        {teams.map((team, index) => (
          <button
            type="button"
            key={`${team.name}-${index}`}
            className={`${styles.teamTab} ${activeTeam === index ? styles.teamTabActive : ""}`}
            role="tab"
            aria-selected={activeTeam === index}
            aria-controls="lineup-team-panel"
            id={`lineup-team-tab-${index}`}
            onClick={() => setActiveTeam(index)}
          >
            {teamData[index].logo && (
              <Image src={teamData[index].logo} alt="" width={22} height={22} unoptimized />
            )}
            <span className={styles.teamName}>{team.name}</span>
            <span className={styles.teamCode}>({abbreviation(team)})</span>
          </button>
        ))}
      </div>

      {meta.length > 0 && <div className={styles.teamMeta}>{meta.map((item) => <span key={item}>{item}</span>)}</div>}

      <div
        className={styles.roster}
        id="lineup-team-panel"
        role="tabpanel"
        aria-labelledby={`lineup-team-tab-${activeTeam}`}
      >
        {shouldFetchRoster && !fetchedRoster && (
          <p className={styles.rosterState} role="status">Loading squad…</p>
        )}
        {fetchedRoster?.error && <p className={styles.rosterError} role="alert">{fetchedRoster.error}</p>}
        {playerGroups.map((group) => (
          <section className={styles.playerGroup} key={group.title}>
            <h4>{group.title}</h4>
            {group.players.map((player, index) => {
              const subtitleParts = [player.role, player.battingStyle, player.bowlingStyle].filter(Boolean);
              return (
                <div className={styles.playerRow} key={`${player.name}-${index}`}>
                  <span className={styles.playerNumber}>{player.number}</span>
                  <div className={styles.playerDetails}>
                    <div className={styles.playerNameLine}>
                      <strong>{player.name}</strong>
                      {player.captain && <span className={styles.captainBadge}>(C)</span>}
                      {player.wicketkeeper && <span className={styles.wicketkeeperBadge}>(WK)</span>}
                    </div>
                    {subtitleParts.length > 0 && <p>{subtitleParts.join(" · ")}</p>}
                  </div>
                  {player.stats.length > 0 && (
                    <div className={styles.playerStats} aria-label={`${player.name} statistics`}>
                      {player.stats.map((stat) => (
                        <span key={stat.label}><strong>{stat.value}</strong> {stat.label}</span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        ))}
        {players.length === 0 && !fetchedRoster?.error && (!shouldFetchRoster || fetchedRoster) && (
          <p className={styles.emptyRoster}>No lineup details are available for this team yet.</p>
        )}
      </div>

      {lineup.substitutes.length > 0 && (
        <details className={styles.substitutes}>
          <summary>SUBSTITUTES &amp; RESERVES ({lineup.substitutes.length})</summary>
          <div className={styles.substituteChips}>
            {lineup.substitutes.map((player, index) => (
              <span key={`${player.name}-${index}`}>{player.name}</span>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
