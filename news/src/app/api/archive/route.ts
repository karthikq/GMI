import { NextRequest, NextResponse } from "next/server";
import { fetchArticles } from "@/lib/queries";
import { ARCHIVE_OPTIONS } from "@/lib/archive";
import { getViewer, viewerCan } from "@/lib/access";
import { isArticleType } from "@/lib/taxonomy";

const ALLOWED_DAYS = new Set(ARCHIVE_OPTIONS.map((o) => o.days));
const SORTS = new Set(["newest", "oldest", "most-read"]);

// GET /api/archive — the public contract is unchanged: ?days=N returns one
// of the fixed weekly buckets. Advanced parameters (q, section, subsection,
// author, type, from, to, sort, page) belong to the Premium Plus archive and
// are only honoured after the server-side entitlement check.
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const days = Number(sp.get("days"));

  const advanced = Boolean(
    sp.get("q") ||
      sp.get("section") ||
      sp.get("subsection") ||
      sp.get("author") ||
      sp.get("type") ||
      sp.get("from") ||
      sp.get("to") ||
      sp.get("sort") ||
      sp.get("page"),
  );

  try {
    if (advanced) {
      const viewer = await getViewer();
      if (!viewerCan(viewer, "premium-archives")) {
        return NextResponse.json(
          { error: "Advanced archive search needs a Premium Plus subscription." },
          { status: 403 },
        );
      }
      const page = Math.max(1, Number(sp.get("page")) || 1);
      const limit = 24;
      const type = sp.get("type") ?? "";
      const result = await fetchArticles({
        ...(sp.get("q") ? { q: String(sp.get("q")).slice(0, 120) } : {}),
        ...(sp.get("section") ? { section: String(sp.get("section")).slice(0, 60) } : {}),
        ...(sp.get("subsection")
          ? { subsection: String(sp.get("subsection")).slice(0, 60) }
          : {}),
        ...(sp.get("author") ? { author: String(sp.get("author")).slice(0, 80) } : {}),
        ...(isArticleType(type) ? { articleType: type } : {}),
        ...(sp.get("from") ? { from: String(sp.get("from")) } : {}),
        ...(sp.get("to") ? { to: String(sp.get("to")) } : {}),
        ...(SORTS.has(sp.get("sort") ?? "")
          ? { sort: sp.get("sort") as "newest" | "oldest" | "most-read" }
          : {}),
        limit,
        offset: (page - 1) * limit,
      });
      return NextResponse.json({ ...result, page, pages: Math.max(1, Math.ceil(result.total / limit)) });
    }

    if (!ALLOWED_DAYS.has(days)) {
      return NextResponse.json({ error: "Unsupported range." }, { status: 400 });
    }
    const result = await fetchArticles({ olderThanDays: days - 7, newerThanDays: days, limit: 4 });
    return NextResponse.json(result);
  } catch (error) {
    console.error("[news] archive query failed:", error);
    return NextResponse.json({ error: "Archive unavailable." }, { status: 502 });
  }
}
