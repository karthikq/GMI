"use client";

// The "Never miss a headline" opt-in card. Never prompts on load — native
// permission is only requested after the explicit Enable button press. On
// iOS it shows Home Screen install guidance instead of a doomed prompt.
import {
  claimSubscription,
  detectSupport,
  isInstalledPwa,
  isIos,
  permissionState,
  rememberPromptDismissed,
  subscribe,
  wasPromptDismissed,
} from "@/lib/pushClient";
import { useEffect, useState } from "react";

type Phase = "hidden" | "prompt" | "ios-guide" | "denied" | "done" | "busy";

export default function PushOptIn({ signedIn }: { signedIn: boolean }) {
  const [phase, setPhase] = useState<Phase>("hidden");
  const [message, setMessage] = useState("");

  useEffect(() => {
    // Delayed eligibility check — never prompt immediately on page load, and
    // on iOS the guide must come before the support check because in-browser
    // Safari there has no PushManager at all.
    const timer = window.setTimeout(() => {
      if (wasPromptDismissed()) return;
      const permission = permissionState();
      if (permission === "granted" || permission === "denied") return;
      if (isIos() && !isInstalledPwa()) {
        setPhase("ios-guide");
        return;
      }
      if (detectSupport() !== "supported") return;
      setPhase("prompt");
    }, 4000);
    return () => window.clearTimeout(timer);
  }, []);

  async function enable() {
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
    window.setTimeout(() => setPhase("hidden"), 3000);
  }

  function dismiss() {
    rememberPromptDismissed();
    setPhase("hidden");
  }

  if (phase === "hidden") return null;

  if (phase === "ios-guide") {
    return (
      <aside className="push-optin" role="dialog" aria-label="Get notifications">
        <button className="push-optin-close" onClick={dismiss} aria-label="Dismiss">×</button>
        <h3>Never miss a headline</h3>
        <p>
          On iPhone and iPad, install Good Morning Indian first to enable notifications:
        </p>
        <ol className="push-optin-steps">
          <li>Open this site in your browser.</li>
          <li>Tap the <strong>Share</strong> button.</li>
          <li>Choose <strong>Add to Home Screen</strong>.</li>
          <li>Open the installed app.</li>
          <li>Enable notifications.</li>
        </ol>
      </aside>
    );
  }

  return (
    <aside className="push-optin" role="dialog" aria-label="Get notifications">
      <button className="push-optin-close" onClick={dismiss} aria-label="Dismiss">×</button>
      <h3>Never miss a headline</h3>
      <p>
        {phase === "denied"
          ? message || "Notifications are blocked. Enable them in your browser's site settings, then come back."
          : phase === "done"
            ? "You're set — we'll send the important stories straight to your device."
            : "Get breaking news, important updates and your favourite stories directly on your device."}
      </p>
      {phase === "prompt" && message ? <p className="push-optin-error">{message}</p> : null}
      {phase === "done" ? null : (
        <div className="push-optin-actions">
          <button className="button" onClick={enable} disabled={phase === "busy"}>
            {phase === "busy" ? "Enabling…" : "Enable notifications"}
          </button>
          <button className="button ghost" onClick={dismiss}>Maybe later</button>
        </div>
      )}
    </aside>
  );
}
