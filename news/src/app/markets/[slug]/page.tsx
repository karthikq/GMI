import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
  getMarketAlerts,
  getMarketAnalysis,
  getMarketConstituents,
  getMarketDaily,
  getMarketDetail,
  getMarketNews,
  getMarketTrending,
  getMarketViews,
  getMarketWatching,
  getSectionTree,
} from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { isMarketRange, instrumentBySlug, planAtLeast, type MarketPoint, type MarketRange } from "@/lib/markets";
import type { MarketDetail } from "@/lib/api";
import QuoteChart from "@/components/QuoteChart";
import { PageSkeleton } from "@/components/States";
import SubsectionPage from "@/components/SubsectionPage";
import ConstituentsPanel from "@/components/markets/ConstituentsPanel";
import HistoryPanel from "@/components/markets/HistoryPanel";
import InstrumentHeader from "@/components/markets/InstrumentHeader";
import KeyStats from "@/components/markets/KeyStats";
import MarketRangeNav from "@/components/markets/MarketRangeNav";
import MarketNewsList from "@/components/markets/MarketNewsList";
import MarketSidebar from "@/components/markets/MarketSidebar";
import MarketTabs, { type MarketTab } from "@/components/markets/MarketTabs";
import PerformanceTable from "@/components/markets/PerformanceTable";
import styles from "@/components/markets/MarketDetail.module.css";

function toRupees(detail: MarketDetail, rate: number): MarketDetail {
  const scale = (n: number | null) => (n == null ? null : n * rate);
  const point = (p: MarketPoint): MarketPoint => ({
    ...p,
    o: scale(p.o),
    h: scale(p.h),
    l: scale(p.l),
    c: p.c * rate,
  });
  return {
    ...detail,
    sourceCurrency: detail.sourceCurrency ?? detail.currency,
    currency: "INR",
    price: detail.price * rate,
    delta: detail.delta * rate,
    previousClose: detail.previousClose * rate,
    open: scale(detail.open),
    high: scale(detail.high),
    low: scale(detail.low),
    week52High: scale(detail.week52High),
    week52Low: scale(detail.week52Low),
    points: detail.points.map(point),
  };
}

// The quote column: header + range nav + chart + stats. Rendered inside the
// currency toggle for USD instruments (both variants server-rendered).
function QuoteBlock({
  detail,
  slug,
  watching,
  alerts,
  signedIn,
  canAlert,
  showIndicators,
  tabs,
  sourceToDisplayRate,
}: {
  detail: MarketDetail;
  slug: string;
  watching: boolean;
  alerts: Awaited<ReturnType<typeof getMarketAlerts>>;
  signedIn: boolean;
  canAlert: boolean;
  showIndicators: boolean;
  tabs: MarketTab[];
  sourceToDisplayRate: number;
}) {
  const displayAlerts = (alerts ?? []).map((alert) => ({
    ...alert,
    price: alert.price * sourceToDisplayRate,
    lastPrice: alert.lastPrice == null ? null : alert.lastPrice * sourceToDisplayRate,
  }));
  const formatAsINR =
    detail.currency === "INR" &&
    (detail.kind !== "index" || detail.sourceCurrency != null);

  return (
    <>
      <InstrumentHeader
        detail={detail}
        watching={watching}
        alerts={alerts ?? []}
        signedIn={signedIn}
        canAlert={canAlert}
        sourceToDisplayRate={sourceToDisplayRate}
      />
      <MarketTabs slug={slug} tabs={tabs} current="overview" />
      <section id="market-chart" className={styles.chartSection} aria-label={`${detail.name} chart`}>
        <QuoteChart
          points={detail.points}
          range={detail.range}
          previousClose={detail.previousClose}
          timeZone={detail.timeZone}
          indicators={showIndicators}
          alerts={displayAlerts}
          formatAsINR={formatAsINR}
          timeframeNavigation={<MarketRangeNav slug={slug} current={detail.range} />}
        />
      </section>
      <p className={styles.quoteSub}>
        Source: Yahoo Finance · figures may be delayed
        {detail.stale ? " — showing last available data" : ""} · Times shown in {detail.timeZone}.
      </p>
      <KeyStats detail={detail} />
    </>
  );
}

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ tab?: string; range?: string; from?: string; to?: string; hpage?: string }>;
};

