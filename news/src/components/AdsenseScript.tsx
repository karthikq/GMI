"use client";

import { useEffect, useState } from "react";
import { readConsent } from "./CookieConsent";

// Loads the AdSense loader script only when a publisher id is configured and
// (where consent is required) the reader has allowed advertising cookies.
// Disabled by default in development unless NEXT_PUBLIC_ADSENSE_ENABLED=true.
export const ADSENSE_CLIENT = process.env.NEXT_PUBLIC_ADSENSE_CLIENT ?? "";
export const ADSENSE_ENABLED =
  !!ADSENSE_CLIENT &&
  (process.env.NODE_ENV === "production" ||
    process.env.NEXT_PUBLIC_ADSENSE_ENABLED === "true");

export default function AdsenseScript() {
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    if (!ADSENSE_ENABLED) return;
    const check = () => setAllowed(readConsent()?.ads === true);
    const timer = setTimeout(check, 0);
    window.addEventListener("gmi-consent", check);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("gmi-consent", check);
    };
  }, []);

  useEffect(() => {
    if (!allowed || document.getElementById("gmi-adsense")) return;
    const script = document.createElement("script");
    script.id = "gmi-adsense";
    script.async = true;
    script.crossOrigin = "anonymous";
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`;
    document.head.appendChild(script);
  }, [allowed]);

  return null;
}
