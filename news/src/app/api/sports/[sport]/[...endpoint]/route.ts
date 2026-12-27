import { siteUrl } from "@/lib/seo";

const SPORTS = new Set([
  "cricket",
  "football",
  "basketball",
  "nba",
  "american-football",
  "hockey",
  "nhl",
  "baseball",
  "rugby",
  "volleyball",
  "handball",
]);

type RouteContext = { params: Promise<{ sport: string; endpoint: string[] }> };

function apiBase() {
  return (
    process.env.DISCOVERY_API_URL ??
    process.env.NEWS_API_URL ??
    (process.env.VERCEL ? siteUrl() : "http://localhost:4000")
  ).replace(/\/+$/, "");
}

export async function GET(request: Request, context: RouteContext) {
  const { sport, endpoint } = await context.params;
  if (!SPORTS.has(sport) || !endpoint.length || endpoint.some((part) => part === "." || part === "..")) {
    return Response.json({ error: "Invalid sports endpoint." }, { status: 400 });
  }

  const incomingUrl = new URL(request.url);
  const path = [sport, ...endpoint].map(encodeURIComponent).join("/");
  try {
    const response = await fetch(`${apiBase()}/api/sports/${path}${incomingUrl.search}`, {
      headers: { accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    return new Response(await response.text(), {
      status: response.status,
      headers: {
        "content-type": response.headers.get("content-type") || "application/json",
        ...(response.headers.get("x-cache") ? { "x-cache": response.headers.get("x-cache")! } : {}),
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    console.error("[sports-proxy] Highlightly request failed:", error);
    return Response.json({ error: "The sports API service could not be reached." }, { status: 502 });
  }
}
