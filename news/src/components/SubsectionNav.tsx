"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Section } from "@/lib/api";
import SubsectionDropdown from "@/components/SubsectionDropdown";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

// Ordering for the strip — featured subsections lead, topic groups follow,
// geographic groups (states, countries, regions) last, so a desk's editorial
// topics get the visible slots before its long place lists. The same order is
// preserved inside the More dropdown.
const GROUP_ORDER = ["topics", "countries", "regions", "states", "cinema"];

export default function SubsectionNav({
  section,
  items,
  activeSlug,
}: {
  section: Section;
  items: Section[];
  activeSlug?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const sizerRef = useRef<HTMLUListElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  // Stores the pathname the menu was opened on — a route change closes it.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const open = openedOn === pathname;
  const [fit, setFit] = useState(items.length);

  const groupRank = (item: Section) => {
    const rank = GROUP_ORDER.indexOf(item.group ?? "topics");
    return rank < 0 ? GROUP_ORDER.length - 1 : rank;
  };
  const ordered = [...items]
    .filter((item) => item.showInNav !== false)
    .sort(
      (a, b) =>
        Number(Boolean(b.featured)) - Number(Boolean(a.featured)) ||
        groupRank(a) - groupRank(b) ||
        (a.order ?? 0) - (b.order ?? 0),
    );
  const visible = ordered.slice(0, fit);
  const overflow = ordered.slice(fit);
  const moreCurrent = overflow.some((sub) => sub.slug === activeSlug);

  // Priority+ fit, same approach as the main nav: measure the hidden copy of
  // the row and show only as many subsections as fit beside the More button.
  // On small screens the strip keeps a few items inline and the rest land in
  // the dropdown's bottom sheet.
  useIsoLayoutEffect(() => {
    const wrap = wrapRef.current;
    const sizer = sizerRef.current;
    if (!wrap || !sizer) return;

    const update = () => {
      const all = [...sizer.children] as HTMLElement[];
      // First child is the fixed "All" tab; the rest are measured items.
      const measured = all.slice(1);
      if (!all.length) return;
      const gap = parseFloat(getComputedStyle(sizer).columnGap) || 0;
      const moreWidth = moreRef.current?.offsetWidth ?? 64;
      const allWidth = (all[0] as HTMLElement).offsetWidth + gap;
      const prefix = [allWidth];
      measured.forEach((item, i) => {
        prefix.push(prefix[i] + item.offsetWidth + gap);
      });
      const available = wrap.clientWidth;
      let count = measured.length;
      while (count > 0) {
        const need = prefix[count] + (count < measured.length ? gap + moreWidth : 0);
        if (need <= available) break;
        count -= 1;
      }
      setFit(count);
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(wrap);
    document.fonts?.ready.then(update).catch(() => {});
    return () => observer.disconnect();
  }, [items]);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpenedOn(null);
    };
    const esc = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenedOn(null);
        moreRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const itemLink = (sub: Section) => {
    const href = `/${section.slug}/${sub.slug}`;
    return (
      <Link href={href} aria-current={sub.slug === activeSlug ? "page" : undefined}>
        {sub.name}
      </Link>
    );
  };

  return (
    <nav className="subnav-wrap" ref={wrapRef} aria-label={`${section.name} subsections`}>
      <ul className="subnav-links">
        <li>
          <Link href={`/${section.slug}`} aria-current={!activeSlug ? "page" : undefined}>
            All
          </Link>
        </li>
        {visible.map((sub) => (
          <li key={sub.slug}>{itemLink(sub)}</li>
        ))}
      </ul>
      {/* Hidden copy used only for width measurements — invisible, out of
          flow, and unreachable for keyboard or screen readers. */}
      <ul className="subnav-links subnav-sizer" ref={sizerRef} aria-hidden="true">
        <li>
          <span>All</span>
        </li>
        {ordered.map((sub) => (
          <li key={sub.slug}>
            <span>{sub.name}</span>
          </li>
        ))}
      </ul>
      {overflow.length > 0 && (
        <button
          type="button"
          ref={moreRef}
          className="subnav-more"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-current={moreCurrent ? "true" : undefined}
          onClick={() => setOpenedOn(open ? null : pathname)}
        >
          More
          <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
            <path
              d="m6 9 6 6 6-6"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      )}
      {open && overflow.length > 0 && (
        <SubsectionDropdown
          section={section}
          items={overflow}
          activeSlug={activeSlug}
          onClose={(restore) => {
            setOpenedOn(null);
            if (restore) moreRef.current?.focus();
          }}
        />
      )}
    </nav>
  );
}
