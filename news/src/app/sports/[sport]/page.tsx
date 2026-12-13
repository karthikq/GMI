import type { Metadata } from "next";
import { notFound } from "next/navigation";
import SportsHome from "@/components/sports/SportsHome";
import { getSportsConfig } from "@/lib/sports/service";
import { DEFAULT_SPORTS_CONFIG, isSport } from "@/lib/sports/types";
import { fetchSectionBundle } from "@/lib/queries";

export const metadata: Metadata = {
  title: "Sports",
  description: "Scores, fixtures and results by sport.",
};

export default async function SportsBySportPage({ params }: { params: Promise<{ sport: string }> }) {
  const { sport } = await params;
  if (!isSport(sport)) notFound();
  const [config, bundle] = await Promise.all([
    getSportsConfig().catch(() => DEFAULT_SPORTS_CONFIG),
    fetchSectionBundle({ sectionSlug: "sports", subsectionSlug: sport, page: 1 }).catch(() => null),
  ]);
  const newsArticles = bundle?.blocks.flatMap((block) => block.articles).slice(0, 6) ?? [];
  return <SportsHome enabledSports={config.enabledSports} activeSport={sport} newsArticles={newsArticles} />;
}
