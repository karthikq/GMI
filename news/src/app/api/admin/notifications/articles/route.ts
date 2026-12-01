import { err, isResponse, requirePermission, str } from "@/lib/notifications/http";
import { fetchArticlesBySlugs, searchArticles } from "@/lib/queries";

// GET /api/admin/notifications/articles?q= — searchable published-article
// picker for the notification composer.
export async function GET(request: Request) {
  const user = await requirePermission("create");
  if (isResponse(user)) return user;
  const q = str(new URL(request.url).searchParams.get("q"), 120) ?? "";
  try {
    const hits = await searchArticles(q);
    const articles = await fetchArticlesBySlugs(hits.map((h) => h.slug));
    const bySlug = new Map(articles.map((a) => [a.slug, a]));
    return Response.json({
      articles: hits.map((h) => {
        const a = bySlug.get(h.slug);
        return {
          slug: h.slug,
          title: h.title,
          sectionName: h.sectionName,
          dek: a?.dek ?? "",
          image: typeof a?.image === "string" ? a.image : "",
          desk: a?.section ?? "",
          url: `/article/${h.slug}`,
        };
      }),
    });
  } catch {
    return err("Search failed.", 500);
  }
}
