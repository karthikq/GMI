import { err } from "@/lib/notifications/http";
import { fetchSavedSlugs } from "@/lib/queries";
import { getFollowStatuses } from "@/lib/follows";
import { parseSearchState, SEARCH_TABS, siteSearch } from "@/lib/search";

// Naive per-IP read throttle — the search page is server-rendered, this route
// serves autocomplete-adjacent pagination loads. In-memory is fine: worst
// case a deploy resets the window.
const reads = new Map<string, number>();
function throttled(ip: string): boolean {
  const bucket = Math.floor(Date.now() / 60_000);
  const key = `${ip}:${bucket}`;
  for (const [k] of reads) {
    if (!k.endsWith(`:${bucket}`) && !k.endsWith(`:${bucket - 1}`)) reads.delete(k);
  }
  const count = (reads.get(key) ?? 0) + 1;
  reads.set(key, count);
  return count > 60;
}

// GET /api/search?q=&type=all|articles|journalists|editors|desks&desk=&kind=&author=&date=&from=&to=&sort=&page=
// Paginated search results as JSON for client-side "load more". The search
// page itself is server-rendered; this endpoint only feeds appended pages.
export async function GET(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (throttled(ip)) return err("Too many requests — slow down.", 429);

  const url = new URL(request.url);
  const raw: Record<string, string | string[]> = {};
  for (const key of ["q", "type", "date", "from", "to", "sort", "page"]) {
    const value = url.searchParams.get(key);
    if (value) raw[key] = value;
  }
  raw.desk = url.searchParams.getAll("desk");
  raw.kind = url.searchParams.getAll("kind");
  raw.author = url.searchParams.getAll("author");

  const state = parseSearchState(raw);
  if (!SEARCH_TABS.includes(state.tab)) return err("Unknown result type.");

  const [{ getSessionUser }, results] = await Promise.all([
    import("@/lib/auth"),
    siteSearch(state).catch(() => null),
  ]);
  if (!results) return err("Search is unavailable right now.", 500);
  const user = await getSessionUser();

  // Follow + bookmark state for everything on this page, one batch lookup.
  const followTargets = [
    ...(results.journalists?.items ?? []).map((a) => ({ targetType: "author" as const, targetId: a.slug })),
    ...(results.editors?.items ?? []).map((a) => ({ targetType: "author" as const, targetId: a.slug })),
    ...(results.desks?.items ?? []).map((d) => ({ targetType: "desk" as const, targetId: d.slug })),
  ];
  const slugs = results.articles?.items.map((a) => a.slug) ?? [];
  const [followStatuses, savedSlugs] = await Promise.all([
    getFollowStatuses(user?.id, followTargets),
    user && slugs.length ? fetchSavedSlugs(user.id, slugs) : Promise.resolve([] as string[]),
  ]);

  return Response.json({
    counts: results.counts,
    articles: results.articles,
    journalists: results.journalists,
    editors: results.editors,
    desks: results.desks,
    savedSlugs,
    follows: Object.fromEntries(followStatuses),
  });
}
