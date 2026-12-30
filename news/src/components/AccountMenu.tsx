"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { signOutUser } from "@/app/actions";
import { unclaimSubscription } from "@/lib/pushClient";
import InstallAppButton from "@/components/InstallApp";
import AvatarImg from "./AvatarImg";
import {
  CloseIcon,
  LogInIcon,
  LogOutIcon,
  MailIcon,
} from "./account/icons";
import {
  isItemActive,
  personalItems,
  SUBSCRIPTION_ITEM,
  workspaceAccordions,
  type AccountMenuItem,
  type AccountPermissions,
  type PlanSummary,
} from "./account/menu";
import ProfileMenuAccordion from "./account/ProfileMenuAccordion";
import ProfileMenuItem from "./account/ProfileMenuItem";
import ProfileSummary from "./account/ProfileSummary";
import type { AvatarStyle } from "@/lib/generateAvatarSvg";

type AccountMenuProps = {
  name?: string;
  email?: string;
  image?: string;
  avatarSeed?: string;
  avatarStyle?: AvatarStyle;
  variant: "topbar" | "nav";
  role?: string;
  plan?: PlanSummary;
} & AccountPermissions;

// The scrollable middle of the panel — account links, the WORKSPACE
// accordions and the subscription row. Accordion expansion lives here so a
// closed dropdown re-mounts it fresh (resetting state) and the route that is
// active on open decides which section starts expanded.
function SignedInBody({
  permissions,
  plan,
  onNavigate,
}: {
  permissions: AccountPermissions;
  plan?: PlanSummary;
  onNavigate: () => void;
}) {
  const pathname = usePathname();
  const accordions = workspaceAccordions(permissions);
  const [expanded, setExpanded] = useState<"editorial" | "admin" | null>(() => {
    const active = accordions.find((section) =>
      section.items.some((item) => isItemActive(item, pathname)),
    );
    return active?.id ?? null;
  });

  return (
    <>
      <div className="account-section" role="group" aria-label="Your account">
        <p className="account-heading" aria-hidden="true">
          Your account
        </p>
        {personalItems().map((item) => (
          <ProfileMenuItem key={item.id} item={item} onNavigate={onNavigate} />
        ))}
      </div>
      {accordions.length > 0 && (
        <>
          <hr className="account-sep" />
          <div className="account-section" role="group" aria-label="Workspace">
            <p className="account-heading" aria-hidden="true">
              Workspace
            </p>
            {accordions.map((section) => (
              <ProfileMenuAccordion
                key={section.id}
                section={section}
                expanded={expanded === section.id}
                onToggle={() =>
                  setExpanded((cur) => (cur === section.id ? null : section.id))
                }
                onNavigate={onNavigate}
              />
            ))}
          </div>
        </>
      )}
      {plan && (
        <>
          <hr className="account-sep" />
          <div className="account-section" role="group" aria-label="Subscription">
            <ProfileMenuItem item={SUBSCRIPTION_ITEM} onNavigate={onNavigate} />
          </div>
        </>
      )}
      <hr className="account-sep" />
      <div className="account-section" role="group" aria-label="App">
        <InstallAppButton variant="menu" />
      </div>
    </>
  );
}

const GUEST_ITEMS: AccountMenuItem[] = [
  { id: "newsletters", label: "Newsletters", href: "/newsletters", icon: MailIcon },
  { id: "signin", label: "Sign in", href: "/signin", icon: LogInIcon },
];

