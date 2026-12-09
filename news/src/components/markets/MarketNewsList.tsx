import Link from "next/link";
import type { Article } from "@/lib/api";

export default function MarketNewsList({
  articles,
  showSection = true,
}: {
  articles: Article[];
  showSection?: boolean;
}) {
  return (
    <ul className="trend mkt-news">
      {articles.map((a) => (
        <li key={a.slug}>
          <div>
            {showSection && (
              <span className="kicker muted">
                {a.sectionName}
                {a.premium ? " · Premium" : ""}
              </span>
            )}
            <h3>
              <Link href={`/article/${a.slug}`}>{a.title}</Link>
            </h3>
            <p>{a.dek}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
