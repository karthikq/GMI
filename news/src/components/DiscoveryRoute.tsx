import type { Metadata } from "next";
import { Suspense } from "react";
import DiscoveryListing from "@/components/DiscoveryListing";
import { Offline, PageSkeleton } from "@/components/States";
import { getDiscovery } from "@/lib/api";
import { DISCOVERY_PAGES, type DiscoveryKind } from "@/lib/taxonomy";
import { canonical } from "@/lib/seo";

// One server-rendered body shared by every discovery route — each page file
// only supplies its kind and the ?page param.
export function discoveryMetadata(kind: DiscoveryKind): Metadata {
  const meta = DISCOVERY_PAGES[kind];
  const url = canonical(`/${meta.slug}`);
  return {
    title: meta.title,
    description: meta.description,
    alternates: { canonical: url },
    openGraph: {
      title: meta.title,
      description: meta.description,
      url,
      type: "website",
      siteName: "Good Morning Indian",
    },
  };
}

async function Content({ kind, page }: { kind: DiscoveryKind; page: number }) {
  const result = await getDiscovery(kind, page);
  if (!result) return <Offline />;
  return <DiscoveryListing kind={kind} result={result} page={page} />;
}

export function DiscoveryPage(kind: DiscoveryKind) {
  return function Page({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
    return (
      <Suspense fallback={<PageSkeleton />}>
        <Inner kind={kind} searchParams={searchParams} />
      </Suspense>
    );
  };
}

async function Inner({
  kind,
  searchParams,
}: {
  kind: DiscoveryKind;
  searchParams: Promise<{ page?: string }>;
}) {
  const { page: raw } = await searchParams;
  const page = Math.max(1, parseInt(raw ?? "1", 10) || 1);
  return <Content kind={kind} page={page} />;
}
