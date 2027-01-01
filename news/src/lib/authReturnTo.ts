import { safeInternalPath } from "./paymentStatus.ts";

const AUTH_PATHS = [
  "/signin",
  "/check-email",
  "/verify-email/",
  "/forgot-password",
  "/reset-password",
];

export function resolveAuthReturnTo(
  explicitTarget: string | null | undefined,
  storedTarget: string | null | undefined,
): string {
  const target = safeInternalPath(explicitTarget ?? storedTarget);
  const pathname = new URL(target, "https://gmi.invalid").pathname;
  return isAuthFlowPath(pathname) ? "/" : target;
}

export function isAuthFlowPath(pathname: string): boolean {
  return AUTH_PATHS.some((path) =>
    path.endsWith("/") ? pathname.startsWith(path) : pathname === path || pathname.startsWith(`${path}/`),
  );
}

export function signInLinkReturnTarget(
  currentPathname: string,
  currentPath: string,
): string | null {
  return isAuthFlowPath(currentPathname) ? null : safeInternalPath(currentPath);
}
