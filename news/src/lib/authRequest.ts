import { createHash } from "node:crypto";

export function requestIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const value = forwarded?.split(",")[0]?.trim()
    || request.headers.get("x-real-ip")
    || "unknown";
  return createHash("sha256").update(value).digest("hex").slice(0, 24);
}

export function publicAppUrl(): string {
  const configured = process.env.AUTH_PUBLIC_APP_URL
    ?? process.env.SITE_URL
    ?? "http://localhost:3000";
  try {
    const url = new URL(configured);
    if (url.protocol === "http:" || url.protocol === "https:") {
      return url.toString().replace(/\/+$/, "");
    }
  } catch {}
  return "http://localhost:3000";
}

export async function stableResponseDelay(startedAt: number): Promise<void> {
  const remaining = 450 - (Date.now() - startedAt);
  if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
}
