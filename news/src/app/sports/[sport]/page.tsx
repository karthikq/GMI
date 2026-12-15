import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import SubsectionPage from "@/components/SubsectionPage";
import { getSectionTree } from "@/lib/api";
import { canonical } from "@/lib/seo";

type Props = {
  params: Promise<{ sport: string }>;
  searchParams: Promise<{ page?: string }>;
};

const LEGACY_SPORT_SLUGS: Record<string, string> = {
  "formula-1": "motorsports",
  motorsport: "motorsports",
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { sport } = await params;
  const tree = await getSectionTree();
  const section = tree?.find((item) => item.slug === "sports");
  const subsection = section?.children?.find((item) => item.slug === sport);
  if (!section || !subsection) return {};
  const title = subsection.seoTitle ?? `${subsection.name} — Sports`;
  const description =
    subsection.seoDescription ??
    subsection.blurb ??
    `Latest ${subsection.name} news and analysis.`;
  const url = canonical(`/sports/${subsection.slug}`);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: "website", siteName: "Good Morning Indian" },
  };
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
