"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { AdPlacement, AdPlacementConfig, AdsConfig } from "@/lib/adConfig";
import { loadAdsenseScript } from "./AdsenseScript";
import { readConsent } from "./CookieConsent";

type TcfData = {
  eventStatus?: string;
  gdprApplies?: boolean;
  listenerId?: number;
  tcString?: string;
  purpose?: { consents?: Record<number, boolean> };
  vendor?: { consents?: Record<number, boolean> };
};

declare global {
  interface Window {
    adsbygoogle?: unknown[];
    __gmiAdsConsentInitialized?: boolean;
    __tcfapi?: (
      command: "addEventListener" | "removeEventListener",
      version: 2,
      callback: (data: TcfData, success: boolean) => void,
      listenerId?: number,
    ) => void;
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

function setGoogleAdConsent(granted: boolean) {
  window.dataLayer = window.dataLayer ?? [];
  window.gtag =
    window.gtag ??
    ((...args: unknown[]) => {
      window.dataLayer!.push(args);
    });
  if (!window.__gmiAdsConsentInitialized) {
    window.__gmiAdsConsentInitialized = true;
    window.gtag("consent", "default", {
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
  }
  window.gtag("consent", "update", {
    ad_storage: granted ? "granted" : "denied",
    ad_user_data: granted ? "granted" : "denied",
    ad_personalization: granted ? "granted" : "denied",
  });
}

function cmpAllowsAds(data: TcfData, success: boolean): boolean {
  if (!success || data.gdprApplies === undefined) return false;
  if (!data.gdprApplies) return true;
  return (
    (data.eventStatus === "tcloaded" || data.eventStatus === "useractioncomplete") &&
    Boolean(data.tcString) &&
    data.purpose?.consents?.[1] === true &&
    data.vendor?.consents?.[755] === true
  );
}

export default function AdSlotView({
  placement,
  config,
  mode,
  slotConfig,
  fallbackContent,
}: {
  placement: AdPlacement | "web-story-interstitial";
  config: AdsConfig;
  mode: "mock" | "live";
  slotConfig?: AdPlacementConfig;
  fallbackContent?: ReactNode;
}) {
  const slot: AdPlacementConfig = slotConfig ?? (
    placement === "web-story-interstitial"
      ? {
          enabled: true,
          slotId: "",
          desktopVisible: true,
          mobileVisible: true,
        }
      : config.placements[placement]
  );
  const [visible, setVisible] = useState(true);
  const [consented, setConsented] = useState(mode === "mock");
  const [filled, setFilled] = useState(false);
  const pushed = useRef(false);
  const slotRef = useRef<HTMLModElement>(null);
  const hasFallback = fallbackContent !== undefined;

  useEffect(() => {
    const media = window.matchMedia("(min-width: 900px)");
    const update = () =>
      setVisible(media.matches ? slot.desktopVisible : slot.mobileVisible);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [slot.desktopVisible, slot.mobileVisible]);

  useEffect(() => {
    if (mode === "mock") {
      return;
    }

    let active = true;
    let listenerId: number | undefined;
    let cmpListening = false;
    const update = (allowed: boolean) => {
      if (!active) return;
      setGoogleAdConsent(allowed);
      setConsented(allowed);
    };
    const check = () => {
      if (readConsent()?.ads !== true) {
        update(false);
        return;
      }
      if (!config.requireCertifiedCmp) {
        update(true);
        return;
      }
      if (!window.__tcfapi) {
        update(false);
        return;
      }
      if (cmpListening) return;
      cmpListening = true;
      window.__tcfapi("addEventListener", 2, (data, success) => {
        if (typeof data.listenerId === "number") listenerId = data.listenerId;
        update(cmpAllowsAds(data, success));
      });
    };

    check();
    window.addEventListener("gmi-consent", check);
    return () => {
      active = false;
      window.removeEventListener("gmi-consent", check);
      if (listenerId !== undefined) {
        window.__tcfapi?.("removeEventListener", 2, () => {}, listenerId);
      }
    };
  }, [config.requireCertifiedCmp, mode]);

  useEffect(() => {
    const slotElement = slotRef.current;
    if (mode !== "live" || !consented || !visible || !slotElement || !hasFallback) {
      setFilled(false);
      return;
    }
    const updateFillState = () => {
      setFilled(slotElement.dataset.adStatus === "filled");
    };
    updateFillState();
    const observer = new MutationObserver(updateFillState);
    observer.observe(slotElement, {
      attributes: true,
      attributeFilter: ["data-ad-status"],
    });
    return () => observer.disconnect();
  }, [consented, hasFallback, mode, visible]);

  useEffect(() => {
    if (mode !== "live" || !visible || !consented || pushed.current) return;
    let active = true;
    void loadAdsenseScript(config.clientId)
      .then(() => {
        if (!active || !slotRef.current || pushed.current) return;
        try {
          pushed.current = true;
          slotRef.current.dataset.adInitialized = "true";
          (window.adsbygoogle = window.adsbygoogle || []).push({});
        } catch (error) {
          console.warn(
            "[ads] AdSense could not initialize this placement:",
            error instanceof Error ? error.message : error,
          );
        }
      })
      .catch((error: unknown) => {
        console.warn(
          "[ads] AdSense script unavailable; the placement will remain empty:",
          error instanceof Error ? error.message : error,
        );
      });
    return () => {
      active = false;
    };
  }, [config.clientId, consented, mode, visible]);

  if (!visible) return null;

  return (
    <aside
      className={[
        "ad-slot",
        `ad-slot-${placement}`,
        mode === "mock" ? "ad-slot-mock" : "",
        slot.desktopVisible ? "" : "ad-slot-desktop-hidden",
        slot.mobileVisible ? "" : "ad-slot-mobile-hidden",
      ]
        .filter(Boolean)
        .join(" ")}
      aria-label="Advertisements"
      data-ad-placement={placement}
    >
      <span className="ad-slot-label">Advertisements</span>
      {mode === "mock" ? (
        fallbackContent ?? (
          <div className="ad-mock" aria-hidden="true">
            <strong>Mock advertisement</strong>
            <span>Preview only · no ad request is made</span>
          </div>
        )
      ) : (
        <>
          {fallbackContent && !filled && (
            <div className="ad-slot-fallback">{fallbackContent}</div>
          )}
          {consented && (
            <ins
              ref={slotRef}
              className="adsbygoogle"
              style={{ display: "block" }}
              data-ad-client={config.clientId}
              data-ad-slot={slot.slotId}
              data-ad-format="auto"
              data-full-width-responsive="true"
            />
          )}
        </>
      )}
    </aside>
  );
}
