import SportsHome from "@/components/sports/SportsHome";
import { fetchSectionBundle, fetchLayoutConfig } from "@/lib/queries";
import { getSessionUser } from "@/lib/auth";
import { getSavedSlugs } from "@/lib/api";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Sports",
  description: "Reporting, analysis and stories from across Indian and global sport.",
  path: "/sports",
});

export default async function SportsPage() {
  const [layout, bundle, user] = await Promise.all([
    fetchLayoutConfig("sports"),
    fetchSectionBundle({ sectionSlug: "sports", page: 1 }),
    getSessionUser(),
  ]);
  const slugs = bundle?.blocks.flatMap((block) => block.articles.map((article) => article.slug)) ?? [];
  const saved = user ? await getSavedSlugs(user.id, slugs) : [];
  return (
    <SportsHome
      bundle={bundle}
      sportsExplore={layout?.sportsExplore}
      signedIn={Boolean(user)}
      savedSlugs={new Set(saved)}
    />
  );
}
