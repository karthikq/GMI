export const SPORTS = ["cricket", "football", "tennis", "formula-1", "badminton", "kabaddi"] as const;
export type Sport = (typeof SPORTS)[number];
export type MatchState = "upcoming" | "live" | "completed" | "postponed";

export type MatchScore = {
  label: string;
  runs?: number;
  wickets?: number;
  overs?: number;
  value?: string;
};

export type MatchTeam = {
  id: string;
  name: string;
  shortName: string;
  logo?: string;
};

export type MatchEvent = {
  minute?: number;
  over?: string;
  type: string;
  description: string;
  team?: string;
  player?: string;
};

export type SportsMatch = {
  id: string;
  provider: string;
  sport: Sport;
  competition: { id: string; name: string };
  teams: [MatchTeam, MatchTeam];
  state: MatchState;
  statusText: string;
  scheduledAt: string;
  startedAt?: string;
  venue?: string;
  scores: MatchScore[];
  minute?: number;
  winnerTeamId?: string;
  details?: {
    currentRunRate?: number;
    requiredRunRate?: number;
    events?: MatchEvent[];
    statistics?: Record<string, string | number>;
    scorecard?: unknown;
    lineups?: unknown;
    commentary?: unknown;
    fallOfWickets?: unknown;
    partnerships?: unknown;
  };
};

export type SportsFeed = {
  matches: SportsMatch[];
  competitions?: Array<{ id: string; name: string }>;
  page?: number;
  pageSize?: number;
  totalMatches?: number;
  totalPages?: number;
  lastUpdated: string;
  stale: boolean;
  staleSince?: string;
  provider: string;
  error?: string;
  warnings?: string[];
  refreshIntervalSeconds: number;
};

export type ProviderName = "openfootball" | "cricsheet" | "manual" | "cricketdata" | "api-football";
export type ExternalSportsProvider = Exclude<ProviderName, "manual">;

export type SportsHomepageSections = {
  showOnFieldToday: boolean;
  showFootballHighlights: boolean;
};

export type SportsConfig = {
  homepageSections: SportsHomepageSections;
  enabledSports: Sport[];
  providers: Record<ProviderName, { enabled: boolean }>;
  competitions: Array<{
    id: string;
    name: string;
    sport: Sport;
    enabled: boolean;
  }>;
  refreshIntervals: Record<"live" | "upcoming" | "results", number>;
  automaticSync: { enabled: boolean; intervalHours: number };
};

export const DEFAULT_SPORTS_CONFIG: SportsConfig = {
  homepageSections: {
    showOnFieldToday: true,
    showFootballHighlights: true,
  },
  enabledSports: ["cricket", "football"],
  providers: {
    openfootball: { enabled: true },
    cricsheet: { enabled: true },
    manual: { enabled: true },
    cricketdata: { enabled: false },
    "api-football": { enabled: false },
  },
  competitions: [],
  refreshIntervals: { live: 30, upcoming: 300, results: 900 },
  automaticSync: { enabled: true, intervalHours: 6 },
};

export const isSport = (value: string): value is Sport =>
  (SPORTS as readonly string[]).includes(value);
