import { isResponse, requireUser } from "@/lib/notifications/http";
import { listFollows, type FollowListSort, type FollowListTab } from "@/lib/follows";

// GET /api/follows/list?tab=desks|journalists|editors&q=&sort=&page=&per=
// The signed-in reader's followed entities, enriched for the manage page.
export async function GET(request: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const url = new URL(request.url);
  const result = await listFollows(user.id, {
    tab: url.searchParams.get("tab") as FollowListTab,
    q: url.searchParams.get("q") ?? undefined,
    sort: url.searchParams.get("sort") as FollowListSort,
    page: Number(url.searchParams.get("page")) || 1,
    per: Number(url.searchParams.get("per")) || 12,
  });
  return Response.json(result);
}
