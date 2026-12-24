import Link from "next/link";
import LegalPage from "@/components/LegalPage";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Disclaimer",
  description:
    "The limits of what Good Morning Indian provides — market data, weather, external links and opinion content.",
  path: "/disclaimer",
});

export default function DisclaimerPage() {
  return (
    <LegalPage
      kicker="Policies"
      title="Disclaimer"
      intro="What the site provides — and what it doesn't."
      updated="24 December 2026"
    >
      <h2>General information</h2>
      <p>
        Content on Good Morning Indian is published for general information. It is not investment,
        legal, medical or other professional advice — consult a qualified professional for decisions
        that matter.
      </p>

      <h2>Market data</h2>
      <p>
        Market quotes and index figures may be delayed by upstream feed providers. They are shown
        for informational purposes only and are not financial advice. Verify prices with your broker
        or exchange before making a financial decision.
      </p>

      <h2>Weather</h2>
      <p>Weather information in the edition header is supplied by WeatherAPI.com.</p>

      <h2>External links</h2>
      <p>
        Articles link to external sources for reference. We are not responsible for the content or
        availability of third-party sites.
      </p>

      <h2>Opinion content</h2>
      <p>
        Columns published under Opinion are the views of their authors, not of Good Morning Indian.
      </p>

      <h2>Errors</h2>
      <p>
        We correct mistakes when we find them — see the{" "}
        <Link href="/corrections-policy">corrections policy</Link>, or report an error through the{" "}
        <Link href="/contact-us">contact page</Link>.
      </p>
    </LegalPage>
  );
}
