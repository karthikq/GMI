import { Router } from "express";

const DEFAULT_HOST = "free-football-soccer-videos.p.rapidapi.com";
const CACHE_TTL_MS = 15 * 60 * 1000;
const router = Router();
let cache;

function record(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}

function text(value) {
  return typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
}

function fieldText(value) {
  return text(value) || text(record(value)?.name) || text(record(value)?.title);
}

function httpsUrl(value) {
  const raw = text(value);
  if (!raw) return "";
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && !url.username && !url.password ? url.toString() : "";
  } catch {
    return "";
  }
}

function extractEmbedSrc(embed) {
  if (typeof embed !== "string") return "";
  const match = embed.match(/<iframe\b[^>]*?\bsrc\s*=\s*(["'])(https:\/\/[^"']+)\1[^>]*>/i);
  return match ? httpsUrl(match[2].replace(/&amp;/g, "&")) : "";
}

function feedItems(payload) {
  if (Array.isArray(payload)) return payload;
  const root = record(payload);
  if (!root) return [];
  for (const key of ["response", "data", "items", "videos"]) {
    if (Array.isArray(root[key])) return root[key];
  }
  return [];
}

export function normalizeFootballVideos(payload) {
  const items = [];
  feedItems(payload).forEach((value, matchIndex) => {
    const match = record(value);
    if (!match) return;
    const videos = Array.isArray(match.videos) && match.videos.length ? match.videos : [match];
    videos.forEach((value, videoIndex) => {
      const video = record(value);
      const title = fieldText(match.title) || fieldText(video?.title) || "Football highlights";
      const videoTitle = fieldText(video?.title);
      const matchviewUrl = httpsUrl(match.matchviewUrl);
      const embedSrc = extractEmbedSrc(video?.embed);
      const id = text(video?.id) || text(match.id) ||
        `${matchviewUrl || title}-${videoIndex}`;
      items.push({
        id: `${id}:${matchIndex}:${videoIndex}`,
        ...(text(match.matchKey || match.match_key) ? { matchKey: text(match.matchKey || match.match_key) } : {}),
        title,
        competition: fieldText(match.competition),
        date: text(match.date),
        thumbnail: httpsUrl(match.thumbnail),
        matchviewUrl,
        videoTitle,
        embedSrc,
      });
    });
  });
  return items;
}

export function clearFootballVideosCache() {
  cache = undefined;
}

async function getHighlights(_req, res) {
  if (cache && Date.now() - cache.fetchedAt < CACHE_TTL_MS) {
    return res.json({ source: "cache", items: cache.items });
  }

  const apiKey = process.env.RAPIDAPI_KEY?.trim();
  if (!apiKey) {
    return res.status(503).json({ error: "Football videos provider is not configured." });
  }

  const host = process.env.RAPIDAPI_FOOTBALL_VIDEOS_HOST?.trim() || DEFAULT_HOST;
  let upstream;
  try {
    upstream = await fetch(`https://${host}/`, {
      headers: {
        accept: "application/json",
        "X-RapidAPI-Key": apiKey,
        "X-RapidAPI-Host": host,
      },
      signal: AbortSignal.timeout(12_000),
    });
  } catch (error) {
    console.error("[football-videos] RapidAPI request failed.", error);
    return res.status(502).json({ error: "Football video highlights are temporarily unavailable." });
  }

  if (!upstream.ok) {
    return res.status(502).json({ error: "Football video provider returned an error." });
  }

  let payload;
  try {
    payload = await upstream.json();
  } catch {
    return res.status(502).json({ error: "Football video provider returned an invalid response." });
  }

  const items = normalizeFootballVideos(payload);
  cache = { fetchedAt: Date.now(), items };
  return res.json({ source: "live", items });
}

router.get(["/highlights", "/videos"], getHighlights);

export default router;
