"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { signOutUser } from "@/app/actions";
import { unclaimSubscription } from "@/lib/pushClient";
import AvatarImg from "./AvatarImg";

type PlanSummary = {
  name: string;
  price: string;
  term: string;
  paid: boolean;
  status?: string;
};

type AccountMenuProps = {
  name?: string;
  email?: string;
  image?: string;
  variant: "topbar" | "nav";
  plan?: PlanSummary;
  canViewAnalytics?: boolean;
  canViewSubscribers?: boolean;
  canManageLayouts?: boolean;
  canManageNewsletters?: boolean;
  canNotifyCentre?: boolean;
  isEditorial?: boolean;
  canReview?: boolean;
  pendingApprovals?: number;
};

const SUB_STATUS: Record<string, string> = {
  ACTIVE: "Active",
  INITIALIZED: "Starting",
  PENDING: "Pending",
  BANK_APPROVAL_PENDING: "Bank approval pending",
  CANCELLED: "Cancelled",
  COMPLETED: "Ended",
  EXPIRED: "Expired",
};

export default function AccountMenu({
  name,
  email,
  image,
  variant,
  plan,
  canViewAnalytics,
  canViewSubscribers,
  canManageLayouts,
  canManageNewsletters,
  canNotifyCentre,
  isEditorial,
  canReview,
  pendingApprovals = 0,
}: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  const [subOpen, setSubOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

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
    ) : image ? (
      <AvatarImg src={image} className={avatarClass} />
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
    <div className="account-menu" ref={root}>
      <button
        type="button"
        className="nav-avatar"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
      >
        {avatar}
      </button>
      {open && (
        <div className="account-menu-panel" role="menu">
          {name ? (
            <>
              <div className="account-menu-head">
                <strong>{name}</strong>
                <span>{email}</span>
              </div>
              <Link
                href="/profile"
                className="account-menu-item"
                role="menuitem"
                onClick={() => setOpen(false)}
              >
                Your profile
              </Link>
              <Link
                href="/notifications"
                className="account-menu-item"
                role="menuitem"
                onClick={() => setOpen(false)}
              >
                Notifications
              </Link>
              <Link
                href="/following"
                className="account-menu-item"
                role="menuitem"
                onClick={() => setOpen(false)}
              >
                Following
              </Link>
              <Link
                href="/feed"
                className="account-menu-item"
                role="menuitem"
                onClick={() => setOpen(false)}
              >
                Your feed
              </Link>
              {isEditorial && (
                <Link
                  href="/profile/submissions"
                  className="account-menu-item"
                  role="menuitem"
                  onClick={() => setOpen(false)}
                >
                  My submissions
                </Link>
              )}
              {canReview && (
                <Link
                  href="/newsroom/approvals"
                  className="account-menu-item"
                  role="menuitem"
                  onClick={() => setOpen(false)}
                >
                  Content approvals
                  {pendingApprovals > 0 && (
                    <span className="badge">{pendingApprovals}</span>
                  )}
                </Link>
              )}
              <Link
                href="/profile/edit"
                className="account-menu-item"
                role="menuitem"
                onClick={() => setOpen(false)}
              >
                Edit profile
              </Link>
              {canViewAnalytics && (
                <Link
                  href="/analytics"
                  className="account-menu-item"
                  role="menuitem"
                  onClick={() => setOpen(false)}
                >
                  Analytics
                </Link>
              )}
              {canViewSubscribers && (
                <Link
                  href="/admin"
                  className="account-menu-item"
                  role="menuitem"
                  onClick={() => setOpen(false)}
                >
                  Subscribers
                </Link>
              )}
              {canViewSubscribers && (
                <Link
                  href="/admin/premium-plus"
                  className="account-menu-item"
                  role="menuitem"
                  onClick={() => setOpen(false)}
                >
                  Premium Plus
                </Link>
              )}
              {canManageLayouts && (
                <Link
                  href="/admin/layouts"
                  className="account-menu-item"
                  role="menuitem"
                  onClick={() => setOpen(false)}
                >
                  Section layouts
                </Link>
              )}
              {canManageLayouts && (
                <Link
                  href="/admin/editors-picks"
                  className="account-menu-item"
                  role="menuitem"
                  onClick={() => setOpen(false)}
                >
                  Editor&apos;s picks
                </Link>
              )}
              {canManageNewsletters && (
                <Link
                  href="/admin/newsletters"
                  className="account-menu-item"
                  role="menuitem"
                  onClick={() => setOpen(false)}
                >
                  Newsletter admin
                </Link>
              )}
              <Link
                href="/newsletters"
                className="account-menu-item"
                role="menuitem"
                onClick={() => setOpen(false)}
              >
                Newsletters
              </Link>
              {canNotifyCentre && (
                <Link
                  href="/admin/notifications"
                  className="account-menu-item"
                  role="menuitem"
                  onClick={() => setOpen(false)}
                >
                  Notification centre
                </Link>
              )}
              {plan && (
                <div className="account-menu-sub">
                  <button
                    type="button"
                    className="account-menu-item account-menu-sub-toggle"
                    role="menuitem"
                    aria-expanded={subOpen}
                    onClick={() => setSubOpen((value) => !value)}
                  >
                    Subscription
                    <em className={`account-menu-plan${plan.paid ? " paid" : ""}`}>
                      {plan.name}
                    </em>
                  </button>
                  {subOpen && (
                    <div className="account-menu-sub-panel">
                      <div>
                        <span>Plan</span>
                        <strong>{plan.name}</strong>
                      </div>
                      <div>
                        <span>Billing</span>
                        <strong>
                          {plan.price} · {plan.term}
                        </strong>
                      </div>
                      {plan.status && (
                        <div>
                          <span>Status</span>
                          <strong>{SUB_STATUS[plan.status] ?? plan.status}</strong>
                        </div>
                      )}
                      <Link
                        href="/subscribe"
                        className="account-menu-sub-manage"
                        onClick={() => setOpen(false)}
                      >
                        Manage plan →
                      </Link>
                    </div>
                  )}
                </div>
              )}
              <form
                action={signOutUser}
                onSubmit={() => {
                  // Detach this browser's push subscription from the account
                  // being signed out — a different account on the same device
                  // must not inherit its notifications.
                  void unclaimSubscription();
                }}
              >
                <button type="submit" className="account-menu-item" role="menuitem">
                  Sign out
                </button>
              </form>
            </>
          ) : (
            <>
              <Link
                href="/newsletters"
                className="account-menu-item"
                role="menuitem"
                onClick={() => setOpen(false)}
              >
                Newsletters
              </Link>
              <Link
                href="/signin"
                className="account-menu-item"
                role="menuitem"
                onClick={() => setOpen(false)}
              >
                Sign in
              </Link>
            </>
          )}
        </div>
      )}
    </div>
  );
}
