"use client";

// The "Never miss a headline" opt-in card — fixed bottom-right on desktop, a
// compact bottom sheet on mobile. It never prompts on load: the card only
// appears after ~25s of engagement or a second article view, once the cookie
// banner is out of the way and the browser can still be asked for
// permission. On iOS it shows Home Screen install guidance instead of a
// doomed permission request. Dismissals stick for a week.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { readConsent } from "@/components/CookieConsent";
import {
  claimSubscription,
  detectSupport,
  hasActiveSubscription,
  isInstalledPwa,
  isIos,
  rememberPromptDismissed,
  subscribe,
  wasPromptDismissed,
} from "@/lib/pushClient";

type Phase = "hidden" | "prompt" | "busy" | "ios-guide" | "denied" | "done";

// Routes where a floating prompt would interrupt signing in, paying,
// writing or admin work.
const BLOCKED_PREFIXES = [
  "/signin",
  "/admin",
  "/newsroom",
  "/subscribe",
  "/unsubscribe",
  "/write",
];
const SHOW_DELAY_MS = 25_000;
const ARTICLE_KEY = "gmi-push-article-visits";
const SHOWN_KEY = "gmi-push-shown";

function sessionGet(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function sessionSet(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value);
  } catch { /* private mode */ }
}

function BellRingIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      <path d="M4 2C2.8 3.7 2 5.7 2 8" />
      <path d="M22 8c0-2.3-.8-4.3-2-6" />
    </svg>
  );
}

function ShieldCheckIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

