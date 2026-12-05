import { isResponse, requireUser } from "@/lib/notifications/http";
import { followingFeed } from "@/lib/follows";

// GET /api/follows/feed?filter=all|desks|journalists|editors&page=
// Published stories from the reader's followed desks and authors.
export async function GET(request: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const url = new URL(request.url);
  const result = await followingFeed(user.id, {
    filter: url.searchParams.get("filter") ?? "all",
    page: Number(url.searchParams.get("page")) || 1,
  });
  return Response.json(result);
}
