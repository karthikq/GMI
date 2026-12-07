import { err } from "@/lib/notifications/http";
import { MAX_QUERY_LENGTH, searchSuggestions } from "@/lib/search";

// Per-IP throttle — suggestions fire on a debounce, so a stuck loop or script
// shouldn't turn into a query storm.
const reads = new Map<string, number>();
function throttled(ip: string): boolean {
  const bucket = Math.floor(Date.now() / 60_000);
  const key = `${ip}:${bucket}`;
  for (const [k] of reads) {
    if (!k.endsWith(`:${bucket}`) && !k.endsWith(`:${bucket - 1}`)) reads.delete(k);
  }
  const count = (reads.get(key) ?? 0) + 1;
  reads.set(key, count);
  return count > 80;
}

// GET /api/search/suggest?q=
// Autocomplete groups for the search page input: published stories, topic
// tags, desks, journalists and editors. Empty payload under two characters.
export async function GET(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (throttled(ip)) return err("Too many requests — slow down.", 429);

  const url = new URL(request.url);
  const q = String(url.searchParams.get("q") ?? "")
    .replace(/[\u0000-\u001f]/g, " ")
    .trim()
    .slice(0, MAX_QUERY_LENGTH);
  if (q.length < 2) {
    return Response.json({ stories: [], topics: [], desks: [], journalists: [], editors: [] });
  }
  const result = await searchSuggestions(q).catch(() => null);
  if (!result) return err("Suggestions are unavailable right now.", 500);
  return Response.json(result);
}