export default function PushOptIn({ signedIn }: { signedIn: boolean }) {
  const [phase, setPhase] = useState<Phase>("hidden");
  const [message, setMessage] = useState("");
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  // Flipped by the engagement timer once the card is allowed to surface.
  const delayDone = useRef(false);

  useEffect(() => {
    pathRef.current = pathname;
  }, [pathname]);

  const show = useCallback((next: Phase) => {
    sessionSet(SHOWN_KEY, "1");
    setPhase(next);
  }, []);

  // The card's eligibility gate. Runs when the engagement timer fires, when
  // an article visit lands, and when the cookie consent resolves.
  const evaluate = useCallback(
    (ignoreDelay = false) => {
      if (sessionGet(SHOWN_KEY)) return; // already surfaced this session
      const path = pathRef.current ?? "/";
      if (BLOCKED_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) {
        return;
      }
      if (wasPromptDismissed()) return; // dismissed within the last week
      if (!readConsent()) return; // cookie banner is up — never stack prompts
      if (!ignoreDelay && !delayDone.current) return;
      // On iOS the guide has to come before the support check — in-browser
      // Safari reports no PushManager until the site is on the Home Screen.
      if (isIos() && !isInstalledPwa()) {
        show("ios-guide");
        return;
      }
      if (detectSupport() !== "supported") return;
      if (Notification.permission === "granted") {
        void hasActiveSubscription().then((active) => {
          if (!active && !sessionGet(SHOWN_KEY)) show("prompt");
        }).catch(() => {
          if (!sessionGet(SHOWN_KEY)) {
            setMessage("Couldn't verify this device's subscription. You can try reconnecting it.");
            show("prompt");
          }
        });
        return;
      }
      if (Notification.permission === "default") show("prompt");
    },
    [show],
  );

  // Engagement trigger plus consent resolution: when the banner closes we
  // re-check so the prompt isn't suppressed for the rest of the session.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      delayDone.current = true;
      evaluate();
    }, SHOW_DELAY_MS);
    const onConsent = () => evaluate();
    window.addEventListener("gmi-consent", onConsent);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("gmi-consent", onConsent);
    };
  }, [evaluate]);

  // A second article view in the session is engagement enough on its own.
  useEffect(() => {
    if (!pathname.startsWith("/article/")) return;
    const visits = Number(sessionGet(ARTICLE_KEY) ?? "0") + 1;
    sessionSet(ARTICLE_KEY, String(visits));
    if (visits < 2) return;
    const timer = window.setTimeout(() => evaluate(true), 0);
    return () => window.clearTimeout(timer);
  }, [pathname, evaluate]);

  const dismiss = useCallback(() => {
    rememberPromptDismissed();
    setPhase("hidden");
  }, []);

  const close = useCallback(() => setPhase("hidden"), []);

  // Escape closes the card; it's a non-modal prompt so focus is never moved
  // into it and nothing is trapped.
  useEffect(() => {
    if (phase === "hidden") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [phase, dismiss]);

  async function enable() {
    if (phase === "busy") return; // one subscription attempt at a time
    setMessage("");
    setPhase("busy");
    const result = await subscribe();
    if ("error" in result) {
      if (result.code === "denied") {
        setPhase("denied");
        setMessage(result.error);
        return;
      }
      if (result.code === "ios-install") {
        setPhase("ios-guide");
        return;
      }
      setPhase("prompt");
      setMessage(result.error);
      return;
    }
    if (signedIn) await claimSubscription();
    setPhase("done");
  }

  if (phase === "hidden") return null;

  const label =
    phase === "done"
      ? "Notifications enabled"
      : phase === "ios-guide"
        ? "Install the app to get notifications"
        : "Enable notifications";

  return (
    <aside className="push-optin" role="dialog" aria-modal="false" aria-label={label}>
      <button
        type="button"
        className="push-optin-close"
        onClick={phase === "done" ? close : dismiss}
        aria-label="Dismiss notification prompt"
      >
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
          <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>

      <span className="push-optin-icon" aria-hidden="true">
        {phase === "done" ? <ShieldCheckIcon size={20} /> : <BellRingIcon />}
      </span>

      {phase === "ios-guide" ? (
        <>
          <h3 className="push-optin-title">Never miss a headline.</h3>
          <p className="push-optin-desc">
            On iPhone and iPad, install Good Morning Indian first, then enable notifications:
          </p>
          <ol className="push-optin-steps">
            <li>Open this site in your browser.</li>
            <li>
              Tap the <strong>Share</strong> button.
            </li>
            <li>
              Choose <strong>Add to Home Screen</strong>.
            </li>
            <li>Open the installed app and enable notifications.</li>
          </ol>
          <div className="push-optin-actions">
            <button type="button" className="push-optin-later" onClick={dismiss}>
              Maybe later
            </button>
          </div>
        </>
      ) : phase === "denied" ? (
        <>
          <h3 className="push-optin-title">Notifications are blocked</h3>
          <p className="push-optin-desc">
            {message ||
              "Notifications are blocked — enable them in your browser's site settings, then come back."}
          </p>
          <div className="push-optin-actions">
            <button type="button" className="push-optin-later" onClick={close}>
              Done
            </button>
          </div>
        </>
      ) : phase === "done" ? (
        <>
          <h3 className="push-optin-title">{"You're all set."}</h3>
          <p className="push-optin-desc">
            {"You'll now receive updates based on your notification preferences."}
          </p>
          <div className="push-optin-actions">
            <Link
              href="/profile/notifications"
              className="button push-optin-primary"
              onClick={close}
            >
              Manage preferences
            </Link>
            <button type="button" className="push-optin-later" onClick={close}>
              Done
            </button>
          </div>
        </>
      ) : (
        <>
          <h3 className="push-optin-title">Never miss a headline.</h3>
          <p className="push-optin-desc">
            Get breaking news and updates from the desks you follow.
          </p>
          {message ? (
            <p className="push-optin-error" role="alert">
              {message}
            </p>
          ) : null}
          <div className="push-optin-actions">
            <button
              type="button"
              className="button push-optin-primary"
              onClick={enable}
              disabled={phase === "busy"}
            >
              {phase === "busy" ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  Enabling…
                </>
              ) : (
                "Enable notifications"
              )}
            </button>
            <button
              type="button"
              className="push-optin-later"
              onClick={dismiss}
              disabled={phase === "busy"}
            >
              Maybe later
            </button>
          </div>
          <p className="push-optin-foot">
            <ShieldCheckIcon />
            {"You're in control of what you receive."}
          </p>
        </>
      )}
    </aside>
  );
}
