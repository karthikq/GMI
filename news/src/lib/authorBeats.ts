export const AUTHOR_BEATS = [
  "markets",
  "health",
  "sports",
  "daily-news",
  "politics",
  "technology",
  "entertainment",
  "general",
] as const;

export type AuthorBeat = (typeof AUTHOR_BEATS)[number];

export type BeatConfig = {
  showEquitiesWatch: boolean;
  showPolicyTracker: boolean;
  showSeriesHub: boolean;
  showCityDesks: boolean;
};

export type BeatData = {
  trackedTickers: string[];
  cityDesks: string[];
  seriesTag: string;
};

export type AuthorProfileFields = {
  beat: AuthorBeat;
  secondaryBeats: string[];
  beatConfig: BeatConfig;
  beatData: BeatData;
};

export const DEFAULT_BEAT_CONFIG: BeatConfig = {
  showEquitiesWatch: false,
  showPolicyTracker: false,
  showSeriesHub: false,
  showCityDesks: false,
};

export const DEFAULT_BEAT_DATA: BeatData = {
  trackedTickers: [],
  cityDesks: [],
  seriesTag: "",
};

export function isAuthorBeat(value: unknown): value is AuthorBeat {
  return typeof value === "string" && AUTHOR_BEATS.includes(value as AuthorBeat);
}

export function cleanStringList(value: unknown, maxItems = 30, maxLength = 60): string[] | null {
  if (!Array.isArray(value)) return null;
  const cleaned = value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().slice(0, maxLength))
    .filter(Boolean);
  return [...new Set(cleaned)].slice(0, maxItems);
}

export function normalizeBeatConfig(value: unknown): BeatConfig {
  const config =
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  return {
    showEquitiesWatch:
      typeof config.showEquitiesWatch === "boolean"
        ? config.showEquitiesWatch
        : DEFAULT_BEAT_CONFIG.showEquitiesWatch,
    showPolicyTracker:
      typeof config.showPolicyTracker === "boolean"
        ? config.showPolicyTracker
        : DEFAULT_BEAT_CONFIG.showPolicyTracker,
    showSeriesHub:
      typeof config.showSeriesHub === "boolean"
        ? config.showSeriesHub
        : DEFAULT_BEAT_CONFIG.showSeriesHub,
    showCityDesks:
      typeof config.showCityDesks === "boolean"
        ? config.showCityDesks
        : DEFAULT_BEAT_CONFIG.showCityDesks,
  };
}

export function normalizeBeatData(value: unknown): BeatData {
  const data =
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const trackedTickers = cleanStringList(data.trackedTickers, 50, 20) ?? [];
  return {
    trackedTickers: [...new Set(trackedTickers.map((ticker) => ticker.toUpperCase()))],
    cityDesks: cleanStringList(data.cityDesks, 30, 60) ?? [],
    seriesTag: typeof data.seriesTag === "string" ? data.seriesTag.trim().slice(0, 80) : "",
  };
}
