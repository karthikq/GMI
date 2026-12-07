"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

export default function ScrollToArticleStart() {
  const pathname = usePathname();

  useEffect(() => {
    if (!/^\/article\/[^/]+\/?$/.test(pathname)) return;

    const scrollToArticleStart = () => {
      const main = document.getElementById("main");
      if (!main) return window.scrollTo(0, 0);
      // The sticky .nav overlays the top of the viewport — scroll #main just
      // past it so the breadcrumb lands below the bar instead of behind it.
      const offset = document.querySelector<HTMLElement>(".nav")?.offsetHeight ?? 0;
      window.scrollTo(0, main.getBoundingClientRect().top + window.scrollY - offset);
    };

    scrollToArticleStart();
    const frame = requestAnimationFrame(scrollToArticleStart);
    const timeouts = [120, 400].map((delay) => window.setTimeout(scrollToArticleStart, delay));
    window.addEventListener("load", scrollToArticleStart);
    return () => {
      cancelAnimationFrame(frame);
      timeouts.forEach((timeout) => window.clearTimeout(timeout));
      window.removeEventListener("load", scrollToArticleStart);
    };
  }, [pathname]);

  return null;
}
