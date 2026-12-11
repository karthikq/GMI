"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { signOutUser } from "@/app/actions";
import { unclaimSubscription } from "@/lib/pushClient";
import type { Section } from "@/lib/api";
import { NAV_EXPLORE, NAV_GROUPS, PRIMARY_NAV_SLUGS } from "@/lib/taxonomy";

export default function MobileMenu({
  sections,
  canWrite = false,
  signedIn = false,
  subscribed = false,
}: {
  sections: Section[];
  canWrite?: boolean;
  signedIn?: boolean;
  subscribed?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const { t, i18n } = useTranslation(["common", "navigation", "search", "auth", "notifications"]);
  const closeRef = useRef<HTMLButtonElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const toggle = toggleRef.current;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    // Close if the window grows past the breakpoint where the drawer is hidden.
    const wide = window.matchMedia("(min-width: 901px)");
    const onWide = () => wide.matches && setOpen(false);

    window.addEventListener("keydown", onKey);
    wide.addEventListener("change", onWide);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
      wide.removeEventListener("change", onWide);
      toggle?.focus();
    };
  }, [open]);

  // Following any link or submitting the search closes the drawer.
  const closeOnNavigate = (event: React.MouseEvent) => {
    if ((event.target as HTMLElement).closest("a")) setOpen(false);
  };

  return (
    <>
      <button
        ref={toggleRef}
        type="button"
        className="menu-button"
        aria-label={t("common.openMenu", { ns: "common" })}
        aria-expanded={open}
        aria-controls="mobile-menu"
        onClick={() => setOpen(true)}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>

      <div className="drawer" data-open={open} inert={!open}>
        <button
          type="button"
          className="drawer-scrim"
          aria-label={t("common.closeMenu", { ns: "common" })}
          tabIndex={-1}
          onClick={() => setOpen(false)}
        />
        <aside
          id="mobile-menu"
          className="drawer-panel"
          role="dialog"
          aria-modal="true"
          aria-label={t("common.menu", { ns: "common" })}
          onClick={closeOnNavigate}
        >
          <div className="drawer-head">
            <Link href="/" className="drawer-brand">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="Good Morning Indian" className="brand-logo logo-light" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo-dark.png" alt="" aria-hidden="true" className="brand-logo logo-dark" />
            </Link>
            <button
              ref={closeRef}
              type="button"
              className="drawer-close"
              aria-label={t("common.closeMenu", { ns: "common" })}
              onClick={() => setOpen(false)}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          <form action="/search" className="search drawer-search" role="search" onSubmit={() => setOpen(false)}>
            <input type="search" name="q" placeholder={t("search.placeholder", { ns: "search" })} aria-label={t("search.placeholder", { ns: "search" })} />
            <button type="submit" aria-label={t("common.search", { ns: "common" })}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
                <path d="m16.5 16.5 4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </form>

          <p className="drawer-label">{t("chrome.sections", { ns: "common" })}</p>
          <ul className="drawer-links">
            <li>
              <Link href="/" aria-current={pathname === "/" ? "page" : undefined}>
                {t("chrome.frontPage", { ns: "common" })}
              </Link>
            </li>
            {sections
              .filter((section) => (PRIMARY_NAV_SLUGS as readonly string[]).includes(section.slug))
              .map((section) => {
                const href = `/${section.slug}`;
                const current = pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <li key={section.slug}>
                    <Link href={href} aria-current={current ? "page" : undefined}>
                      {i18n.exists(`sections.${section.slug}`, { ns: "navigation" })
                        ? t(`sections.${section.slug}`, { ns: "navigation" })
                        : section.name}
                    </Link>
                  </li>
                );
              })}
          </ul>
          <div className="drawer-groups">
            {(() => {
              const primary = new Set<string>(PRIMARY_NAV_SLUGS);
              const rest = sections.filter((s) => !primary.has(s.slug));
              const defaultGroupOf = (slug: string) =>
                NAV_GROUPS.find((g) => g.sections.includes(slug))?.id ??
                NAV_GROUPS[NAV_GROUPS.length - 1].id;
              return NAV_GROUPS.map((group) => ({
                ...group,
                items: rest.filter((s) => (s.navGroup ?? defaultGroupOf(s.slug)) === group.id),
              }))
                .filter((group) => group.items.length || group.links?.length)
                .map((group) => (
                  <details key={group.id} className="drawer-group">
                    <summary>
                      {group.label}
                      <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                        <path
                          d="m6 9 6 6 6-6"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </summary>
                    <ul className="drawer-links">
                      {group.items.map((section) => {
                        const href = `/${section.slug}`;
                        const current = pathname === href || pathname.startsWith(`${href}/`);
                        return (
                          <li key={section.slug}>
                            <Link href={href} aria-current={current ? "page" : undefined}>
                              {i18n.exists(`sections.${section.slug}`, { ns: "navigation" })
                                ? t(`sections.${section.slug}`, { ns: "navigation" })
                                : section.name}
                            </Link>
                          </li>
                        );
                      })}
                      {(group.links ?? []).map((link) => (
                        <li key={link.href}>
                          <Link href={link.href}>{link.label}</Link>
                        </li>
                      ))}
                    </ul>
                  </details>
                ));
            })()}
          </div>

          <p className="drawer-label">{t("chrome.explore", { ns: "common" })}</p>
          <ul className="drawer-links">
            <li>
              <Link href="/">{t("nav.todayEdition", { ns: "navigation" })}</Link>
            </li>
            <li>
              <Link href="/newsletters" aria-current={pathname === "/newsletters" ? "page" : undefined}>
                {t("nav.newsletters", { ns: "navigation" })}
              </Link>
            </li>
            {NAV_EXPLORE.links.filter((l) => l.href !== "/newsletters").map((link) => (
              <li key={link.href}>
                <Link href={link.href} aria-current={pathname === link.href ? "page" : undefined}>
                  {link.label}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/search" aria-current={pathname === "/search" ? "page" : undefined}>
                {t("nav.searchArchive", { ns: "navigation" })}
              </Link>
            </li>
            <li>
              <Link href="/author" aria-current={pathname === "/author" ? "page" : undefined}>
                {t("common.journalistsEditors", { ns: "common" })}
              </Link>
            </li>
            {signedIn && (
              <>
                <li>
                  <Link href="/feed" aria-current={pathname === "/feed" ? "page" : undefined}>
                    {t("common.followingFeed", { ns: "common" })}
                  </Link>
                </li>
                <li>
                  <Link href="/following" aria-current={pathname === "/following" ? "page" : undefined}>
                    {t("common.following", { ns: "common" })}
                  </Link>
                </li>
              </>
            )}
            <li>
              <Link href="/notifications" aria-current={pathname === "/notifications" ? "page" : undefined}>
                {t("notifications.title", { ns: "notifications" })}
              </Link>
            </li>
            <li>
              <Link href="/profile" aria-current={pathname === "/profile" ? "page" : undefined}>
                {t("nav.yourProfile", { ns: "navigation" })}
              </Link>
            </li>
            {canWrite && (
              <li>
                <Link href="/write" aria-current={pathname === "/write" ? "page" : undefined}>
                  {t("nav.writeStory", { ns: "navigation" })}
                </Link>
              </li>
            )}
          </ul>

          <div className="drawer-foot">
            {signedIn ? (
              <form
                action={signOutUser}
                onSubmit={() => {
                  void unclaimSubscription();
                }}
              >
                <button type="submit" className="button outline">
                  {t("auth.signOut", { ns: "auth" })}
                </button>
              </form>
            ) : (
              <Link href="/signin" className="button outline">
                {t("nav.signIn", { ns: "navigation" })}
              </Link>
            )}
            {!subscribed && (
              <Link href="/subscribe" className="button">
                {t("nav.subscribe", { ns: "navigation" })}
              </Link>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
