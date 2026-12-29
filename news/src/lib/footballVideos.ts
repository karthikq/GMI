export type FootballVideo = {
  id: string;
  matchKey?: string;
  title: string;
  competition: string;
  date: string;
  thumbnail: string;
  matchviewUrl: string;
  videoTitle: string;
  embedSrc: string;
  duration?: string;
  summary?: string;
};

type FootballVideosResponse = {
  items?: unknown;
};

function isFootballVideo(value: unknown): value is FootballVideo {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  return ["id", "title", "competition", "date", "thumbnail", "matchviewUrl", "videoTitle", "embedSrc"]
    .every((key) => typeof item[key] === "string") &&
    (item.matchKey === undefined || typeof item.matchKey === "string") &&
    (item.duration === undefined || typeof item.duration === "string") &&
    (item.summary === undefined || typeof item.summary === "string");
}

function apiBase() {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim() || process.env.NEWS_API_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  return process.env.VERCEL ? "https://goodmorningindian.com" : "http://localhost:4000";
}

export async function getFootballVideos(): Promise<FootballVideo[]> {
  const response = await fetch(`${apiBase()}/api/sports/football/videos`, {
    headers: { accept: "application/json" },
    next: { revalidate: 900 },
  });
  if (!response.ok) {
    throw new Error(`Football video highlights request failed (${response.status}).`);
  }

  const payload = await response.json() as FootballVideosResponse;
  if (!Array.isArray(payload.items)) {
    throw new Error("Football video highlights returned an invalid response.");
  }

  const deduplicated = new Map<string, FootballVideo>();
  for (const value of payload.items) {
    if (!isFootballVideo(value)) continue;
    const key = value.matchKey?.trim() || value.title.toLowerCase().trim();
    if (key && !deduplicated.has(key)) deduplicated.set(key, value);
  }
  return [...deduplicated.values()];
}
