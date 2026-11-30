"use client";

// Invisible component mounted once in the root layout. Registers the service
// worker, reconciles this browser's subscription with the server, and claims
// it for the signed-in account. Renders nothing.
import { claimSubscription, reconcileSubscription, registerServiceWorker } from "@/lib/pushClient";
import { useEffect } from "react";

export default function PushRegistrar({ signedIn }: { signedIn: boolean }) {
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await registerServiceWorker();
      if (cancelled) return;
      await reconcileSubscription();
      if (cancelled) return;
      if (signedIn) await claimSubscription();
    })();
    return () => {
      cancelled = true;
    };
  }, [signedIn]);
  return null;
}
