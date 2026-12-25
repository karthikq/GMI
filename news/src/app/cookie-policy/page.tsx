import Link from "next/link";
import LegalPage from "@/components/LegalPage";
import { pageMeta } from "@/lib/seo";

export const metadata = pageMeta({
  title: "Cookie policy",
  description:
    "The cookies and browser storage Good Morning Indian uses — sessions, preferences, analytics and advertising — and how to control them.",
  path: "/cookie-policy",
});

export default function CookiePolicyPage() {
  return (
    <LegalPage
      kicker="Policies"
      title="Cookie policy"
      intro="The cookies and browser storage the site uses, and how to control them."
      updated="25 December 2026"
    >
      <h2>Strictly necessary</h2>
      <p>These keep you signed in and keep the site working — they can’t be turned off:</p>
      <ul>
        <li>
          <strong>Session cookie</strong> (set by the sign-in system) — keeps you logged in. Expires
          with your session.
        </li>
        <li>
          <strong>Consent record</strong> — the `gmi_consent` cookie and `gmi-consent` browser
          storage entry remember your cookie choices for up to one year, so we don’t ask on every
          visit.
        </li>
      </ul>

      <h2>Preferences (browser storage)</h2>
      <ul>
        <li>
          <strong>Theme</strong> — light or dark mode.
        </li>
        <li>
          <strong>Recent searches</strong> — the discovery page’s search history chips (local only,
          never sent to us).
        </li>
        <li>
          <strong>Editor drafts</strong> — the article editor saves work-in-progress locally so a
          refresh doesn’t lose it (newsroom accounts only).
        </li>
      </ul>

      <h2>Analytics</h2>
      <p>
        If third-party analytics such as Google Analytics are enabled, they only load after you
        allow them. First-party reading activity (reads, saves, follows) is part of the site itself
        and is covered by the <Link href="/privacy-policy">privacy policy</Link>.
      </p>

      <h2>Advertising</h2>
      <p>
        If you accept advertising, Google AdSense and its vendors may use cookies, including
        Google’s advertising cookie historically known as DoubleClick DART, to measure ads and
        personalise them based on visits to this and other sites. Advertising scripts are not
        loaded before your choice. You can manage personalisation at{" "}
        <a href="https://myadcenter.google.com/">Google My Ad Center</a> or reject non-essential
        advertising through Cookie preferences.
      </p>

      <h2>Managing cookies</h2>
      <p>
        Change your choices any time via “Cookie preferences” in the site footer, or clear cookies
        in your browser settings. You can also opt out of personalised advertising through{" "}
        <a href="https://adssettings.google.com/">Google Ads Settings</a>. Blocking the session
        cookie will sign you out.
      </p>
    </LegalPage>
  );
}