async function InstrumentPage({ params, searchParams }: Props) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const range = isMarketRange(query.range ?? "") ? (query.range as MarketRange) : "1D";

  const [detail, views, user] = await Promise.all([
    getMarketDetail(slug, range),
    getMarketViews(),
    getSessionUser(),
  ]);

  // Non-market slugs fall back to the generic subsection page — unchanged.
  if (!detail) {
    return <SubsectionPage sectionSlug="markets" subsectionSlug={slug} page={1} />;
  }

  const inst = instrumentBySlug(slug);
  const signedIn = Boolean(user);
  const canAlert = planAtLeast(user?.plan, "premium");
  const canExport = planAtLeast(user?.plan, "premium-plus");

  const [news, analysis, watching, alerts, trending] = await Promise.all([
    getMarketNews(slug, 12),
    getMarketAnalysis(slug, 8),
    user ? getMarketWatching(user.id, slug) : Promise.resolve(false),
    user ? getMarketAlerts(user.id, slug) : Promise.resolve([]),
    getMarketTrending(5),
  ]);

  const tabs: MarketTab[] = [
    { id: "overview", label: "Overview" },
    { id: "history", label: "Historical Data" },
    ...(inst?.constituents?.length ? [{ id: "constituents", label: "Constituents" }] : []),
    ...(news?.length ? [{ id: "news", label: "News" }] : []),
    ...(analysis?.length ? [{ id: "analysis", label: "Analysis" }] : []),
  ];
  const tab = tabs.some((t) => t.id === query.tab) ? query.tab! : "overview";

  // Tab-specific data is only fetched for the tab being rendered.
  const daily = tab === "overview" || tab === "history" ? await getMarketDaily(slug) : null;
  const constituents = tab === "constituents" ? await getMarketConstituents(slug) : null;
  const hpage = Math.max(1, Math.floor(Number(query.hpage) || 1));

  const inrRate = detail.inrRate;
  const shouldConvert = detail.currency !== "INR" && inrRate != null;
  const displayDetail = shouldConvert && inrRate != null ? toRupees(detail, inrRate) : detail;
  const sourceToDisplayRate = shouldConvert && inrRate != null ? inrRate : 1;
  const block = (d: MarketDetail) => (
    <QuoteBlock
      detail={d}
      slug={slug}
      watching={Boolean(watching)}
      alerts={alerts}
      signedIn={signedIn}
      canAlert={canAlert}
      showIndicators={canAlert}
      tabs={tabs}
      sourceToDisplayRate={sourceToDisplayRate}
    />
  );

  return (
    <div className={`main ${styles.page}`}>
      <div className="container">
        <Link href="/markets" className="more market-back">
          ← All markets
        </Link>
        <div className={styles.layout}>
          <div className={styles.main}>
            {tab === "overview" && (
              <>
                {block(displayDetail)}
                {daily?.rows?.length ? <PerformanceTable rows={daily.rows} /> : null}
                {news?.length ? (
                  <section className="section-block">
                    <div className="section-head">
                      <h2>Latest market news</h2>
                      <Link className="more" href={`/markets/${slug}?tab=news`}>More →</Link>
                    </div>
                    <MarketNewsList articles={news.slice(0, 4)} />
                  </section>
                ) : null}
                {analysis?.length ? (
                  <section className="section-block">
                    <div className="section-head">
                      <h2>Market analysis</h2>
                      <Link className="more" href={`/markets/${slug}?tab=analysis`}>More →</Link>
                    </div>
                    <MarketNewsList articles={analysis.slice(0, 3)} />
                  </section>
                ) : null}
              </>
            )}
            {tab !== "overview" && (
              <>
                <InstrumentHeader
                  detail={displayDetail}
                  watching={Boolean(watching)}
                  alerts={alerts ?? []}
                  signedIn={signedIn}
                  canAlert={canAlert}
                  sourceToDisplayRate={sourceToDisplayRate}
                />
                <MarketTabs slug={slug} tabs={tabs} current={tab} />
              </>
            )}
            {tab === "history" && (
              <HistoryPanel
                slug={slug}
                points={daily?.points ?? []}
                timeZone={detail.timeZone}
                from={query.from}
                to={query.to}
                page={hpage}
                canExport={canExport}
                currency={displayDetail.currency}
                kind={displayDetail.kind}
                convertedToInr={displayDetail.sourceCurrency != null}
              />
            )}
            {tab === "constituents" &&
              (constituents ? (
                <ConstituentsPanel data={constituents} name={detail.name} />
              ) : (
                <p className="chart-empty">Constituent quotes are unavailable right now.</p>
              ))}
            {tab === "news" && (
              news?.length ? <MarketNewsList articles={news} /> : <p className="chart-empty">No market stories yet.</p>
            )}
            {tab === "analysis" && (
              analysis?.length ? (
                <>
                  <MarketNewsList articles={analysis} />
                  <p className="side-note">
                    Stories marked Premium need a paid plan to read in full.
                  </p>
                </>
              ) : (
                <p className="chart-empty">No analysis on {detail.name} yet.</p>
              )
            )}
          </div>
          <MarketSidebar detail={detail} views={views ?? []} trending={trending ?? []} />
        </div>
      </div>
    </div>
  );
}

export default function Page(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <InstrumentPage {...props} />
    </Suspense>
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const inst = instrumentBySlug(slug);
  if (inst) {
    return {
      title: `${inst.name} (${inst.symbol}) — live price, chart and news`,
      description: `${inst.name} live price, charts, key statistics, historical data and related market coverage on Good Morning Indian.`,
    };
  }
  // Non-market slugs render a subsection page.
  const tree = await getSectionTree();
  const section = tree?.find((item) => item.slug === "markets");
  const subsection = section?.children?.find((item) => item.slug === slug);
  return section && subsection ? { title: `${subsection.name} — ${section.name}` } : {};
}
