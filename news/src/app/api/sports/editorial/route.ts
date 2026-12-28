import { siteUrl } from "@/lib/seo";

type UpstreamResult<T> = { data: T | null; error: string };

function apiBase() {
  return (
    process.env.DISCOVERY_API_URL ??
    process.env.NEWS_API_URL ??
    (process.env.VERCEL ? siteUrl() : "http://localhost:4000")
  ).replace(/\/+$/, "");
}

async function fetchJson<T>(path: string, label: string): Promise<UpstreamResult<T>> {
  try {
    const response = await fetch(`${apiBase()}${path}`, {
      headers: { accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    const text = await response.text();
    let data: T | null = null;
    try {
      data = JSON.parse(text) as T;
    } catch {
      return { data: null, error: `${label} returned an invalid response.` };
    }
    if (!response.ok) {
      const payload = data && typeof data === "object" ? data as { error?: unknown } : null;
      return {
        data: null,
        error: typeof payload?.error === "string" ? payload.error : `${label} request failed (${response.status}).`,
      };
    }
    return { data, error: "" };
  } catch (error) {
    console.error(`[sports-editorial] ${label} request failed.`, error);
    return { data: null, error: `${label} could not be loaded.` };
  }
}

export async function GET() {
  const [popular, breaking] = await Promise.all([
    fetchJson<{ articles?: unknown[] }>("/api/articles?category=sports&sort=popular&limit=5", "Popular sports stories"),
    fetchJson<unknown[]>("/api/ticker?section=sports&breaking=true", "Breaking sports news"),
  ]);
  const articles = Array.isArray(popular.data?.articles) ? popular.data.articles : [];
  const breakingItems = Array.isArray(breaking.data) ? breaking.data : [];
  const errors = [popular.error, breaking.error].filter(Boolean);

  return Response.json(
    { articles, breaking: breakingItems, errors },
    { headers: { "cache-control": "no-store" } },
  );
}
