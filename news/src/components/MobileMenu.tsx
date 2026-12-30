"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Section } from "@/lib/api";
import { NAV_EXPLORE } from "@/lib/taxonomy";
import AvatarImg from "./AvatarImg";
import type { AvatarStyle } from "@/lib/generateAvatarSvg";
import { SettingsIcon } from "./account/icons";

type GroupId =
  | "news-politics"
  | "business-markets"
  | "science-technology"
  | "sports"
  | "culture-lifestyle"
  | "more-sections";

type DrawerGroup = {
  id: GroupId;
  label: string;
  icon: "news" | "business" | "science" | "sports" | "culture" | "more";
  sections: string[];
};

const DRAWER_GROUPS: DrawerGroup[] = [
  {
    id: "news-politics",
    label: "News & Politics",
    icon: "news",
    sections: ["india", "world", "politics", "opinion"],
  },
  {
    id: "business-markets",
    label: "Business & Markets",
    icon: "business",
    sections: ["business", "markets", "economy", "personal-finance"],
  },
  {
    id: "science-technology",
    label: "Science & Technology",
    icon: "science",
    sections: ["technology", "science", "environment"],
  },
  {
    id: "sports",
    label: "Sports",
    icon: "sports",
    sections: ["sports", "cricket", "football"],
  },
  {
    id: "culture-lifestyle",
    label: "Culture & Lifestyle",
    icon: "culture",
    sections: ["entertainment", "culture", "lifestyle", "travel", "health"],
  },
  {
    id: "more-sections",
    label: "More Sections",
    icon: "more",
    sections: ["education", "automobile", "gaming", "in-pictures", "longform"],
  },
];

const groupForSection = (slug: string): GroupId =>
  DRAWER_GROUPS.find((group) => group.sections.includes(slug))?.id ?? "more-sections";

