import Link from "next/link";
import LegalPage from "@/components/LegalPage";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Editorial policy",
  description:
    "How Good Morning Indian's newsroom works — sourcing, accuracy, independence and corrections.",
  path: "/editorial-policy",
});

export default function EditorialPolicyPage() {
  return (
    <LegalPage
      kicker="The newsroom"
      title="Editorial policy"
      intro="The standards the newsroom works to."
      updated="7 December 2026"
    >
      <h2>Sourcing</h2>
      <p>
        Stories are built on named sources, official documents and reputable reporting wherever
        possible. Where a desk can share them, sources are listed at the foot of the article.
        Anonymous sourcing, when unavoidable, is confirmed by the desk before publication.
      </p>

      <h2>Accuracy</h2>
      <p>
        Copy is reviewed before publication. Significant claims are checked against primary or
        credible secondary material — the process is described in the{" "}
        <Link href="/fact-checking-policy">fact-checking policy</Link>.
      </p>

      <h2>Independence</h2>
      <p>
        Editorial decisions belong to the newsroom. Commercial relationships do not buy coverage,
        and advertising is visually separated from journalism when shown.
      </p>

      <h2>Corrections</h2>
      <p>
        Errors are corrected promptly and clearly; materially updated stories carry an “Updated”
        timestamp. See the <Link href="/corrections-policy">corrections policy</Link>.
      </p>

      <h2>Bylines and transparency</h2>
      <p>
        Every story carries a byline linked to a public author profile. Desks and categories appear
        on every article.
      </p>
    </LegalPage>
  );
}
