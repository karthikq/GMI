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

const UPDATED = "25 December 2026";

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
          <strong>Messages you send us.</strong> Details and the request IP address submitted
          through the <Link href="/contact">contact page</Link> are stored for newsroom follow-up
          and abuse prevention, then automatically removed after up to 90 days.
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
        drafts. Your consent choice is stored in browser storage and a first-party cookie. The{" "}
        <Link href="/cookie-policy">cookie policy</Link> lists these technologies individually.
      </p>

      <h2>Analytics and tracking</h2>
      <p>
        The newsroom uses first-party analytics (article reads, saves and follows) to operate the
        site; this activity is stored in our MongoDB database and is not Google Analytics. Google
        Analytics 4 may load only when a measurement ID is configured and you allow analytics in
        your <Link href="/cookie-policy">cookie preferences</Link>. You can withdraw that choice
        through Cookie preferences at any time. Google also provides a{" "}
        <a href="https://tools.google.com/dlpage/gaoptout">Google Analytics opt-out browser add-on</a>.
        Google Search Console verification metadata is used for site ownership and indexing checks,
        not for advertising.
      </p>

      <h2>Google AdSense, DART and personalised advertising</h2>
      <p>
        Good Morning Indian uses Google AdSense to serve advertising. Google and its third-party
        advertising partners may use cookies and similar identifiers to measure ad delivery, prevent
        fraud and, where allowed, select personalised ads based on visits to this and other
        websites. Google’s advertising cookie has historically been called the DoubleClick DART
        cookie. Ad personalisation can use information associated with your browser; it does not
        give us access to your Google account password or private Google account data.
      </p>
      <p>
        Live advertising scripts are not loaded until you choose to allow advertising in our consent
        banner. You may reject non-essential cookies or change that choice later through{" "}
        <Link href="/cookie-policy">Cookie preferences</Link>. You can also manage personalised ads
        in <a href="https://myadcenter.google.com/">Google My Ad Center</a> or{" "}
        <a href="https://adssettings.google.com/">Google Ads Settings</a>, and use{" "}
        <a href="https://www.aboutads.info/">aboutads.info</a> to manage participating companies’
        interest-based advertising. Turning off personalisation does not necessarily remove all
        advertising.
      </p>
      <p>
        Visitors in the EEA, UK and Switzerland are shown consent choices through a Google-certified
        Consent Management Platform that supports IAB TCF v2.3. Advertising is loaded only where
        the required consent and vendor permissions are available. In other regions, our banner
        still offers a clear accept or reject choice for non-essential advertising and analytics.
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
        from your profile. Contact messages and their rate-limit records are automatically removed
        after up to 90 days. Other operational records are retained only as long as needed for the
        service, security, editorial accountability or applicable accounting requirements.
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
        change non-essential cookie choices. You may contact us to request access to, correction of,
        or deletion of personal information, subject to applicable Indian law and records we must
        retain for security, editorial or accounting purposes. Use the{" "}
        <Link href="/contact">contact page</Link> or email the address below.
      </p>

      <h2>Account deletion</h2>
      <p>
        To delete your account and the personal data attached to it, contact us through the{" "}
        <Link href="/contact">contact page</Link>. Deleting the account removes your profile,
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
        <Link href="/contact">contact page</Link> — choose the “Privacy request” category.
      </p>
      <h2>Grievance officer</h2>
      <p>
        For a privacy or website grievance, write to {BUSINESS_DETAILS.proprietor}, the registered
        proprietor and grievance contact for {BUSINESS_DETAILS.name}, at{" "}
        <a href={`mailto:${BUSINESS_DETAILS.email}`}>{BUSINESS_DETAILS.email}</a>. Include the
        relevant page URL, a description of the concern and a way for us to reply. We aim to
        acknowledge a grievance within 24 hours and resolve it within 15 days, or within any shorter
        period required by applicable law.
      </p>
      <p className="side-note">Effective date: 25 December 2026.</p>
    </LegalPage>
  );
}
