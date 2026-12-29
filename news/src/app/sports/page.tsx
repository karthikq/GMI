import SportsHome from "@/components/sports/SportsHome";
import type { Article } from "@/lib/api";
import { fetchSectionBundle } from "@/lib/queries";
import { getSessionUser } from "@/lib/auth";
import { getFootballVideos } from "@/lib/footballVideos";
import { pageMeta } from "@/lib/seo";
import { getSportsConfig, getSportsMatches } from "@/lib/sports/service";

export const metadata = pageMeta({
  title: "Sports",
  description: "Reporting, analysis and stories from across Indian and global sport.",
  path: "/sports",
});

export default async function SportsPage() {
  const [bundle, user, sportsConfig] = await Promise.all([
    fetchSectionBundle({ sectionSlug: "sports", page: 1 }),
    getSessionUser(),
    getSportsConfig(),
  ]);

  const [videos, liveFeeds] = await Promise.all([
    sportsConfig.homepageSections.showFootballHighlights
      ? getFootballVideos().catch((error: unknown) => {
          console.error("[sports] Football highlights could not be loaded.", error);
          return [];
        })
      : Promise.resolve([]),
    sportsConfig.homepageSections.showOnFieldToday
      ? Promise.all(
          sportsConfig.enabledSports.map(async (sport) =>
            getSportsMatches({ sport, state: "all", page: 1 }).catch(() => null),
          ),
        )
      : Promise.resolve([]),
  ]);
  const liveMatches = liveFeeds.flatMap((feed) => feed?.matches ?? []);
  const articleMap = new Map<string, Article>();
  for (const block of bundle?.blocks ?? []) {
    for (const article of block.articles) articleMap.set(article.slug, article);
    for (const subsection of block.subsections ?? []) {
      for (const article of subsection.articles) articleMap.set(article.slug, article);
    }
  }
  for (const article of bundle?.feed?.articles ?? []) articleMap.set(article.slug, article);
  const articles = [...articleMap.values()].sort((left, right) =>
    Date.parse(right.publishedAt) - Date.parse(left.publishedAt),
  );

  return (
    <SportsHome
      videos={videos}
      liveMatches={liveMatches}
      articles={articles}
      role={user?.role}
      homepageSections={sportsConfig.homepageSections}
    />
  );
}
