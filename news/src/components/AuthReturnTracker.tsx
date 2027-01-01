"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { safeInternalPath } from "@/lib/paymentStatus";
import {
  isAuthFlowPath,
  signInLinkReturnTarget,
} from "@/lib/authReturnTo";
import { storeAuthReturnTo } from "./authReturnToStore";

function currentPath(): string {
  return safeInternalPath(
    `${window.location.pathname}${window.location.search}${window.location.hash}`,
  );
}

export default function AuthReturnTracker() {
  const pathname = usePathname() ?? "/";
  const search = useSearchParams().toString();
  const previousPath = useRef<string | null>(null);

  useEffect(() => {
    if (pathname === "/signin") {
      const params = new URLSearchParams(search);
      const explicitTarget = params.get("next") ?? params.get("callbackUrl");
      const target = explicitTarget ?? previousPath.current;
      if (target) storeAuthReturnTo(target);
      return;
    }

    if (isAuthFlowPath(pathname)) return;
    const target = signInLinkReturnTarget(
      window.location.pathname,
      currentPath(),
    );
    if (!target) return;
    previousPath.current = target;
    storeAuthReturnTo(target);
  }, [pathname, search]);

  useEffect(() => {
    const captureSignInLink = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>("a[href]");
      if (!link) return;

      const destination = new URL(link.href, window.location.href);
      if (
        destination.origin !== window.location.origin ||
        destination.pathname !== "/signin" ||
        destination.searchParams.has("next") ||
        destination.searchParams.has("callbackUrl")
      ) {
        return;
      }

      const target = currentPath();
      previousPath.current = target;
      storeAuthReturnTo(target);
    };
    document.addEventListener("click", captureSignInLink, true);
    return () => document.removeEventListener("click", captureSignInLink, true);
  }, []);

  return null;
}
