"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export default function RouteAwareLayout({
  header,
  children,
}: {
  header: ReactNode;
  children: ReactNode;
}) {
  const isWritePage = usePathname() === "/write";

  return (
    <>
      {header}
      <main id="main" className={isWritePage ? "studio-route-main" : "container main"}>
        {children}
      </main>
    </>
  );
}

export function RouteAwareFooter({ children }: { children: ReactNode }) {
  return usePathname() === "/write" ? null : children;
}