function DrawerIcon({
  name,
  className,
}: {
  name:
    | DrawerGroup["icon"]
    | "home"
    | "clock"
    | "users"
    | "bookmark"
    | "search"
    | "mail"
    | "image"
    | "chart"
    | "chevron";
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {name === "home" && <><path d="m3 10 9-7 9 7" /><path d="M5 9v11h14V9M9 20v-6h6v6" /></>}
      {name === "clock" && <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>}
      {name === "users" && <><circle cx="9" cy="8" r="3.5" /><path d="M2.8 20c1.1-3.2 3.2-4.8 6.2-4.8s5.1 1.6 6.2 4.8M16 5a3.5 3.5 0 0 1 0 6.6M17 15c2 .7 3.3 2.3 4.2 5" /></>}
      {name === "bookmark" && <path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4-6 4V4.5Z" />}
      {name === "search" && <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></>}
      {name === "news" && <><rect x="3" y="4" width="18" height="16" rx="1.5" /><path d="M7 8h5v4H7zM15 8h3M15 12h3M7 16h11" /></>}
      {name === "business" && <><path d="M3 20h18M5 20V9l7-5 7 5v11M9 20v-6h6v6" /><path d="M8 10h.01M16 10h.01" /></>}
      {name === "science" && <><path d="M9 3h6M10 3v6l-5.5 9.2A1.8 1.8 0 0 0 6 21h12a1.8 1.8 0 0 0 1.5-2.8L14 9V3M8 15h8" /></>}
      {name === "sports" && <><circle cx="12" cy="12" r="9" /><path d="m12 3 2.4 4.1 4.8.8M21 12l-3.5 3.2.6 4.7M7.1 19.9l.5-4.7L4 12M4.8 7.1l4.8-.8L12 3M7 8l5 4 5-4M7.6 15.2 12 12l5 3.2" /></>}
      {name === "culture" && <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 1 4 17.5zM4 6h12M8 10h8M8 14h7" /></>}
      {name === "more" && <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>}
      {name === "mail" && <><rect x="3" y="5" width="18" height="14" rx="1.5" /><path d="m4 7 8 6 8-6" /></>}
      {name === "image" && <><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="m21 15-5-5L5 21" /></>}
      {name === "chart" && <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>}
      {name === "chevron" && <path d="m6 9 6 6 6-6" />}
    </svg>
  );
}

function isSectionActive(pathname: string, section: Section) {
  const href = `/${section.slug}`;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export default function MobileMenu({
  sections,
  signedIn = false,
  canWriteStory = false,
  name,
  image,
  avatarSeed,
  avatarStyle,
  showMatchCentre = false,
}: {
  sections: Section[];
  signedIn?: boolean;
  canWriteStory?: boolean;
  name?: string;
  image?: string;
  avatarSeed?: string;
  avatarStyle?: AvatarStyle;
  showMatchCentre?: boolean;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const open = openedOn === pathname;
  const closeRef = useRef<HTMLButtonElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);

  const activeSection = sections.find((section) => isSectionActive(pathname, section));
  const activeGroup = activeSection ? groupForSection(activeSection.slug) : null;
  const activeSubsection = activeSection?.children?.find(
    (child) => pathname === `/${activeSection.slug}/${child.slug}`,
  );
  const [expandedGroups, setExpandedGroups] = useState<Set<GroupId>>(
    () => new Set(activeGroup ? [activeGroup] : []),
  );
  const [expandedSections, setExpandedSections] = useState<Set<string>>(
    () => new Set(activeSubsection && activeSection ? [activeSection.slug] : []),
  );

  useEffect(() => {
    if (!open) return;

    const scrollY = window.scrollY;
    const toggle = toggleRef.current;
    const body = document.body;
    const root = document.documentElement;
    const previousBodyStyles = {
      overflow: body.style.overflow,
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
    };
    const previousRootOverflow = root.style.overflow;
    const previousRootScrollBehavior = root.style.scrollBehavior;

    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    body.style.overflow = "hidden";
    root.style.overflow = "hidden";
    closeRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpenedOn(null);
        return;
      }
      if (event.key !== "Tab") return;

      const panel = panelRef.current;
      if (!panel) return;
      const focusable = [
        ...panel.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((element) => !element.closest("[inert]") && element.getClientRects().length > 0);

      if (!focusable.length) {
        event.preventDefault();
        panel.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const current = document.activeElement;
      if (event.shiftKey && (current === first || !panel.contains(current))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (current === last || !panel.contains(current))) {
        event.preventDefault();
        first.focus();
      }
    };

    const wide = window.matchMedia("(min-width: 901px)");
    const onWide = () => wide.matches && setOpenedOn(null);
    document.addEventListener("keydown", onKeyDown);
    wide.addEventListener("change", onWide);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      wide.removeEventListener("change", onWide);
      body.style.overflow = previousBodyStyles.overflow;
      body.style.position = previousBodyStyles.position;
      body.style.top = previousBodyStyles.top;
      body.style.left = previousBodyStyles.left;
      body.style.right = previousBodyStyles.right;
      body.style.width = previousBodyStyles.width;
      root.style.overflow = previousRootOverflow;
      root.style.scrollBehavior = "auto";
      toggle?.focus({ preventScroll: true });
      window.scrollTo(0, scrollY);
      root.style.scrollBehavior = previousRootScrollBehavior;
    };
  }, [open]);

  const closeOnNavigate = (event: React.MouseEvent<HTMLElement>) => {
    if (event.target instanceof Element && event.target.closest("a")) setOpenedOn(null);
  };

  const toggleGroup = (groupId: GroupId) => {
    setExpandedGroups((current) => {
      const next = new Set(current);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  const toggleSection = (slug: string) => {
    setExpandedSections((current) => {
      const next = new Set(current);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  };

  const groupedSections = DRAWER_GROUPS.map((group) => ({
    ...group,
    items: sections.filter((section) => groupForSection(section.slug) === group.id),
  })).filter((group) => group.items.length > 0);

  const discoverLinks = NAV_EXPLORE.links.filter(
    (link) => link.href === "/newsletters" || link.href === "/web-stories",
  );
  const savedStoriesCurrent = pathname === "/profile" && searchParams.get("tab") === "saved";

  return (
    <>
      <button
        ref={toggleRef}
        type="button"
        className="menu-button"
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
        aria-controls="mobile-menu"
        onClick={() => {
          if (open) {
            setOpenedOn(null);
            return;
          }
          if (activeGroup) setExpandedGroups((current) => new Set(current).add(activeGroup));
          if (activeSubsection && activeSection) {
            setExpandedSections((current) => new Set(current).add(activeSection.slug));
          }
          setOpenedOn(pathname);
        }}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>

      <div className="drawer" data-open={open} inert={!open}>
        <button
          type="button"
          className="drawer-scrim"
          aria-label="Close menu"
          tabIndex={-1}
          onClick={() => setOpenedOn(null)}
        />
        <aside
          ref={panelRef}
          id="mobile-menu"
          className="drawer-panel"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
          tabIndex={-1}
          onClick={closeOnNavigate}
        >
          <header className="drawer-head">
            <div className="drawer-brand-row">
              <Link href="/" className="drawer-brand" aria-label="Good Morning Indian home">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo.png" alt="Good Morning Indian" width="1456" height="121" className="brand-logo logo-light" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo-dark.png" alt="" aria-hidden="true" width="1456" height="121" className="brand-logo logo-dark" />
              </Link>
              <button
                ref={closeRef}
                type="button"
                className="drawer-close"
                aria-label="Close menu"
                onClick={() => setOpenedOn(null)}
              >
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                  <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            <form
              action="/search"
              className="search drawer-search"
              role="search"
              onSubmit={() => setOpenedOn(null)}
            >
              <input type="search" name="q" placeholder="Search stories" aria-label="Search stories" />
              <button type="submit" aria-label="Search">
                <DrawerIcon name="search" />
              </button>
            </form>
          </header>

          <div className="drawer-content">
            <section className="drawer-section" aria-labelledby="drawer-edition-heading">
              <h2 className="drawer-label" id="drawer-edition-heading">Your Edition</h2>
              <nav className="drawer-links" aria-label="Your edition">
                <Link href="/" className="drawer-link" aria-current={pathname === "/" ? "page" : undefined}>
                  <DrawerIcon name="home" />
                  <span>Front page</span>
                </Link>
                <Link href="/latest" className="drawer-link" aria-current={pathname === "/latest" ? "page" : undefined}>
                  <DrawerIcon name="clock" />
                  <span>Latest news</span>
                </Link>
                <Link href="/following" className="drawer-link" aria-current={pathname === "/following" ? "page" : undefined}>
                  <DrawerIcon name="users" />
                  <span>Following</span>
                </Link>
                <Link
                  href="/profile?tab=saved"
                  className="drawer-link"
                  aria-current={savedStoriesCurrent ? "page" : undefined}
                >
                  <DrawerIcon name="bookmark" />
                  <span>Saved stories</span>
                </Link>
              </nav>
            </section>

            <section className="drawer-section" aria-labelledby="drawer-explore-heading">
              <h2 className="drawer-label" id="drawer-explore-heading">Explore Sections</h2>
              <div className="drawer-groups">
                {groupedSections.map((group) => {
                  const expanded = expandedGroups.has(group.id);
                  const panelId = `drawer-group-${group.id}`;
                  const containsActive = group.items.some((section) => isSectionActive(pathname, section));
                  return (
                    <div className="drawer-group" key={group.id}>
                      <button
                        type="button"
                        className="drawer-group-toggle"
                        aria-expanded={expanded}
                        aria-controls={panelId}
                        data-active={containsActive || undefined}
                        onClick={() => toggleGroup(group.id)}
                      >
                        <DrawerIcon name={group.icon} className="drawer-group-icon" />
                        <span>{group.label}</span>
                        <DrawerIcon name="chevron" className="drawer-chevron" />
                      </button>
                      <div
                        id={panelId}
                        className="drawer-group-content"
                        data-expanded={expanded}
                        aria-hidden={!expanded}
                        inert={!expanded}
                      >
                        <div className="drawer-group-inner">
                          <ul className="drawer-links drawer-desk-list">
                            {group.items.map((section) => {
                              const sectionExpanded = expandedSections.has(section.slug);
                              const sectionId = `drawer-subsections-${section.slug}`;
                              const children = section.children ?? [];
                              const sectionCurrent = isSectionActive(pathname, section);
                              return (
                                <li className="drawer-desk" key={section.slug}>
                                  <div className="drawer-desk-row">
                                    <Link
                                      href={`/${section.slug}`}
                                      className="drawer-link"
                                      aria-current={pathname === `/${section.slug}` ? "page" : undefined}
                                      data-active={sectionCurrent || undefined}
                                    >
                                      <span>{section.name}</span>
                                    </Link>
                                    {children.length > 0 && (
                                      <button
                                        type="button"
                                        className="drawer-subsection-toggle"
                                        aria-label={`${sectionExpanded ? "Collapse" : "Expand"} ${section.name} subsections`}
                                        aria-expanded={sectionExpanded}
                                        aria-controls={sectionId}
                                        onClick={() => toggleSection(section.slug)}
                                      >
                                        <DrawerIcon name="chevron" className="drawer-chevron" />
                                      </button>
                                    )}
                                  </div>
                                  {children.length > 0 && (
                                    <div
                                      id={sectionId}
                                      className="drawer-subsection-content"
                                      data-expanded={sectionExpanded}
                                      aria-hidden={!sectionExpanded}
                                      inert={!sectionExpanded}
                                    >
                                      <ul className="drawer-subsection-list">
                                        {children.map((child) => {
                                          const href = `/${section.slug}/${child.slug}`;
                                          const current = pathname === href;
                                          return (
                                            <li key={child.slug}>
                                              <Link
                                                href={href}
                                                className="drawer-link"
                                                aria-current={current ? "page" : undefined}
                                              >
                                                {child.name}
                                              </Link>
                                            </li>
                                          );
                                        })}
                                      </ul>
                                    </div>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {(discoverLinks.length > 0 || showMatchCentre) && (
              <section className="drawer-section" aria-labelledby="drawer-discover-heading">
                <h2 className="drawer-label" id="drawer-discover-heading">Discover</h2>
                <nav className="drawer-links" aria-label="Discover">
                  {discoverLinks.map((link) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      className="drawer-link"
                      aria-current={pathname === link.href ? "page" : undefined}
                    >
                      <DrawerIcon name={link.href === "/newsletters" ? "mail" : "image"} />
                      <span>{link.label === "Web Stories" ? "Web stories" : link.label}</span>
                    </Link>
                  ))}
                  {showMatchCentre && (
                    <Link
                      href="/sports/fixtures"
                      className="drawer-link"
                      aria-current={pathname === "/sports/fixtures" ? "page" : undefined}
                    >
                      <DrawerIcon name="chart" />
                      <span>Match Centre</span>
                    </Link>
                  )}
                </nav>
              </section>
            )}
            {canWriteStory && (
              <section className="drawer-section" aria-label="Newsroom">
                <Link href="/write" className="button drawer-write-story">
                  Write a story
                </Link>
              </section>
            )}
          </div>

          <footer className="drawer-foot">
            <nav className="drawer-policy-links" aria-label="Site information">
              <Link href="/about">About Us</Link>
              <Link href="/contact">Contact Us</Link>
              <Link href="/privacy-policy">Privacy Policy</Link>
              <Link href="/terms">Terms &amp; Conditions</Link>
              <Link href="/disclaimer">Disclaimer</Link>
              <a href="/sitemap.xml">Sitemap</a>
            </nav>
            {signedIn ? (
              <div className="drawer-account">
                <Link
                  href="/profile"
                  className="drawer-account-profile"
                  aria-current={pathname === "/profile" ? "page" : undefined}
                >
                  <AvatarImg
                    src={image}
                    name={name}
                    avatarSeed={avatarSeed}
                    avatarStyle={avatarStyle}
                    size={40}
                    className="drawer-avatar"
                  />
                  <span className="drawer-account-copy">
                    <strong>{name?.trim() || "Your account"}</strong>
                    <span>Profile</span>
                  </span>
                </Link>
                <Link
                  href="/profile/edit"
                  className="drawer-settings"
                  aria-label="Preferences and settings"
                  aria-current={pathname === "/profile/edit" ? "page" : undefined}
                >
                  <SettingsIcon className="drawer-settings-icon" />
                </Link>
              </div>
            ) : (
              <div className="drawer-guest-actions">
                <Link href="/signin" className="button outline">Sign in</Link>
                <Link href="/signin?mode=signup" className="button">Create account</Link>
              </div>
            )}
          </footer>
        </aside>
      </div>
    </>
  );
}
