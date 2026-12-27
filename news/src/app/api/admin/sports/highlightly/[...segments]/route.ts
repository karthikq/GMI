import { getSessionUser } from "@/lib/auth";
import { siteUrl } from "@/lib/seo";

type RouteContext = { params: Promise<{ segments: string[] }> };
type Method = "GET" | "PUT" | "POST";

function apiBase() {
  return (
    process.env.DISCOVERY_API_URL ??
    process.env.NEWS_API_URL ??
    (process.env.VERCEL ? siteUrl() : "http://localhost:4000")
  ).replace(/\/+$/, "");
}

async function forward(request: Request, context: RouteContext, method: Method) {
  const user = await getSessionUser();
  if (!user || user.role !== "admin") {
    return Response.json({ error: "Only admins can manage sports settings." }, { status: 403 });
  }

  const { segments } = await context.params;
  const allowedPath = segments.join("/") === "config" ||
    (segments.join("/") === "cache/clear" && method === "POST");
  if (!allowedPath || (segments.join("/") === "config" && method === "POST")) {
    return Response.json({ error: "Unknown sports admin endpoint." }, { status: 404 });
  }

  const secret = process.env.DISCOVERY_INTERNAL_SECRET || process.env.PUSH_INTERNAL_SECRET || "";
  if (!secret) {
    return Response.json({ error: "Sports admin API is not configured." }, { status: 503 });
  }

  let body: string | undefined;
  if (method !== "GET") body = await request.text();

  let response: Response;
  try {
    response = await fetch(`${apiBase()}/api/sports/admin/${segments.map(encodeURIComponent).join("/")}`, {
      method,
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
      headers: {
        accept: "application/json",
        authorization: `Bearer ${secret}`,
        "x-actor-id": user.id,
        "x-actor-name": user.name || user.email || "Admin",
        "x-actor-role": user.role,
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body } : {}),
    });
  } catch (error) {
    console.error("[sports-admin] Highlightly configuration request failed:", error);
    return Response.json({ error: "The sports API service could not be reached." }, { status: 502 });
  }

  const payload = await response.text();
  return new Response(payload, {
    status: response.status,
    headers: {
      "content-type": response.headers.get("content-type") || "application/json",
      "cache-control": "no-store",
    },
  });
}

export function GET(request: Request, context: RouteContext) {
  return forward(request, context, "GET");
}

export function PUT(request: Request, context: RouteContext) {
  return forward(request, context, "PUT");
}

export function POST(request: Request, context: RouteContext) {
  return forward(request, context, "POST");
}
