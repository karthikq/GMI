import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import DiscoveryBoard from "@/components/discovery/DiscoveryBoard";
import { PageSkeleton } from "@/components/States";
import { getSessionUser } from "@/lib/auth";
import {
  getDiscoveryDashboard,
  getDiscoveryRadar,
  getNewsroomJournalists,
  getStoryCoverage,
  getTrendingTopics,
  type DiscoveryDashboard,
  type StoryCoverage,
  type StoryCluster,
  type TrendingTopic,
} from "@/lib/discovery";
import { getSectionTree } from "@/lib/api";
import { isEditorial } from "@/lib/roles";

export const metadata: Metadata = { title: "News Discovery", robots: { index: false } };

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const FILTER_KEYS = ["q", "status", "desk", "subsection", "sourceId", "from", "to", "page"];
const TABS = new Set([
  "overview",
  "radar",
  "trending",
  "stories",
  "saved",
  "converted",
  "dismissed",
]);

async function DiscoveryContent({ searchParams }: Props) {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  if (!isEditorial(user.role)) {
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
  const tab = typeof raw.tab === "string" && TABS.has(raw.tab) ? raw.tab : "overview";
  const actor = { id: user.id, name: user.name || user.email, role: user.role };
  const params = new URLSearchParams();
  for (const key of FILTER_KEYS) {
    const value = raw[key];
    if (typeof value === "string" && value.trim()) params.set(key, value.trim());
  }

  let dashboard: DiscoveryDashboard | null = null;
  let radar: { enabled: boolean; clusters: StoryCluster[]; pagination: DiscoveryDashboard["pagination"] } | null = null;
  let topics: TrendingTopic[] = [];
  let coverage: StoryCoverage | null = null;
  let journalists: Array<{ id: string; name: string; role: string }> = [];
  let moduleError = "";
  let loadError = "";
  try {
    const dashboardParams = new URLSearchParams(params);
    if (tab === "saved") dashboardParams.set("status", "saved");
    if (tab === "converted") dashboardParams.set("status", "converted");
    if (tab === "dismissed") dashboardParams.set("status", "dismissed");
    dashboard = await getDiscoveryDashboard(dashboardParams, actor);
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

  try {
    if (tab === "radar") {
      radar = await getDiscoveryRadar(params, actor);
      journalists = (await getNewsroomJournalists(actor)).journalists;
    }
    if (tab === "trending") {
      const trendParams = new URLSearchParams(params);
      trendParams.set("period", typeof raw.period === "string" ? raw.period : "24h");
      topics = (await getTrendingTopics(trendParams, actor)).topics;
    }
    if (typeof raw.clusterId === "string" && raw.clusterId) {
      coverage = await getStoryCoverage(raw.clusterId, actor);
    }
  } catch (error) {
    moduleError = error instanceof Error ? error.message : "Newsroom monitoring data is unavailable.";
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
          {(user.role === "admin" || user.role === "editor") && (
            <Link href="/admin/sources" className="more">Source management →</Link>
          )}{" "}
          {user.role === "admin" && (
            <Link href="/admin/discovery/settings" className="more">Newsroom settings →</Link>
          )}
        </p>
      </header>
      <DiscoveryBoard
        data={dashboard}
        desks={tree ?? []}
        filters={{
          tab,
          q: params.get("q") ?? "",
          status: tab === "saved" ? "saved" : tab === "converted" ? "converted" : tab === "dismissed" ? "dismissed" : params.get("status") ?? "",
          desk: params.get("desk") ?? "",
          subsection: params.get("subsection") ?? "",
          sourceId: params.get("sourceId") ?? "",
          from: params.get("from") ?? "",
          to: params.get("to") ?? "",
          period: typeof raw.period === "string" ? raw.period : "24h",
        }}
        radar={radar}
        topics={topics}
        coverage={coverage}
        journalists={journalists}
        moduleError={moduleError}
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
