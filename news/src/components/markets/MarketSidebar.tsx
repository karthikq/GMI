import Link from "next/link";
import type { Article, MarketDetail, MarketView } from "@/lib/api";
import SubscribeForm from "@/components/SubscribeForm";

function MarketRows({ views, current }: { views: MarketView[]; current: string }) {
  return (
    <ul className="markets">
      {views.map((m) => (
        <li key={m.slug}>
          <Link href={`/markets/${m.slug}`} aria-current={m.slug === current ? "page" : undefined}>
            {m.name}
          </Link>
          <span className="market-value">{m.value}</span>
          {m.change == null ? (
            <span className="market-change">—</span>
          ) : (
            <span className={m.change >= 0 ? "market-change up" : "market-change down"}>
              {m.change >= 0 ? "▲" : "▼"} {Math.abs(m.change).toFixed(2)}%
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

export default function MarketSidebar({
  detail,
  views,
  trending,
  signedIn,
  email,
}: {
  detail: MarketDetail;
  views: MarketView[];
  trending: Article[];
  signedIn: boolean;
  email?: string;
}) {
  const groups: [string, MarketView[]][] = [
    ["Indian indices", views.filter((v) => v.kind === "index" && v.indian)],
    ["Global indices", views.filter((v) => v.kind === "index" && !v.indian)],
    ["Commodities", views.filter((v) => v.kind === "commodity")],
    ["Currencies", views.filter((v) => v.kind === "currency")],
  ];
  return (
    <aside className="sidebar market-side">
      <section className="side-block">
        <h3 className="rule-heading">Market status</h3>
        <p className="mkt-side-status">
          <span className={`mkt-status ${detail.marketState}`}>{detail.marketStatus}</span>
          <strong>{detail.name}</strong>
        </p>
        {detail.sessionWindow && <p className="side-note">Session {detail.sessionWindow}</p>}
        <p className="side-note">
          Source: Yahoo Finance · data may be delayed
          {detail.stale ? " — showing last available data" : ""}
        </p>
      </section>
      {groups.map(([title, list]) =>
        list.length ? (
          <section key={title} className="side-block">
            <h3 className="rule-heading">{title}</h3>
            <MarketRows views={list} current={detail.slug} />
          </section>
        ) : null,
      )}
      {trending.length > 0 && (
        <section className="side-block">
          <h3 className="rule-heading">Trending in markets</h3>
          <ul className="trend">
            {trending.map((a) => (
              <li key={a.slug}>
                <div>
                  <h3>
                    <Link href={`/article/${a.slug}`}>{a.title}</Link>
                  </h3>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="side-block market-newsletter">
        <h3 className="rule-heading">Market newsletter</h3>
        <p className="side-note big">The daily briefing — top stories and the numbers that matter, each morning.</p>
        <SubscribeForm signedIn={signedIn} email={email} />
      </section>
    </aside>
  );
}
