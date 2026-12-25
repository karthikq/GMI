import ContactForm from "@/components/ContactForm";
import BusinessInformation from "@/components/BusinessInformation";
import LegalPage from "@/components/LegalPage";
import { BUSINESS_DETAILS } from "@/lib/business";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Contact us",
  description:
    "Business information and customer support for Good Morning Indian, including billing, payments, refunds and editorial enquiries.",
  path: "/contact-us",
});

export default function ContactUsPage() {
  return (
    <LegalPage
      kicker="The newsroom"
      title="Contact us"
      intro="Reach the desk — every message is read by the newsroom."
      showBusinessInformation={false}
    >
      <BusinessInformation />
      <h2>Official editorial and support email</h2>
      <p>
        For news tips, corrections, editorial questions, subscriptions, billing or privacy requests,
        email the newsroom:
      </p>
      <p>
        <a href={`mailto:${BUSINESS_DETAILS.email}`}>{BUSINESS_DETAILS.email}</a>
      </p>
      <ul>
        <li>General enquiries</li>
        <li>Subscription and billing enquiries</li>
        <li>Payment-related issues</li>
        <li>Refund and cancellation requests</li>
        <li>Editorial enquiries</li>
      </ul>
      <h2>What to send where</h2>
      <ul>
        <li><strong>News tips</strong> — story leads and documents for the desks.</li>
        <li><strong>Article corrections</strong> — include the story link and what is wrong.</li>
        <li><strong>Editorial</strong> — questions about our coverage and standards.</li>
        <li><strong>Advertising</strong> — sponsorship and advertising enquiries.</li>
        <li><strong>Subscription support</strong> — plan and payment help.</li>
        <li><strong>Privacy requests</strong> — data access, export and deletion.</li>
      </ul>
      <p>
        Messages are sent to the newsroom/admin inboxes and kept in the site database for follow-up.
      </p>
      <h2>Send a message</h2>
      <ContactForm />
    </LegalPage>
  );
}
