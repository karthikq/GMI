import Link from "next/link";
import LegalPage from "@/components/LegalPage";
import { getNavSections } from "@/lib/api";
import { pageMeta } from "@/lib/seo";

// Reads live nav sections — a blocking route under cacheComponents.
export const instant = false;

export const metadata = pageMeta({
  title: "About us",
  description:
    "Good Morning Indian is an independent daily covering world, business, technology and culture — our mission, our desks and our newsroom.",
  path: "/about-us",
});

export default async function AboutPage() {
  const sections = (await getNavSections()) ?? [];
  return (
    <LegalPage
      kicker="The newsroom"
      title="About Good Morning Indian"
      intro="An independent daily covering the world, business, technology and culture — reported with care."
    >
      <h2>What we do</h2>
      <p>
        Good Morning Indian is an independent daily news publication. We publish reported stories,
        analysis and features across a network of desks, and deliver morning briefings by newsletter
        and push alert.
      </p>

      <h2>Our coverage</h2>
      <p>The newsroom is organised into desks:</p>
      <ul>
        {sections.map((section) => (
          <li key={section.slug}>
            <Link href={`/${section.slug}`}>{section.name}</Link>
            {section.blurb ? ` — ${section.blurb}` : ""}
          </li>
        ))}
      </ul>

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
        Stories are reviewed before publication and significant claims are traced to primary or
        reputable sources. The process is described in the{" "}
        <Link href="/fact-checking-policy">fact-checking policy</Link> and{" "}
        <Link href="/editorial-policy">editorial policy</Link>.
      </p>

      <h2>The newsroom</h2>
      <p>
        Meet the journalists and editors behind the bylines on the{" "}
        <Link href="/author">newsroom directory</Link> — each byline links to a public profile with
        the writer’s published stories.
      </p>

      <h2>Publisher and ownership</h2>
      <p>
        Good Morning Indian is published independently. Formal publisher and ownership details are
        available on request through the <Link href="/contact-us">contact page</Link>.
      </p>

      <h2>Contact</h2>
      <p>
        News tips, corrections and general enquiries are welcome on the{" "}
        <Link href="/contact-us">contact page</Link>.
      </p>
    </LegalPage>
  );
}
