"use client";

import { openConsentPreferences } from "./CookieConsent";

// Footer link that re-opens the cookie preferences dialog.
export default function CookiePrefsLink() {
  return (
    <button type="button" className="linklike" onClick={openConsentPreferences}>
      Cookie preferences
    </button>
  );
}
