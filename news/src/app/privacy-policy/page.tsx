import Link from "next/link";
import LegalPage from "@/components/LegalPage";
import { BUSINESS_DETAILS } from "@/lib/business";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Privacy policy",
  description:
    "What Good Morning Indian collects — accounts, reading activity, newsletters, push notifications and payments — and the rights you have over it.",
  path: "/privacy-policy",
});

const UPDATED = "24 December 2026";

export default function PrivacyPolicyPage() {
  return (
    <LegalPage
      kicker="Policies"
      title="Privacy policy"
      intro="What we collect, why we collect it, and the control you have over your information on Good Morning Indian."
      updated={UPDATED}
    >
      <h2>Information we collect</h2>
      <p>We collect the minimum needed to run the site:</p>
      <ul>
        <li>
          <strong>Account details.</strong> When you register we store your name, email address and a
          hashed password — never the password itself.
        </li>
        <li>
          <strong>Google sign-in.</strong> If you sign in with Google, we receive the basic profile
          Google shares with us (name, email address and Google account id). We do not receive your
          Google password or access to your Google data beyond that profile.
        </li>
        <li>
          <strong>Profile information.</strong> Optional fields you add yourself — biography, photo,
          date of birth, gender, country and state — are stored with your account.
        </li>
        <li>
          <strong>Reading activity.</strong> Stories you read, save and follow (desks and authors) are
          recorded so your saved list, reading history and following feed work.
        </li>
        <li>
          <strong>Newsletter subscriptions.</strong> The letters you pick, the format and delivery
          time you choose, and the address they are sent to.
        </li>
        <li>
          <strong>Push notification subscriptions.</strong> If you enable notifications, the browser
          push endpoint and keys needed to deliver them are stored until you unsubscribe.
        </li>
        <li>
          <strong>Messages you send us.</strong> Details submitted through the{" "}
          <Link href="/contact-us">contact page</Link> are stored so the newsroom can respond.
        </li>
        <li>
          <strong>Payment records.</strong> For paid plans we store transaction references, plan,
          amount, payment status and verification details. The phone number supplied for checkout
          is saved to your account profile. Payments are
          processed by Cashfree; mandate references and older Cashfree records
          are retained for billing and historical reference. We never receive or store card
          numbers, CVV, UPI PINs or banking credentials.
        </li>
      </ul>

      <h2>Cookies and local storage</h2>
      <p>
        We use a session cookie to keep you signed in, and browser storage for preferences — your
        theme choice, cookie consent decision, recent searches and the article editor’s local
        drafts. The <Link href="/cookie-policy">cookie policy</Link> lists them individually.
      </p>

      <h2>Analytics and tracking</h2>
      <p>
        The newsroom uses first-party analytics (article reads, saves and follows) to operate the
        site; this data stays in our MongoDB database. Google Analytics 4 loads only when a
        measurement ID is configured and you allow analytics in your{" "}
        <Link href="/cookie-policy">cookie preferences</Link>. Google Search Console verification
        metadata is also present for site ownership and indexing checks.
      </p>

      <h2>Advertising</h2>
      <p>
        Good Morning Indian uses Google AdSense to serve advertising. Google and its third-party
        vendors use cookies, including the DoubleClick advertising cookie, to serve ads based on
        your prior visits to this and other websites. Depending on your consent and region, ads may
        be personalised or non-personalised.
      </p>
      <p>
        You can manage Google ad personalisation through{" "}
        <a href="https://adssettings.google.com">Google Ad Settings</a>, or opt out of interest-based
        advertising through <a href="https://www.aboutads.info">aboutads.info</a>. You can also
        change your choices through our <Link href="/cookie-policy">cookie preferences</Link>.
      </p>
      <p>
        Visitors in the EEA, UK and Switzerland are shown consent choices through a Google-certified
        Consent Management Platform that supports IAB TCF v2.3. Advertising is loaded only where the
        required consent and vendor permissions are available.
      </p>

      <h2>Newsletters</h2>
      <p>
        Newsletters are sent through our email provider, Brevo. Delivery status and opens may be
        recorded so the newsroom can see whether letters are reaching readers. Every newsletter
        includes an unsubscribe link that works without signing in.
      </p>

      <h2>Web push notifications</h2>
      <p>
        If you enable notifications, your browser gives us a push endpoint and keys which we store
        to send alerts. You can turn notifications off in your browser or on your{" "}
        <Link href="/profile/notifications">notification settings</Link> page at any time.
      </p>

      <h2>Payments</h2>
      <p>
        New Premium purchases are processed by Cashfree monthly Autopay after you authorize a mandate.
        We retain older Cashfree transaction and mandate references for historical and accounting purposes.
        We never see or store your full card or bank details.
      </p>

      <h2>Data retention</h2>
      <p>
        Account data is kept while your account exists. Reading history and saves can be cleared
        from your profile. Contact messages and delivery records are reviewed periodically and
        removed when no longer needed.
      </p>

      <h2>Sharing your information</h2>
      <p>We share data only with the actual services integrated into this site:</p>
      <ul>
        <li>MongoDB — hosts account, saved-story and reading-data records.</li>
        <li>Brevo — transactional and newsletter email delivery when subscribed or configured.</li>
        <li>Google — sign-in with Google, Google Analytics when configured, and Search Console verification.</li>
        <li>Google AdSense — advertising delivery and ad cookies.</li>
        <li>Cloudinary — hosting for newsroom and profile images.</li>
        <li>WeatherAPI.com — supplies the weather line in the edition header.</li>
        <li>Cashfree — the payment gateway integrated for paid plans and transaction reconciliation.</li>
      </ul>
      <p>We do not sell your personal information.</p>

      <h2>Your rights</h2>
      <p>
        You can view and edit your information on your <Link href="/profile">profile</Link>, clear
        saved stories and reading history, unsubscribe from newsletters and notifications, and
        request a copy or deletion of your data by contacting us through the{" "}
        <Link href="/contact-us">contact page</Link>.
      </p>

      <h2>Account deletion</h2>
      <p>
        To delete your account and the personal data attached to it, contact us through the{" "}
        <Link href="/contact-us">contact page</Link>. Deleting the account removes your profile,
        reading history, saves, follows and notification settings; content you published as part of
        the newsroom may be retained under the editorial terms.
      </p>

      <h2>Children’s privacy</h2>
      <p>
        The site is a general news publication and is not directed at children under 13. We do not
        knowingly collect personal information from children under 13.
      </p>

      <h2>Security</h2>
      <p>
        Passwords are stored hashed, sessions use secure cookies, and payment data stays with the
        payment provider. No method of transmission or storage is completely secure, but we work to
        keep the collection narrow and the access controlled.
      </p>

      <h2>Changes to this policy</h2>
      <p>
        If the policy changes, the updated text is posted on this page with a new “last updated”
        date.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about this policy or a privacy request can be sent to{" "}
        <a href={`mailto:${BUSINESS_DETAILS.email}`}>{BUSINESS_DETAILS.email}</a> or through the{" "}
        <Link href="/contact-us">contact page</Link> — choose the “Privacy request” category.
      </p>
      <p className="side-note">Effective date: 24 December 2026.</p>
    </LegalPage>
  );
}
