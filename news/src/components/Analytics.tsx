"use client";

import { useEffect, useState } from "react";
import { readConsent } from "./CookieConsent";

// Google Analytics 4, gated on a configured measurement id and the reader's
// analytics consent. Loads nothing when either is missing.
const GA_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? "";

export default function Analytics() {
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    if (!GA_ID) return;
    const check = () => setAllowed(readConsent()?.analytics === true);
    const timer = setTimeout(check, 0);
    window.addEventListener("gmi-consent", check);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("gmi-consent", check);
    };
  }, []);

  useEffect(() => {
    if (!allowed || document.getElementById("gmi-ga")) return;
    const script = document.createElement("script");
    script.id = "gmi-ga";
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
    document.head.appendChild(script);
    const w = window as unknown as { dataLayer?: unknown[]; gtag?: (...a: unknown[]) => void };
    w.dataLayer = w.dataLayer || [];
    w.gtag = (...args: unknown[]) => w.dataLayer!.push(args);
    w.gtag("js", new Date());
    w.gtag("config", GA_ID, { anonymize_ip: true });
  }, [allowed]);

  return null;
}
