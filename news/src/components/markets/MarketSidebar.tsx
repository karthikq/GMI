import Link from "next/link";
import type { Article, MarketDetail, MarketView } from "@/lib/api";
import styles from "./MarketDetail.module.css";

function Sparkline({ market }: { market: MarketView }) {
  const points = market.points.slice(-20);
  if (points.length < 2) return <span className={styles.sparklineEmpty} aria-hidden="true" />;

  const values = points.map((point) => point.c);
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const coordinates = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * 96;
      const y = 24 - ((value - min) / span) * 20;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const trendClass = market.change == null
    ? styles.sparklineNeutral
    : market.change >= 0
      ? styles.sparklinePositive
      : styles.sparklineNegative;

  return (
    <svg className={`${styles.sparkline} ${trendClass}`} viewBox="0 0 96 28" aria-hidden="true">
      <polyline points={coordinates} />
    </svg>
  );
}

function MarketRows({ views, current }: { views: MarketView[]; current: string }) {
  return (
    <ul className={styles.marketRows}>
      {views.map((market) => (
        <li key={market.slug} className={styles.marketRow}>
          <Link
            href={`/markets/${market.slug}`}
            className={styles.marketAsset}
            aria-current={market.slug === current ? "page" : undefined}
          >
            <span>{market.name}</span>
            {market.change == null ? (
              <small>—</small>
            ) : (
              <small className={market.change >= 0 ? styles.positive : styles.negative}>
                {market.change >= 0 ? "+" : ""}{market.change.toFixed(2)}%
              </small>
            )}
          </Link>
          <Sparkline market={market} />
          <strong className={`${styles.marketValue} tabular-nums`}>{market.value}</strong>
        </li>
      ))}
    </ul>
  );
}

export default function MarketSidebar({
  detail,
  views,
  trending,
}: {
  detail: MarketDetail;
  views: MarketView[];
  trending: Article[];
}) {
  const groups: [string, string, MarketView[]][] = [
    ["indian", "Indian indices", views.filter((market) => market.kind === "index" && market.indian)],
    ["global", "Global indices (INR)", views.filter((market) => market.kind === "index" && !market.indian)],
    ["commodities", "Commodities (INR)", views.filter((market) => market.kind === "commodity")],
    ["currencies", "Currencies (INR)", views.filter((market) => market.kind === "currency")],
  ];

  return (
    <aside className={styles.sidebar} aria-label="Market quotes">
      {groups.map(([key, title, markets]) =>
        markets.length ? (
          <section key={key} className={styles.marketGroup}>
            <h2>{title}</h2>
            <MarketRows views={markets} current={detail.slug} />
          </section>
        ) : null,
      )}
      {trending.length > 0 && (
        <section className={styles.trending}>
          <h2>Trending in markets</h2>
          <ul>
            {trending.map((article) => (
              <li key={article.slug}>
                <Link href={`/article/${article.slug}`}>{article.title}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  );
}
