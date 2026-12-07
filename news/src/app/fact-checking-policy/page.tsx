import Link from "next/link";
import LegalPage from "@/components/LegalPage";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Fact-checking policy",
  description:
    "How Good Morning Indian verifies claims before publication — primary sources, attribution and review.",
  path: "/fact-checking-policy",
});

export default function FactCheckingPolicyPage() {
  return (
    <LegalPage
      kicker="The newsroom"
      title="Fact-checking policy"
      intro="How claims are verified before they reach you."
      updated="7 December 2026"
    >
      <h2>Before publication</h2>
      <ul>
        <li>Significant factual claims are traced to primary or reputable sources.</li>
        <li>Names, dates, figures and quotations are re-checked against source material.</li>
        <li>Stories are reviewed by the desk before they go live.</li>
      </ul>

      <h2>Preferred sources</h2>
      <p>
        Primary sources — official documents, statements, datasets and direct reporting — are
        preferred. Where the desk can share them, source links appear at the foot of the article.
      </p>

      <h2>Attribution</h2>
      <p>
        Reporting drawn from other outlets is credited. Readers should be able to see where a claim
        comes from.
      </p>

      <h2>When we err</h2>
      <p>
        Corrections follow the <Link href="/corrections-policy">corrections policy</Link> — flag an
        error through the <Link href="/contact-us">contact page</Link>.
      </p>
    </LegalPage>
  );
}
