import Link from "next/link";
import LegalPage from "@/components/LegalPage";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Terms and conditions",
  description:
    "The terms for using Good Morning Indian — accounts, subscriptions, content, acceptable use and liability.",
  path: "/terms-and-conditions",
});

const UPDATED = "7 December 2026";

export default function TermsPage() {
  return (
    <LegalPage
      kicker="Policies"
      title="Terms and conditions"
      intro="The rules that apply when you read, register with, subscribe to or publish on Good Morning Indian."
      updated={UPDATED}
    >
      <h2>Using the site</h2>
      <p>
        Good Morning Indian publishes journalism for personal, non-commercial reading. You may read
        and share links to our articles. You may not scrape, republish wholesale, or frame our
        content as your own.
      </p>

      <h2>Your account</h2>
      <p>
        You are responsible for keeping your sign-in credentials confidential and for activity on
        your account. Provide accurate registration information. We may suspend or close accounts
        that are used abusively, that misrepresent who they belong to, or that attempt to break the
        site’s security or paywall.
      </p>

      <h2>Intellectual property</h2>
      <p>
        Articles, photographs, page design and branding on this site belong to Good Morning Indian
        or its licensors. Quoting brief excerpts with credit and a link is fine; reproducing full
        articles requires permission.
      </p>

      <h2>User-generated content and submissions</h2>
      <p>
        Newsroom members file stories through the site’s editorial tools. By filing, contributors
        grant Good Morning Indian the right to publish, edit, distribute and archive their work, and
        confirm it is their own and accurate to the best of their knowledge. The desk may edit,
        correct or remove submissions.
      </p>

      <h2>Acceptable use</h2>
      <p>You agree not to:</p>
      <ul>
        <li>break or probe the site’s security, or access data that isn’t yours;</li>
        <li>post content that is unlawful, defamatory, or infringes others’ rights;</li>
        <li>use the site to spam, harass or deceive other users;</li>
        <li>misuse payment or subscription systems;</li>
        <li>automatically harvest the site beyond normal reading and indexing by search engines.</li>
      </ul>

      <h2>Premium subscriptions</h2>
      <p>
        Depending on the payment provider configured for the service, paid plans are purchased
        through PayU Hosted Checkout as one-time payments requiring manual renewal, or through
        Cashfree monthly Autopay after you authorize a mandate. Existing Cashfree mandates are not
        automatically migrated when the provider changes. Cancel a mandate through Cashfree or
        your bank/payment app and verify future debits have stopped. See the{" "}
        <Link href="/refund-policy">refund policy</Link> for how cancellations and payments already
        made are handled.
      </p>

      <h2>Third-party links and services</h2>
      <p>
        Articles link to external sources and documents. We are not responsible for third-party
        sites, their content or their policies.
      </p>

      <h2>Disclaimers and limitation of liability</h2>
      <p>
        The site is provided “as is”. Market figures shown on the site may be delayed or sample
        data and are not investment advice — see the <Link href="/disclaimer">disclaimer</Link>. To
        the extent permitted by law, Good Morning Indian is not liable for indirect losses arising
        from use of the site.
      </p>

      <h2>Account suspension</h2>
      <p>
        We may limit or suspend access for abuse, non-payment or security reasons. Where practical
        we will explain the suspension through the account email.
      </p>

      <h2>Changes to these terms</h2>
      <p>
        Updated terms are posted on this page with a new “last updated” date; continued use after an
        update means you accept the revised terms.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about these terms can be sent through the{" "}
        <Link href="/contact-us">contact page</Link>.
      </p>
    </LegalPage>
  );
}
