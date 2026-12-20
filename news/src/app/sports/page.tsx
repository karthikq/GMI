import SportsHome from "@/components/sports/SportsHome";
import { fetchSectionBundle, fetchLayoutConfig } from "@/lib/queries";
import { getSessionUser } from "@/lib/auth";
import { getSavedSlugs } from "@/lib/api";
import { pageMeta } from "@/lib/seo";
import { getSectionTree } from "@/lib/api";
import { listWebStories } from "@/lib/webStories";
import { collections, connect } from "@/lib/db";
import { getSportsConfig, getSportsMatches } from "@/lib/sports/service";
import { PUBLISHED, RELEASED } from "@/lib/queries";

export const metadata = pageMeta({
  title: "Sports",
  description: "Reporting, analysis and stories from across Indian and global sport.",
  path: "/sports",
});

export default async function SportsPage() {
  const [layout, bundle, user, tree] = await Promise.all([
    fetchLayoutConfig("sports"),
    fetchSectionBundle({ sectionSlug: "sports", page: 1 }),
    getSessionUser(),
    getSectionTree(),
  ]);
  const slugs = bundle?.blocks.flatMap((block) => block.articles.map((article) => article.slug)) ?? [];
  const saved = user ? await getSavedSlugs(user.id, slugs) : [];
  const sports = tree?.find((item) => item.slug === "sports");
  const subsections = (sports?.children ?? []).filter((item) => item.active !== false);

  await connect();
  const publicArticleFilter = { $and: [PUBLISHED(), RELEASED(), { $or: [{ section: "sports" }, { sectionSlug: "sports" }] }] };
  const [articleCountsRows, storyCountsRows, sportsStories, sportsConfig] = await Promise.all([
    collections.articles.aggregate<{ _id: string; count: number }>([
      { $match: publicArticleFilter },
      { $group: { _id: { $ifNull: ["$subsection", "$subsectionId"] }, count: { $sum: 1 } } },
    ]).toArray(),
    collections.webStories.aggregate<{ _id: string; count: number }>([
      { $match: { status: "published", deskSlug: "sports" } },
      { $group: { _id: { $ifNull: ["$subsectionId", "$subsection"] }, count: { $sum: 1 } } },
    ]).toArray(),
    listWebStories({ publicOnly: true, desk: "sports", limit: 6, sort: "featured" }),
    getSportsConfig(),
  ]);

  const subsectionById = new Map(subsections.filter((item) => item.id).map((item) => [item.id!, item.slug]));
  const articleCounts: Record<string, number> = {};
  for (const row of articleCountsRows) {
    const slug = subsectionById.get(String(row._id)) ?? String(row._id);
    if (subsections.some((item) => item.slug === slug)) articleCounts[slug] = (articleCounts[slug] ?? 0) + row.count;
  }
  const storyCounts: Record<string, number> = {};
  for (const row of storyCountsRows) {
    const slug = subsectionById.get(String(row._id)) ?? String(row._id);
    if (subsections.some((item) => item.slug === slug)) storyCounts[slug] = (storyCounts[slug] ?? 0) + row.count;
  }

  const liveFeeds = await Promise.all(
    sportsConfig.enabledSports.map(async (sport) =>
      getSportsMatches({ sport, state: "all", page: 1 }).catch(() => null),
    ),
  );
  const matches = liveFeeds.flatMap((feed) => feed?.matches ?? [])
    .filter((match) => ["live", "upcoming"].includes(match.state))
    .sort((a, b) => (a.state === "live" ? -1 : b.state === "live" ? 1 : 0))
    .slice(0, 8);
  const liveCounts: Record<string, number> = {};
  for (const feed of liveFeeds) {
    for (const match of feed?.matches ?? []) {
      if (match.state !== "live") continue;
      const slug = match.sport === "formula-1" ? "motorsports" : match.sport;
      liveCounts[slug] = (liveCounts[slug] ?? 0) + 1;
    }
  }

  return (
    <SportsHome
      bundle={bundle}
      sportsExplore={layout?.sportsExplore}
      signedIn={Boolean(user)}
      savedSlugs={new Set(saved)}
      subsections={subsections}
      stories={sportsStories.stories}
      matches={matches}
      liveCounts={liveCounts}
      articleCounts={articleCounts}
      storyCounts={storyCounts}
      role={user?.role}
    />
  );
}
