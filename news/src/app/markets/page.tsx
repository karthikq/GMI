import type { Metadata } from "next";
import { Suspense } from "react";
import SectionRenderer from "@/components/editorial/SectionRenderer";
import SubsectionNav from "@/components/SubsectionNav";
import { Offline, PageSkeleton } from "@/components/States";
import { getMarketViews, getSavedSlugs, getSectionBundle, getSectionTree } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { pageMeta } from "@/lib/seo";

type Props = {
  searchParams: Promise<{ page?: string }>;
};

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { page: raw } = await searchParams;
  const page = Math.max(1, parseInt(raw ?? "1", 10) || 1);
  return pageMeta({
    title: "Markets",
    description: "Market figures, movers and the trading day on Good Morning Indian.",
    path: `/markets${page > 1 ? `?page=${page}` : ""}`,
  });
}

async function MarketsContent({ searchParams }: Props) {
  const { page: raw } = await searchParams;
  const page = Math.max(1, parseInt(raw ?? "1", 10) || 1);
  const [markets, tree, bundle, user] = await Promise.all([
    getMarketViews(),
    getSectionTree(),
    getSectionBundle({ sectionSlug: "markets", page }),
    getSessionUser(),
  ]);
  if (!markets) return <Offline />;
  const section = tree?.find((item) => item.slug === "markets");
  const flattenBlocks = (blocks: NonNullable<typeof bundle>["blocks"]): string[] =>
    blocks.flatMap((block) => [
      ...block.articles.map((article) => article.slug),
      ...flattenBlocks(block.subsections ?? []),
    ]);
  const slugs = bundle
    ? [...flattenBlocks(bundle.blocks), ...(bundle.feed?.articles.map((article) => article.slug) ?? [])]
    : [];
  const saved = user && slugs.length ? await getSavedSlugs(user.id, slugs) : null;

  // Transparency: show where the numbers come from and how fresh the newest
  // quote is — readers should never have to guess.
  const latest = markets.reduce((max, m) => Math.max(max, m.updated ?? 0), 0);
  const stamp = latest
    ? new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        timeZoneName: "short",
      }).format(latest)
    : null;

  return (
    <>
      <header className="page-head">
        <h1>Markets</h1>
        <p>Live indices, commodities and currencies from across the trading day.</p>
        <p className="market-source">
          Source: Yahoo Finance · figures may be delayed
          {stamp ? ` · last update ${stamp}` : ""}
        </p>
        {section?.children?.length ? (
          <SubsectionNav section={section} items={section.children} />
        ) : null}
      </header>
      {bundle && (
        <SectionRenderer
          bundle={bundle}
          page={page}
          basePath="/markets"
          signedIn={Boolean(user)}
          savedSlugs={new Set(saved ?? [])}
          marketData={markets}
        />
      )}
    </>
  );
}


export default function MarketsPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <MarketsContent {...props} />
    </Suspense>
  );
}
