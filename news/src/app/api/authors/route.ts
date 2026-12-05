import { err } from "@/lib/notifications/http";
import { authorsDirectory } from "@/lib/follows";

// GET /api/authors?q=&desk=&role=journalist|editor&sort=recent|name&page=
// Public author directory — journalists and editors with public profiles.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const role = url.searchParams.get("role");
  const sort = url.searchParams.get("sort");
  const result = await authorsDirectory({
    q: url.searchParams.get("q") ?? undefined,
    desk: url.searchParams.get("desk") ?? undefined,
    ...(role === "journalist" || role === "editor" ? { role } : {}),
    ...(sort === "recent" || sort === "name" ? { sort } : {}),
    page: Number(url.searchParams.get("page")) || 1,
  }).catch(() => null);
  if (!result) return err("Couldn't load authors.", 500);
  return Response.json(result);
}
