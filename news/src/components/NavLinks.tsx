"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Section } from "@/lib/api";
import { NAV_EXPLORE, NAV_GROUPS } from "@/lib/taxonomy";

// First paint fallback — the layout effect recomputes the real count from
// available width before the reader notices (useLayoutEffect warns on SSR,
// hence the isomorphic pick).
const INITIAL_COUNT = 8;

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

// Feather-style strokes matching the header's existing icons.
const EXPLORE_ICONS: Record<string, React.ReactNode> = {
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  "trending-up": (
    <>
      <path d="m22 7-8.5 8.5-5-5L2 17" />
      <path d="M16 7h6v6" />
    </>
  ),
  mail: (
    <>
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="m22 7-10 6L2 7" />
    </>
  ),
  chart: (
    <>
      <path d="M12 20v-10" />
      <path d="M18 20V4" />
      <path d="M6 20v-4" />
    </>
  ),
  "file-text": (
    <>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="M9 13h6" />
      <path d="M9 17h6" />
    </>
  ),
  image: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <path d="m21 15-5-5L5 21" />
    </>
  ),
  archive: (
    <>
      <rect x="2" y="3" width="20" height="5" rx="1" />
      <path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8" />
      <path d="M10 12h4" />
    </>
  ),
};

function MenuIcon({ name }: { name: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {EXPLORE_ICONS[name]}
    </svg>
  );
}

export default function NavLinks({ sections }: { sections: Section[] }) {
  const pathname = usePathname();
  const wrapRef = useRef<HTMLDivElement>(null);
  const sizerRef = useRef<HTMLUListElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  // Stores the pathname the menu was opened on — a route change closes it.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const open = openedOn === pathname;
  const [fit, setFit] = useState(() => Math.min(INITIAL_COUNT, sections.length + 1));

  const visible = sections.slice(0, Math.max(0, fit - 1));
  const overflow = sections.slice(Math.max(0, fit - 1));

  // Priority+ nav: measure each section link from a hidden duplicate list and
  // show only as many as fit beside the More button — never a clipped item or
  // a stray gap, no matter how crowded the bar gets (Subscribe button, etc).
  useIsoLayoutEffect(() => {
    const wrap = wrapRef.current;
    const sizer = sizerRef.current;
    if (!wrap || !sizer) return;
    const row = wrap.parentElement;
    const actions = row?.querySelector<HTMLElement>(".nav-actions");

    const update = () => {
      const items = [...sizer.children] as HTMLElement[];
      if (!items.length) return;
      const gap = parseFloat(getComputedStyle(sizer).columnGap) || 0;
      const moreWidth = moreRef.current?.offsetWidth ?? 64;
      const prefix = [0];
      items.forEach((item, i) => {
        prefix.push(prefix[i] + item.offsetWidth + (i ? gap : 0));
      });
      const rowGap = row ? parseFloat(getComputedStyle(row).columnGap) || 0 : 0;
      const available = row
        ? row.clientWidth - (actions?.offsetWidth ?? 0) - rowGap
        : wrap.clientWidth;
      let count = items.length;
      while (count > 0) {
        const need = prefix[count] + (count < items.length ? gap + moreWidth : 0);
        if (need <= available) break;
        count -= 1;
      }
      setFit(count);
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(wrap);
    if (row) observer.observe(row);
    if (actions) observer.observe(actions);
    document.fonts?.ready.then(update).catch(() => {});
    return () => observer.disconnect();
  }, [sections]);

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

  const isCurrent = (section: Section) =>
    // A subsection URL keeps its parent section highlighted.
    pathname === `/${section.slug}` || pathname.startsWith(`/${section.slug}/`);

  const sectionLink = (section: Section) => (
    <Link href={`/${section.slug}`} aria-current={isCurrent(section) ? "page" : undefined}>
      {section.name}
    </Link>
  );

  const moreCurrent = overflow.some(isCurrent);

  // Group the overflow sections into the mega-menu columns. `navGroup` on the
  // doc wins; otherwise the default NAV_GROUPS slug lists decide; anything
  // still unassigned lands in the last column.
  const defaultGroupOf = (slug: string) =>
    NAV_GROUPS.find((g) => g.sections.includes(slug))?.id ?? NAV_GROUPS[NAV_GROUPS.length - 1].id;
  const overflowGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: overflow.filter((s) => (s.navGroup ?? defaultGroupOf(s.slug)) === group.id),
  })).filter((group) => group.items.length || group.links?.length);

  return (
    <div className="nav-links-wrap" ref={wrapRef}>
      <ul className="nav-links">
        <li>
          <Link href="/" aria-current={pathname === "/" ? "page" : undefined}>
            Home
          </Link>
        </li>
        {visible.map((section) => (
          <li key={section.slug}>{sectionLink(section)}</li>
        ))}
      </ul>
      {/* Hidden copy used only for width measurements — invisible, out of
          flow, and unreachable for keyboard or screen readers. */}
      <ul className="nav-links nav-links-sizer" ref={sizerRef} aria-hidden="true">
        <li>
          <span>Home</span>
        </li>
        {sections.map((section) => (
          <li key={section.slug}>
            <span>{section.name}</span>
          </li>
        ))}
      </ul>
      {/* Pinned outside the scrolling list so a crowded nav (e.g. the
          Subscribe button for free readers) can't push it out of view. */}
      {overflow.length > 0 && (
        <button
          type="button"
          ref={moreRef}
          className="nav-more"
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
        <nav
          className="nav-more-panel nav-mega"
          aria-label="More sections"
          onClick={(event) => {
            if ((event.target as HTMLElement).closest("a")) setOpenedOn(null);
          }}
        >
          {overflowGroups.map((group) => (
            <div key={group.id} className="nav-mega-col">
              <p className="nav-mega-label">{group.label}</p>
              <ul>
                {group.items.map((section) => (
                  <li key={section.slug}>
                    <Link
                      href={`/${section.slug}`}
                      aria-current={isCurrent(section) ? "page" : undefined}
                    >
                      {section.name}
                    </Link>
                  </li>
                ))}
                {(group.links ?? []).map((link) => (
                  <li key={link.href}>
                    <Link href={link.href}>{link.label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="nav-mega-foot">
            <p className="nav-mega-foot-label">{NAV_EXPLORE.label}</p>
            <ul>
              {NAV_EXPLORE.links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href}>
                    <MenuIcon name={link.icon} />
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </nav>
      )}
    </div>
  );
}
