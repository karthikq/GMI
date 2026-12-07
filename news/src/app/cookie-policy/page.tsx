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
      updated="7 December 2026"
    >
      <h2>Strictly necessary</h2>
      <p>These keep you signed in and keep the site working — they can’t be turned off:</p>
      <ul>
        <li>
          <strong>Session cookie</strong> (set by the sign-in system) — keeps you logged in. Expires
          with your session.
        </li>
        <li>
          <strong>Consent record</strong> — stores your cookie choices so we don’t ask on every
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
        If advertising is enabled, ad partners such as Google AdSense may set cookies to personalise
        or measure ads. Personalised advertising only runs where your consent allows it.
      </p>

      <h2>Managing cookies</h2>
      <p>
        Change your choices any time via “Cookie preferences” in the site footer, or clear cookies
        in your browser settings. Blocking the session cookie will sign you out.
      </p>
    </LegalPage>
  );
}
