import Link from "next/link";
import LegalPage from "@/components/LegalPage";
import { NEWSLETTERS } from "@/lib/newsletters";
import { fetchArticles, fetchSectionTree } from "@/lib/queries";
import { pageMeta } from "@/lib/seo";

// Reads live sections and articles — a blocking route under cacheComponents.
export const instant = false;

export const metadata = pageMeta({
  title: "Sitemap",
  description: "Every public page on Good Morning Indian — desks, newsletters, editorial and legal information.",
  path: "/sitemap",
});

export default async function SitemapPage() {
  const [sections, { articles }] = await Promise.all([
    fetchSectionTree(),
    fetchArticles({ limit: 40 }),
  ]);

  return (
    <LegalPage
      kicker="Site index"
      title="Sitemap"
      intro="Every public page, desk and recent story."
      showBusinessInformation={false}
    >
      <h2>News desks</h2>
      <ul className="sitemap-list">
        {sections.map((section) => (
          <li key={section.slug}>
            <Link href={`/${section.slug}`}>{section.name}</Link>
            {section.children?.length ? (
              <ul>
                {section.children.map((sub) => (
                  <li key={sub.slug}>
                    <Link href={`/${section.slug}/${sub.slug}`}>{sub.name}</Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>

      <h2>Pages</h2>
      <ul className="sitemap-list">
        <li><Link href="/">Home</Link></li>
        <li><Link href="/author">Newsroom</Link></li>
        <li><Link href="/archive">Archive</Link></li>
        <li><Link href="/editors-picks">Editor’s picks</Link></li>
        <li><Link href="/markets">Markets</Link></li>
        <li><Link href="/subscribe">Subscriptions</Link></li>
      </ul>

      <h2>Newsletters</h2>
      <ul className="sitemap-list">
        <li><Link href="/newsletters">All newsletters</Link></li>
        {NEWSLETTERS.map((letter) => (
          <li key={letter.id}>{letter.name}</li>
        ))}
      </ul>

      <h2>Editorial</h2>
      <ul className="sitemap-list">
        <li><Link href="/about-us">About us</Link></li>
        <li><Link href="/contact-us">Contact us</Link></li>
        <li><Link href="/ownership-disclosure">Ownership disclosure</Link></li>
        <li><Link href="/editorial-policy">Editorial policy</Link></li>
        <li><Link href="/fact-checking-policy">Fact-checking policy</Link></li>
        <li><Link href="/corrections-policy">Corrections policy</Link></li>
      </ul>

      <h2>Legal</h2>
      <ul className="sitemap-list">
        <li><Link href="/privacy-policy">Privacy policy</Link></li>
        <li><Link href="/terms-and-conditions">Terms and conditions</Link></li>
        <li><Link href="/cookie-policy">Cookie policy</Link></li>
        <li><Link href="/refund-policy">Refund and cancellation policy</Link></li>
        <li><Link href="/disclaimer">Disclaimer</Link></li>
      </ul>

      <h2>Recent stories</h2>
      <ul className="sitemap-list">
        {articles.map((article) => (
          <li key={article.slug}>
            <Link href={`/article/${article.slug}`}>{article.title}</Link>
          </li>
        ))}
      </ul>
    </LegalPage>
  );
}
