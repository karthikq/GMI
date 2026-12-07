import Link from "next/link";
import LegalPage from "@/components/LegalPage";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Corrections policy",
  description:
    "How to report an error on Good Morning Indian and what the newsroom does with it.",
  path: "/corrections-policy",
});

export default function CorrectionsPolicyPage() {
  return (
    <LegalPage
      kicker="The newsroom"
      title="Corrections policy"
      intro="How to flag a mistake and what happens next."
      updated="7 December 2026"
    >
      <h2>Report an error</h2>
      <p>
        Use the <Link href="/contact-us">contact page</Link> and choose “Article correction” — include
        the story link and what you believe is wrong. Sources or documents that support the
        correction speed up review.
      </p>

      <h2>What happens next</h2>
      <ul>
        <li>The responsible desk reviews the report against its sourcing.</li>
        <li>If a correction is warranted, the article is updated.</li>
        <li>Materially changed stories carry an “Updated” timestamp on the page.</li>
      </ul>

      <h2>Clarity over cover-up</h2>
      <p>
        We fix mistakes openly. We do not silently rewrite history — substantive changes to a
        published story are visible through the updated time shown on the article.
      </p>
    </LegalPage>
  );
}
