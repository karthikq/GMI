import type { Metadata } from "next";
import SportsHome from "@/components/sports/SportsHome";
import { DEFAULT_SPORTS_CONFIG } from "@/lib/sports/types";
import { getSportsConfig } from "@/lib/sports/service";
import { fetchSectionBundle } from "@/lib/queries";
import { getSessionUser } from "@/lib/auth";
import { getSavedSlugs } from "@/lib/api";

export const metadata: Metadata = {
  title: "Sports Centre",
  description: "Live sports scores, fixtures and results.",
};

export default async function SportsPage() {
  const [config, bundle, user] = await Promise.all([
    getSportsConfig().catch(() => DEFAULT_SPORTS_CONFIG),
    fetchSectionBundle({ sectionSlug: "sports", page: 1 }).catch(() => null),
    getSessionUser(),
  ]);
  const slugs = bundle?.blocks.flatMap((block) => block.articles.map((article) => article.slug)) ?? [];
  const saved = user ? await getSavedSlugs(user.id, slugs).catch(() => []) : [];
  return <SportsHome enabledSports={config.enabledSports} bundle={bundle} signedIn={Boolean(user)} savedSlugs={new Set(saved)} />;
}
