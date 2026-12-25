import Link from "next/link";
import BusinessInformation from "@/components/BusinessInformation";
import LegalPage from "@/components/LegalPage";
import { fetchSectionTree } from "@/lib/queries";
import { pageMeta } from "@/lib/seo";
import { qualifyingPublishedArticles } from "@/lib/seoQuality";

// Reads live nav sections — a blocking route under cacheComponents.
export const instant = false;

export const metadata = pageMeta({
  title: "About us",
  description:
    "Good Morning Indian is an independent daily covering world, business, technology and culture — our mission, our desks and our newsroom.",
  path: "/about-us",
});

export default async function AboutPage() {
  const [tree, articles] = await Promise.all([
    fetchSectionTree(),
    qualifyingPublishedArticles(),
  ]);
  const counts = new Map<string, number>();
  for (const article of articles) {
    if (article.section) counts.set(article.section, (counts.get(article.section) ?? 0) + 1);
  }
  const activeDesks = tree.filter((section) => (counts.get(section.slug) ?? 0) >= 5);
  const fallbackSlugs = ["india", "business", "technology", "science", "markets"];
  const desks =
    activeDesks.length
      ? activeDesks
      : tree.filter((section) => fallbackSlugs.includes(section.slug) && (counts.get(section.slug) ?? 0) > 0);
  return (
    <LegalPage
      kicker="The newsroom"
      title="About Good Morning Indian"
      intro="An independent, founder-led digital publication based in Udupi, Karnataka, India."
      showBusinessInformation={false}
    >
      <h2>Our mission</h2>
      <p>
        We help readers start the day with clear, useful reporting about India and the world. Good
        Morning Indian is an independent, founder-led digital publication based in Udupi,
        Karnataka. We publish reported stories, analysis and features across a focused set of
        active desks, with morning briefings delivered by newsletter and push alert.
      </p>

      <h2>Editorial masthead and credentials</h2>
      <p>
        Good Morning Indian is a founder-led sole proprietorship. Publisher and proprietor
        information is listed below; the newsroom directory links each public byline to its
        biography and published work. Professional qualifications and affiliations are stated only
        when supplied for an author profile. A byline is not an endorsement by a third party, and
        we do not imply credentials that are not listed.
      </p>

      <h2>Our coverage</h2>
      {desks.length ? (
        <ul>
          {desks.map((section) => (
            <li key={section.slug}>
              <Link href={`/${section.slug}`}>{section.name}</Link>
              {section.blurb ? ` — ${section.blurb}` : ""}
            </li>
          ))}
        </ul>
      ) : (
        <p>Our active desks are currently being reviewed.</p>
      )}

      <h2>Editorial values</h2>
      <ul>
        <li>Accuracy first — we would rather be second and right than first and wrong.</li>
        <li>
          Attribution — stories list their sources where the desk can share them, so readers can
          check our work.
        </li>
        <li>
          Corrections — when we get something wrong we say so and fix it. See the{" "}
          <Link href="/corrections-policy">corrections policy</Link>.
        </li>
        <li>
          Independence — editorial decisions are made by the newsroom. Advertising, where shown, is
          labelled and kept separate from journalism.
        </li>
      </ul>

      <h2>How we check our work</h2>
      <p>
        Every published story undergoes human editorial review. Where available, editors check
        claims against primary documents, official records, direct statements or other accountable
        sources; significant facts are cross-checked, names, dates and figures are reviewed, and
        allegations are attributed rather than presented as established fact. Reporting, analysis
        and opinion are labelled distinctly. We update or correct material errors and explain
        substantive changes under our <Link href="/corrections-policy">corrections policy</Link>.
        The complete process is described in our{" "}
        <Link href="/editorial-policy">editorial policy</Link>.
      </p>

      <h2>The newsroom</h2>
      <p>
        Meet the journalists and editors behind the bylines on the{" "}
        <Link href="/author">newsroom directory</Link> — each byline links to a public profile with
        the writer’s published stories.
      </p>

      <h2>Contact</h2>
      <p>
        News tips, corrections and general enquiries are welcome on the{" "}
        <Link href="/contact">contact page</Link>.
      </p>

      <h2>Publisher details</h2>
      <BusinessInformation />

      <h2>Policies and contact</h2>
      <p>
        Read our <Link href="/editorial-policy">editorial policy</Link>,{" "}
        <Link href="/disclaimer">disclaimer</Link>,{" "}
        <Link href="/privacy-policy">privacy policy</Link>, and{" "}
        <Link href="/contact">contact us</Link>.
      </p>
    </LegalPage>
  );
}
