"use client";

import { useEffect } from "react";

// The ?status=… flash is meant to be seen once. Scrub it from the address bar
// after render so a refresh lands on a clean /subscribe — replaceState updates
// the URL without re-rendering the page, so the notice stays put for now.
export default function ClearStatusParam() {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("status")) return;
    url.searchParams.delete("status");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }, []);
  return null;
}
