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

function parseConsent(raw: string | null | undefined): Consent | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "analytics" in parsed &&
      "ads" in parsed &&
      typeof parsed.analytics === "boolean" &&
      typeof parsed.ads === "boolean"
    ) {
      return { analytics: parsed.analytics, ads: parsed.ads };
    }
  } catch {
    return null;
  }
  return null;
}

export function readConsent(): Consent | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = parseConsent(localStorage.getItem(STORAGE_KEY));
    if (stored) return stored;
  } catch {
    // Continue to the cookie fallback when browser storage is unavailable.
  }
  const cookie = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${COOKIE_NAME}=`))
    ?.slice(COOKIE_NAME.length + 1);
  if (!cookie) return null;
  try {
    return parseConsent(decodeURIComponent(cookie));
  } catch {
    return null;
  }
}

function persist(consent: Consent) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(consent));
  } catch {}
  try {
    const secure = window.location.protocol === "https:" ? ";Secure" : "";
    document.cookie = `${COOKIE_NAME}=${encodeURIComponent(
      JSON.stringify(consent),
    )};path=/;max-age=${60 * 60 * 24 * 365};SameSite=Lax${secure}`;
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
                Accept All
              </button>
              <button
                type="button"
                className="button outline"
                onClick={() => save({ analytics: false, ads: false })}
              >
                Reject Non-Essential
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
