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
      updated="25 December 2026"
    >
      <h2>General information</h2>
      <p>
        Good Morning Indian publishes news, analysis, explainers and opinion for general
        information. We work to check material facts before publication, but news can change and
        errors may occur. We do not guarantee that every item is complete, current or free from
        error. Verify time-sensitive information against the original source before relying on it.
        Nothing on this site is investment, legal, medical, tax or other professional advice.
      </p>

      <h2>News reporting and editorial content</h2>
      <p>
        Statements attributed to a person, company, public body or other source represent what that
        source said; publication is not an endorsement of every claim. Allegations are reported
        with attribution and should not be treated as a finding of fact unless the story says so.
        Opinion pieces represent their authors’ views. If you identify a material error, send the
        article URL and supporting details through our{" "}
        <Link href="/contact">contact page</Link>. We review correction requests under our{" "}
        <Link href="/corrections-policy">corrections policy</Link>.
      </p>

      <h2>Market data</h2>
      <p>
        Market quotes, index values and other financial figures may be delayed, indicative or
        unavailable, and some demonstration views may use sample values. They are not an offer,
        recommendation or solicitation to buy or sell a security, nor a substitute for advice from
        a SEBI-registered investment adviser. Prices can move quickly. Check current information
        with the relevant exchange, issuer or your authorised broker and make decisions based on
        your own circumstances.
      </p>

      <h2>Weather</h2>
      <p>
        Weather information in the edition header is supplied by WeatherAPI.com and may be delayed,
        approximate or affected by provider coverage. Do not rely on it as an emergency warning;
        follow official local alerts.
      </p>

      <h2>External links</h2>
      <p>
        Articles link to external sources for reference. We are not responsible for the content or
        availability of third-party sites.
      </p>

      <h2>Opinion content</h2>
      <p>
        Columns published under Opinion are the views of their authors, not necessarily those of
        Good Morning Indian, its proprietor or its advertisers.
      </p>

      <h2>Advertising and third-party services</h2>
      <p>
        Advertisements are provided by third parties, including Google AdSense, and are distinct
        from newsroom reporting. An advertisement or external link is not a recommendation or
        guarantee by the publication. Third-party websites and services have their own content,
        availability and privacy practices.
      </p>

      <h2>Use of information</h2>
      <p>
        To the extent permitted by applicable Indian law, Good Morning Indian is not responsible
        for loss arising from a decision made solely on the basis of information on this site.
        Nothing here limits a right or remedy that cannot legally be excluded.
      </p>

      <h2>Errors</h2>
      <p>
        We correct mistakes when we find them — see the{" "}
        <Link href="/corrections-policy">corrections policy</Link>, or report an error through the{" "}
        <Link href="/contact">contact page</Link>.
      </p>
    </LegalPage>
  );
}
