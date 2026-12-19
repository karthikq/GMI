import { isResponse, requireUser } from "@/lib/notifications/http";
import { followingFeed } from "@/lib/follows";
import { fetchSavedSlugs } from "@/lib/queries";

// GET /api/follows/feed?filter=all|desks|journalists|editors&target=<slug>&sort=newest|oldest&page=
// Published stories from the reader's followed desks and authors. `savedSlugs`
// marks which of the returned stories the reader already bookmarked.
export async function GET(request: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const url = new URL(request.url);
  const result = await followingFeed(user.id, {
    filter: url.searchParams.get("filter") ?? "all",
    target: url.searchParams.get("target") ?? "",
    sort: url.searchParams.get("sort") ?? "newest",
    page: Number(url.searchParams.get("page")) || 1,
    pageSize: Math.min(Math.max(Number(url.searchParams.get("pageSize")) || 12, 1), 50),
  });
  const savedSlugs = await fetchSavedSlugs(
    user.id,
    result.articles.map((a) => a.slug),
  );
  return Response.json(
    { ...result, savedSlugs },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
