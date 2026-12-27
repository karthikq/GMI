import { siteUrl } from "@/lib/seo";

function apiBase() {
  return (
    process.env.DISCOVERY_API_URL ??
    process.env.NEWS_API_URL ??
    (process.env.VERCEL ? siteUrl() : "http://localhost:4000")
  ).replace(/\/+$/, "");
}

export async function GET() {
  try {
    const response = await fetch(`${apiBase()}/api/sports/config/public`, {
      headers: { accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    return new Response(await response.text(), {
      status: response.status,
      headers: {
        "content-type": response.headers.get("content-type") || "application/json",
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    console.error("[sports-config] Public sports configuration request failed:", error);
    return Response.json({ error: "Sports configuration is temporarily unavailable." }, { status: 502 });
  }
}
