import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import SubsectionPage from "@/components/SubsectionPage";
import { getSectionTree } from "@/lib/api";
import { pageMeta } from "@/lib/seo";

type Props = {
  params: Promise<{ sport: string }>;
  searchParams: Promise<{ page?: string }>;
};

const LEGACY_SPORT_SLUGS: Record<string, string> = {
  "formula-1": "motorsports",
  motorsport: "motorsports",
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ sport }, query] = await Promise.all([params, searchParams]);
  const tree = await getSectionTree();
  const section = tree?.find((item) => item.slug === "sports");
  const subsection = section?.children?.find((item) => item.slug === sport);
  if (!section || !subsection) return {};
  const page = Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1);
  return pageMeta({
    title: subsection.seoTitle ?? `${subsection.name} — Sports`,
    description:
      subsection.seoDescription ??
      subsection.blurb ??
      `Latest ${subsection.name} news and analysis.`,
    path: `/sports/${subsection.slug}${page > 1 ? `?page=${page}` : ""}`,
  });
}

export default async function SportsSubsectionPage({ params, searchParams }: Props) {
  const [{ sport }, { page: rawPage }] = await Promise.all([params, searchParams]);
  const legacyTarget = LEGACY_SPORT_SLUGS[sport];
  if (legacyTarget) permanentRedirect(`/sports/${legacyTarget}`);

  const tree = await getSectionTree();
  const sports = tree?.find((item) => item.slug === "sports");
  if (!sports?.children?.some((item) => item.slug === sport)) notFound();

  const page = Math.max(1, Number.parseInt(rawPage ?? "1", 10) || 1);
  return <SubsectionPage sectionSlug="sports" subsectionSlug={sport} page={page} />;
}
