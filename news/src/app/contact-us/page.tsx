import ContactForm from "@/components/ContactForm";
import LegalPage from "@/components/LegalPage";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Contact us",
  description:
    "Reach the Good Morning Indian newsroom — news tips, corrections, editorial, advertising, subscription and privacy enquiries.",
  path: "/contact-us",
});

export default function ContactUsPage() {
  return (
    <LegalPage
      kicker="The newsroom"
      title="Contact us"
      intro="Reach the desk — every message is read by the newsroom."
    >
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
        A delivery address for this inbox is configured by the publisher; messages are also kept
        in the site database for follow-up.
      </p>
      <h2>Send a message</h2>
      <ContactForm />
    </LegalPage>
  );
}
