"use client";

import { useEffect, useRef, useState } from "react";
import { ADSENSE_CLIENT, ADSENSE_ENABLED } from "./AdsenseScript";
import { readConsent } from "./CookieConsent";

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

// Reserved-space ad slot. Renders nothing unless AdSense is configured
// (NEXT_PUBLIC_ADSENSE_CLIENT) and the reader has consented to advertising
// cookies — so it is inert in development and before approval.
export default function AdSlot({
  slot,
  label = "Advertisement",
  minHeight = 120,
}: {
  slot: string;
  label?: string;
  minHeight?: number;
}) {
  const [enabled, setEnabled] = useState(false);
  const pushed = useRef(false);

  useEffect(() => {
    if (!ADSENSE_ENABLED || !slot) return;
    const check = () => setEnabled(readConsent()?.ads === true);
    const timer = setTimeout(check, 0);
    window.addEventListener("gmi-consent", check);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("gmi-consent", check);
    };
  }, [slot]);

  useEffect(() => {
    if (!enabled || pushed.current) return;
    try {
      pushed.current = true;
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      pushed.current = false;
    }
  }, [enabled]);

  if (!enabled) return null;

  return (
    <aside className="ad-slot" aria-label={label} style={{ minHeight }}>
      <span className="ad-slot-label">{label}</span>
      <ins
        className="adsbygoogle"
        style={{ display: "block" }}
        data-ad-client={ADSENSE_CLIENT}
        data-ad-slot={slot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </aside>
  );
}
