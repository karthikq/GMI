"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const isArticleStudioRoute = (pathname: string | null) =>
  pathname === "/write" || /^\/article\/[^/]+\/edit$/.test(pathname ?? "");

export default function RouteAwareLayout({
  header,
  children,
}: {
  header: ReactNode;
  children: ReactNode;
}) {
  const isStudioPage = isArticleStudioRoute(usePathname());

  return (
    <>
      {header}
      <main id="main" className={isStudioPage ? "studio-route-main" : "container main"}>
        {children}
      </main>
    </>
  );
}

export function RouteAwareFooter({ children }: { children: ReactNode }) {
  return isArticleStudioRoute(usePathname()) ? null : children;
}
