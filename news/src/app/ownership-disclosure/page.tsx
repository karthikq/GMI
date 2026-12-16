import LegalPage from "@/components/LegalPage";
import { BUSINESS_DETAILS } from "@/lib/business";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Ownership disclosure",
  description: "Ownership and operating information for Good Morning Indian.",
  path: "/ownership-disclosure",
});

export default function OwnershipDisclosurePage() {
  return (
    <LegalPage
      kicker="The newsroom"
      title="Ownership disclosure"
      intro="Who owns and operates Good Morning Indian."
    >
      <h2>Ownership</h2>
      <p>
        {BUSINESS_DETAILS.name} is owned and operated by {BUSINESS_DETAILS.proprietor} as a{" "}
        {BUSINESS_DETAILS.businessType}.
      </p>
      <h2>Contact</h2>
      <p>
        For questions about ownership or the publication, email{" "}
        <a href={`mailto:${BUSINESS_DETAILS.email}`}>{BUSINESS_DETAILS.email}</a>.
      </p>
    </LegalPage>
  );
}
