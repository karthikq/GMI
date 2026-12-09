import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import DiscoveryBoard from "@/components/discovery/DiscoveryBoard";
import { PageSkeleton } from "@/components/States";
import { getSessionUser } from "@/lib/auth";
import { getDiscoveryDashboard, type DiscoveryDashboard } from "@/lib/discovery";
import { getSectionTree } from "@/lib/api";

export const metadata: Metadata = { title: "News Discovery", robots: { index: false } };

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const FILTER_KEYS = ["q", "status", "desk", "subsection", "sourceId", "from", "to", "page"];

async function DiscoveryContent({ searchParams }: Props) {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  if (user.role !== "admin" && user.role !== "editor") {
    return (
      <section className="compose">
        <p className="kicker">Newsroom</p>
        <h1>News Discovery</h1>
        <p className="form-note error" role="status">
          News discovery is only available to admins and editors.
        </p>
      </section>
    );
  }

  const raw = await searchParams;
  const params = new URLSearchParams();
  for (const key of FILTER_KEYS) {
    const value = raw[key];
    if (typeof value === "string" && value.trim()) params.set(key, value.trim());
  }

  let dashboard: DiscoveryDashboard | null = null;
  let loadError = "";
  try {
    dashboard = await getDiscoveryDashboard(params, { id: user.id, name: user.name || user.email });
  } catch (error) {
    loadError = error instanceof Error ? error.message : "Discovery service is unavailable.";
  }
  if (!dashboard) {
    return (
      <section className="compose">
        <p className="kicker">Admin</p>
        <h1>News Discovery</h1>
        <p className="form-note error" role="status">
          {loadError || "Discovery service is unavailable."}
        </p>
      </section>
    );
  }

  const tree = await getSectionTree().catch(() => []);
  return (
    <>
      <header className="page-head">
        <p className="kicker">Admin</p>
        <h1>News Discovery</h1>
        <p>
          Monitor official feeds, triage leads and send only attributed excerpts into the normal
          editorial workflow.{" "}
          {user.role === "admin" && (
            <Link href="/admin/sources" className="more">
              Source management →
            </Link>
          )}
        </p>
      </header>
      <DiscoveryBoard
        data={dashboard}
        desks={tree ?? []}
        filters={{
          q: params.get("q") ?? "",
          status: params.get("status") ?? "",
          desk: params.get("desk") ?? "",
          subsection: params.get("subsection") ?? "",
          sourceId: params.get("sourceId") ?? "",
          from: params.get("from") ?? "",
          to: params.get("to") ?? "",
        }}
      />
    </>
  );
}

export default function NewsDiscoveryPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DiscoveryContent {...props} />
    </Suspense>
  );
}
