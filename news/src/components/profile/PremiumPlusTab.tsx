import Link from "next/link";
import ArticleCard from "@/components/ArticleCard";
import type { PlusDashboard, ListenEntry } from "@/lib/premiumPlus";
import type { SessionUser } from "@/lib/auth";

const fmt = (sec: number) => {
  if (!Number.isFinite(sec) || sec <= 0) return "0:00";
  const m = Math.floor(sec / 60);
  return `${m}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
};

function CardList({ articles }: { articles: PlusDashboard["deepDives"] }) {
  return (
    <div className="grid">
      {articles.map((article) => (
        <ArticleCard key={article.slug} article={article} />
      ))}
    </div>
  );
}

function ListenRow({ entry }: { entry: ListenEntry }) {
  const pct =
    entry.durationSec > 0 ? Math.min(100, Math.round((entry.positionSec / entry.durationSec) * 100)) : 0;
  return (
    <li className="listen-row">
      <Link href={`/article/${entry.article.slug}`}>{entry.article.title}</Link>
      <span className="listen-meta">
        {fmt(entry.positionSec)} / {fmt(entry.durationSec)} · {pct}%
      </span>
      <span className="listen-bar" aria-hidden="true">
        <span style={{ width: `${pct}%` }} />
      </span>
    </li>
  );
}

// The Premium Plus tab on /profile — member-only, rendered only after the
// server-side entitlement check on the page.
export default function PremiumPlusTab({
  dashboard,
  user,
}: {
  dashboard: PlusDashboard;
  user: SessionUser;
}) {
  const status = user.subscription?.status ?? "—";
  const empty =
    !dashboard.deepDives.length &&
    !dashboard.audioReady.length &&
    !dashboard.listened.length &&
    !dashboard.earlyAccess.length &&
    !dashboard.collections.length;

  return (
    <div className="plus-tab">
      <section className="plus-sub" aria-label="Subscription status">
        <h2>Your membership</h2>
        <p>
          Premium Plus · <span className={`sub-status ${status === "ACTIVE" ? "on" : ""}`}>{status}</span>
        </p>
        <p className="plus-links">
          <Link href="/subscribe">Manage subscription →</Link>
          <Link href="/profile/edit">Billing & account →</Link>
        </p>
      </section>

      {empty && (
        <p className="plus-empty">
          Your Premium Plus features will fill up here as the newsroom publishes deep-dives,
          narrations and early-access stories.
        </p>
      )}

      {dashboard.continueListening.length > 0 && (
        <section className="plus-section" aria-labelledby="plus-continue">
          <h2 id="plus-continue">Continue listening</h2>
          <ul className="listen-list">
            {dashboard.continueListening.map((entry) => (
              <ListenRow key={entry.article.slug} entry={entry} />
            ))}
          </ul>
        </section>
      )}

      {dashboard.earlyAccess.length > 0 && (
        <section className="plus-section" aria-labelledby="plus-early">
          <h2 id="plus-early">Early access</h2>
          <p className="plus-note">Stories open to members before general release.</p>
          <CardList articles={dashboard.earlyAccess} />
        </section>
      )}

      {dashboard.deepDives.length > 0 && (
        <section className="plus-section" aria-labelledby="plus-dd">
          <h2 id="plus-dd">
            Latest deep-dives{" "}
            <Link href="/deep-dives" className="more">
              All reports →
            </Link>
          </h2>
          <CardList articles={dashboard.deepDives} />
        </section>
      )}

      {dashboard.audioReady.length > 0 && (
        <section className="plus-section" aria-labelledby="plus-audio">
          <h2 id="plus-audio">Available in audio</h2>
          <CardList articles={dashboard.audioReady} />
        </section>
      )}

      {dashboard.listened.length > 0 && (
        <section className="plus-section" aria-labelledby="plus-listened">
          <h2 id="plus-listened">Recently listened</h2>
          <ul className="listen-list">
            {dashboard.listened.map((entry) => (
              <ListenRow key={entry.article.slug} entry={entry} />
            ))}
          </ul>
        </section>
      )}

      {dashboard.collections.length > 0 && (
        <section className="plus-section" aria-labelledby="plus-collections">
          <h2 id="plus-collections">
            Archive collections{" "}
            <Link href="/archive" className="more">
              Open archive →
            </Link>
          </h2>
          <ul className="plus-collection-list">
            {dashboard.collections.map((collection) => (
              <li key={collection.id}>
                <strong>{collection.name}</strong>
                {collection.description && <span> — {collection.description}</span>}
                <span className="plus-collection-count">
                  {collection.articles.length}{" "}
                  {collection.articles.length === 1 ? "story" : "stories"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
