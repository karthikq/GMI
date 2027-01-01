"use client";

import { useCallback, useSyncExternalStore } from "react";
import { safeInternalPath } from "@/lib/paymentStatus";
import { resolveAuthReturnTo } from "@/lib/authReturnTo";

export const AUTH_RETURN_TO_KEY = "gmi-auth-return-to";
const AUTH_RETURN_TO_EVENT = "gmi-auth-return-to-change";

export function storeAuthReturnTo(value: string) {
  sessionStorage.setItem(AUTH_RETURN_TO_KEY, safeInternalPath(value));
  window.dispatchEvent(new Event(AUTH_RETURN_TO_EVENT));
}

export function useAuthReturnTo(explicitTarget?: string) {
  const subscribe = useCallback((onChange: () => void) => {
    window.addEventListener(AUTH_RETURN_TO_EVENT, onChange);
    return () => window.removeEventListener(AUTH_RETURN_TO_EVENT, onChange);
  }, []);
  const getSnapshot = useCallback(
    () => resolveAuthReturnTo(explicitTarget, sessionStorage.getItem(AUTH_RETURN_TO_KEY)),
    [explicitTarget],
  );
  const getServerSnapshot = useCallback(
    () => resolveAuthReturnTo(explicitTarget, null),
    [explicitTarget],
  );
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
