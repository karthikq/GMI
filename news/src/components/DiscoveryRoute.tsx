import type { Metadata } from "next";
import { Suspense } from "react";
import DiscoveryListing from "@/components/DiscoveryListing";
import { Offline, PageSkeleton } from "@/components/States";
import { getDiscovery } from "@/lib/api";
import { DISCOVERY_PAGES, type DiscoveryKind } from "@/lib/taxonomy";
import { pageMeta } from "@/lib/seo";

// One server-rendered body shared by every discovery route — each page file
// only supplies its kind and the ?page param.
export function discoveryMetadata(kind: DiscoveryKind, page = 1): Metadata {
  const meta = DISCOVERY_PAGES[kind];
  return pageMeta({
    title: meta.title,
    description: meta.description,
    path: `/${meta.slug}${page > 1 ? `?page=${page}` : ""}`,
  });
}

export function createDiscoveryMetadata(kind: DiscoveryKind) {
  return async ({ searchParams }: { searchParams: Promise<{ page?: string }> }) => {
    const { page: rawPage } = await searchParams;
    const page = Math.max(1, Number.parseInt(rawPage ?? "1", 10) || 1);
    return discoveryMetadata(kind, page);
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
