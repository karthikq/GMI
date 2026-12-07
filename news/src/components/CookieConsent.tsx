"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

// Consent model: "necessary" is always on; analytics and advertising are
// opt-in. The choice is stored in localStorage AND a cookie so both client
// code and any future server-side reads can honour it. A `gmi-consent`
// CustomEvent is dispatched whenever the choice changes so script loaders
// (analytics, ads) can react without a reload.

export type Consent = { analytics: boolean; ads: boolean };

const STORAGE_KEY = "gmi-consent";
const COOKIE_NAME = "gmi_consent";

export function readConsent(): Consent | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return { analytics: !!parsed.analytics, ads: !!parsed.ads };
  } catch {
    return null;
  }
}

function persist(consent: Consent) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(consent));
    document.cookie = `${COOKIE_NAME}=${encodeURIComponent(
      JSON.stringify(consent),
    )};path=/;max-age=${60 * 60 * 24 * 365};SameSite=Lax`;
  } catch {}
  window.dispatchEvent(new CustomEvent<Consent>("gmi-consent", { detail: consent }));
}

export function openConsentPreferences() {
  window.dispatchEvent(new Event("gmi-open-consent"));
}

export default function CookieConsent() {
  const [visible, setVisible] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [ads, setAds] = useState(false);

  useEffect(() => {
    // Deferred so the banner appears after hydration, not during the effect.
    const timer = setTimeout(() => {
      if (!readConsent()) setVisible(true);
    }, 0);
    const open = () => {
      const current = readConsent() ?? { analytics: false, ads: false };
      setAnalytics(current.analytics);
      setAds(current.ads);
      setCustomizing(true);
      setVisible(true);
    };
    window.addEventListener("gmi-open-consent", open);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("gmi-open-consent", open);
    };
  }, []);

  const save = useCallback((next: Consent) => {
    persist(next);
    setVisible(false);
  }, []);

  if (!visible) return null;

  return (
    <div className="consent-banner" role="dialog" aria-label="Cookie preferences">
      <div className="consent-inner">
        <p>
          We use cookies for sign-in and preferences, and — with your permission — analytics and
          advertising cookies. See our <Link href="/cookie-policy">cookie policy</Link>.
        </p>
        {customizing && (
          <div className="consent-choices">
            <label>
              <input type="checkbox" checked disabled /> Necessary (always on)
            </label>
            <label>
              <input
                type="checkbox"
                checked={analytics}
                onChange={(e) => setAnalytics(e.target.checked)}
              />{" "}
              Analytics
            </label>
            <label>
              <input
                type="checkbox"
                checked={ads}
                onChange={(e) => setAds(e.target.checked)}
              />{" "}
              Advertising
            </label>
          </div>
        )}
        <div className="consent-actions">
          {customizing ? (
            <button
              type="button"
              className="button"
              onClick={() => save({ analytics, ads })}
            >
              Save preferences
            </button>
          ) : (
            <>
              <button
                type="button"
                className="button"
                onClick={() => save({ analytics: true, ads: true })}
              >
                Accept all
              </button>
              <button
                type="button"
                className="button outline"
                onClick={() => save({ analytics: false, ads: false })}
              >
                Reject non-essential
              </button>
              <button
                type="button"
                className="button outline"
                onClick={() => setCustomizing(true)}
              >
                Manage preferences
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
