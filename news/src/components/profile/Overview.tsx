import Link from "next/link";
import type { Article } from "@/lib/api";
import SaveCard from "./SaveCard";
import PredictionHistory from "@/components/sports/PredictionHistory";

// The Overview tab's main column: a short preview of saved stories and the
// five most recent reads. The full lists live behind their own tabs — they
// are never fetched for the overview.
export default function ProfileOverview({
  saved,
  recent,
  removableSaved = false,
}: {
  saved: Article[];
  recent: Article[];
  removableSaved?: boolean;
}) {
  return (
    <div className="profile-overview">
      <section className="section-block">
        <div className="section-head">
          <h2>Saved stories</h2>
          <Link href="/profile?tab=saved" className="more">
            View all →
          </Link>
        </div>
        {saved.length ? (
          <div className="saved-grid preview">
            {saved.map((article) => (
              <SaveCard key={article.slug} article={article} removable={removableSaved} />
            ))}
          </div>
        ) : (
          <p className="side-note">
            Nothing saved yet — tap the bookmark on any story to keep it here.
          </p>
        )}
      </section>

      <section className="section-block">
        <div className="section-head">
          <h2>Recently read</h2>
          <Link href="/profile?tab=history" className="more">
            View history →
          </Link>
        </div>
        {recent.length ? (
          <ol className="trend">
            {recent.map((article) => (
              <li key={article.slug}>
                <div>
                  <h3>
                    <Link href={`/article/${article.slug}`}>{article.title}</Link>
                  </h3>
                  <span className="kicker muted">
                    {article.sectionName} · {article.readMinutes} min · {article.ago}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="side-note">Stories you open will show up here.</p>
        )}
      </section>
      <PredictionHistory />
    </div>
  );
}