export default function AccountMenu({
  name,
  email,
  image,
  avatarSeed,
  avatarStyle,
  variant,
  role,
  plan,
  ...permissions
}: AccountMenuProps) {
  const pathname = usePathname();
  // Records the pathname the menu was opened on — a route change closes it
  // without any listener (same trick as NavLinks' More menu).
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const open = openedOn === pathname;
  const [panelMax, setPanelMax] = useState<number | undefined>();
  const root = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  const close = () => setOpenedOn(null);
  const closeAndFocus = () => {
    setOpenedOn(null);
    toggleRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpenedOn(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenedOn(null);
        toggleRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  // Cap the panel at 75dvh or the room left below the avatar, whichever is
  // smaller. Measured when opening and recomputed on viewport resizes.
  const measure = () => {
    const bottom = toggleRef.current?.getBoundingClientRect().bottom ?? 0;
    const available = window.innerHeight - bottom - 16;
    setPanelMax(Math.max(240, Math.min(window.innerHeight * 0.75, available)));
  };

  const toggle = () => {
    if (!open) measure();
    setOpenedOn(open ? null : pathname);
  };

  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [open]);

  // The panel becomes a bottom sheet on small screens — lock the page behind
  // it only there so desktop readers can still scroll the article.
  useEffect(() => {
    if (!open) return;
    const sheet = window.matchMedia("(max-width: 720px)");
    const previous = document.body.style.overflow;
    const apply = () => {
      document.body.style.overflow = sheet.matches ? "hidden" : previous;
    };
    apply();
    sheet.addEventListener("change", apply);
    return () => {
      sheet.removeEventListener("change", apply);
      document.body.style.overflow = previous;
    };
  }, [open]);

  // Arrow/Home/End move focus between every interactive row — links,
  // accordion toggles, the sheet's close button and sign out.
  const onMenuKeyDown = (event: React.KeyboardEvent) => {
    const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
    if (!keys.includes(event.key)) return;
    const rows = [
      ...(root.current?.querySelectorAll<HTMLElement>(
        '.account-panel a[href], .account-panel button:not([disabled])',
      ) ?? []),
    ].filter(
      (el) =>
        el.getAttribute("aria-hidden") !== "true" &&
        // Rows inside a collapsed accordion are visibility:hidden — skip them
        // so arrows never land on a link the reader cannot see.
        (typeof el.checkVisibility !== "function" || el.checkVisibility()),
    );
    if (!rows.length) return;
    event.preventDefault();
    const index = rows.indexOf(document.activeElement as HTMLElement);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? rows.length - 1
          : index < 0
            ? event.key === "ArrowDown"
              ? 0
              : rows.length - 1
            : (index + (event.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length;
    rows[next]?.focus();
  };

  const avatarClass = variant === "nav" ? "nav-avatar-img" : "topbar-avatar";
  const avatar =
    variant === "nav" && !name ? (
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
        <path
          d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    ) : (image || avatarSeed) ? (
      <AvatarImg
        src={image}
        name={name}
        avatarSeed={avatarSeed}
        avatarStyle={avatarStyle}
        className={avatarClass}
      />
    ) : (
      <span className={`${avatarClass} topbar-initials`} aria-hidden="true">
        {(name ?? "")
          .split(/\s+/)
          .map((part) => part[0])
          .slice(0, 2)
          .join("")
          .toUpperCase()}
      </span>
    );

  if (variant === "topbar") {
    return (
      <Link href="/profile" className="topbar-signin" aria-label="Your profile" title={name}>
        {avatar}
      </Link>
    );
  }

  return (
    <div className="account-menu" ref={root} onKeyDown={onMenuKeyDown}>
      <button
        type="button"
        ref={toggleRef}
        className="nav-avatar"
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
      >
        {avatar}
      </button>
      {open && (
        <>
          {/* Scrim + sheet chrome are desktop-hidden; on small screens the
              same panel docks to the viewport bottom (see globals.css). */}
          <button
            type="button"
            className="account-drop-scrim"
            aria-label="Close account menu"
            tabIndex={-1}
            onClick={close}
          />
          <div
            className="account-menu-panel account-panel"
            role="menu"
            aria-label="Account"
            style={panelMax ? { maxHeight: panelMax } : undefined}
          >
            <div className="account-sheet-head">
              <span className="account-sheet-handle" aria-hidden="true" />
              <strong className="account-sheet-title">Account</strong>
              <button
                type="button"
                className="account-sheet-close"
                aria-label="Close account menu"
                onClick={closeAndFocus}
              >
                <CloseIcon className="account-item-icon" />
              </button>
            </div>
            {name ? (
              <>
                <ProfileSummary
                  name={name}
                  email={email}
                  image={image}
                  avatarSeed={avatarSeed}
                  avatarStyle={avatarStyle}
                  role={role}
                  plan={plan}
                />
                <div className="account-scroll">
                  <SignedInBody
                    permissions={permissions}
                    plan={plan}
                    onNavigate={close}
                  />
                </div>
                <div className="account-foot">
                  <form
                    action={signOutUser}
                    className="account-signout-form"
                    onSubmit={() => {
                      // Detach this browser's push subscription from the account
                      // being signed out — a different account on the same device
                      // must not inherit its notifications.
                      void unclaimSubscription();
                    }}
                  >
                    <button
                      type="submit"
                      className="account-item account-signout"
                      role="menuitem"
                    >
                      <LogOutIcon className="account-item-icon" />
                      <span className="account-item-label">Sign out</span>
                    </button>
                  </form>
                </div>
              </>
            ) : (
              <div className="account-scroll">
                <div className="account-section" role="group" aria-label="Account">
                  {GUEST_ITEMS.map((item) => (
                    <ProfileMenuItem key={item.id} item={item} onNavigate={close} />
                  ))}
                </div>
                <hr className="account-sep" />
                <div className="account-section" role="group" aria-label="App">
                  <InstallAppButton variant="menu" />
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
