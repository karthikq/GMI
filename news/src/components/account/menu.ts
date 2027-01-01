// Centralized account-menu configuration. Every entry maps one existing route
// to a label, an icon and the permission flags that control its visibility —
// shared by the desktop dropdown and the mobile bottom sheet so nothing is
// duplicated between them.

import {
  BellIcon,
  CardIcon,
  MailIcon,
  PenIcon,
  RssIcon,
  SettingsIcon,
  ShieldIcon,
  UserIcon,
  UsersIcon,
  type MenuIcon,
} from "./icons";

export type PlanSummary = {
  name: string;
  price: string;
  term: string;
  paid: boolean;
  status?: string;
};

// The permission switches the server computes in Header's NavAccount. They are
// the same gates the old menu used — no new permissions are introduced here.
export type AccountPermissions = {
  canViewAnalytics?: boolean;
  canViewSubscribers?: boolean;
  canAdminSports?: boolean;
  canManageLayouts?: boolean;
  canManageSports?: boolean;
  canManageNewsletters?: boolean;
  canManageSources?: boolean;
  canNotifyCentre?: boolean;
  isEditorial?: boolean;
  canReview?: boolean;
  pendingApprovals?: number;
};

export type AccountMenuItem = {
  id: string;
  label: string;
  href: string;
  icon: MenuIcon;
  // "exact" keeps `/admin` from highlighting on nested admin routes.
  match?: "exact" | "prefix";
  badge?: number;
};

export type AccountAccordion = {
  id: "editorial" | "admin";
  label: string;
  icon: MenuIcon;
  items: AccountMenuItem[];
};

// Reader-facing destinations — always visible for a signed-in user.
export function personalItems(): AccountMenuItem[] {
  return [
    // Exact matches keep "Your profile"/"Edit profile" from double-highlighting
    // on nested account pages like /profile/submissions.
    { id: "profile", label: "Your profile", href: "/profile", icon: UserIcon, match: "exact" },
    { id: "feed", label: "Your feed", href: "/feed", icon: RssIcon },
    { id: "following", label: "Following", href: "/following", icon: UsersIcon },
    { id: "notifications", label: "Notifications", href: "/notifications", icon: BellIcon },
    { id: "newsletters", label: "Newsletters", href: "/newsletters", icon: MailIcon },
    { id: "billing", label: "Billing history", href: "/profile/billing", icon: CardIcon },
    { id: "edit", label: "Edit profile", href: "/profile/edit", icon: SettingsIcon, match: "exact" },
  ];
}

// Newsroom destinations. Each item keeps the gate it had in the old flat menu.
export function editorialItems(perms: AccountPermissions): AccountMenuItem[] {
  const items: (AccountMenuItem | false | undefined)[] = [
    perms.isEditorial && {
      id: "web-stories",
      label: "Web Stories",
      href: "/admin/web-stories",
      icon: PenIcon,
    },
    perms.isEditorial && {
      id: "submissions",
      label: "My submissions",
      href: "/profile/submissions",
      icon: PenIcon,
    },
    perms.canReview && {
      id: "approvals",
      label: "Content approvals",
      href: "/newsroom/approvals",
      icon: ShieldIcon,
      badge: perms.pendingApprovals,
    },
    perms.canManageSports && {
      id: "sports-live",
      label: "Manual Match Manager",
      href: "/admin/sports/live",
      icon: ShieldIcon,
    },
    perms.isEditorial && {
      id: "discovery",
      label: "News discovery",
      href: "/admin/discovery",
      icon: RssIcon,
    },
    perms.canManageLayouts && {
      id: "editors-picks",
      label: "Editor's picks",
      href: "/admin/editors-picks",
      icon: PenIcon,
    },
    perms.canManageLayouts && {
      id: "layouts",
      label: "Page layouts",
      href: "/admin/layouts",
      icon: PenIcon,
    },
  ];
  return items.filter((item): item is AccountMenuItem => Boolean(item));
}

// Site-administration destinations, same existing gates.
export function adminItems(perms: AccountPermissions): AccountMenuItem[] {
  const items: (AccountMenuItem | false | undefined)[] = [
    perms.canViewAnalytics && {
      id: "analytics",
      label: "Analytics",
      href: "/analytics",
      icon: ShieldIcon,
    },
    perms.canViewSubscribers && {
      id: "subscribers",
      label: "Admin",
      href: "/admin",
      icon: ShieldIcon,
      match: "exact" as const,
    },
    perms.canAdminSports && {
      id: "sports-data",
      label: "Sports Data",
      href: "/admin/sports",
      icon: ShieldIcon,
      match: "exact" as const,
    },
    perms.canViewSubscribers && {
      id: "premium-plus",
      label: "Premium Plus management",
      href: "/admin/premium-plus",
      icon: ShieldIcon,
    },
    perms.canManageNewsletters && {
      id: "newsletter-admin",
      label: "Newsletter admin",
      href: "/admin/newsletters",
      icon: ShieldIcon,
    },
    perms.canManageSources && {
      id: "source-management",
      label: "Source management",
      href: "/admin/sources",
      icon: RssIcon,
    },
    perms.canManageNewsletters && {
      id: "ai-settings",
      label: "AI settings",
      href: "/admin/ai-settings",
      icon: SettingsIcon,
    },
    perms.canNotifyCentre && {
      id: "notify-centre",
      label: "Notification centre",
      href: "/admin/notifications",
      icon: ShieldIcon,
    },
  ];
  return items.filter((item): item is AccountMenuItem => Boolean(item));
}

// The two WORKSPACE accordions; sections with no permitted items are omitted
// so the caller can drop the whole heading when nothing remains.
export function workspaceAccordions(perms: AccountPermissions): AccountAccordion[] {
  const sections: AccountAccordion[] = [
    { id: "editorial", label: "Editorial workspace", icon: PenIcon, items: editorialItems(perms) },
    { id: "admin", label: "Administration", icon: ShieldIcon, items: adminItems(perms) },
  ];
  return sections.filter((section) => section.items.length > 0);
}

// Subscription routes are shared: the subscribe page doubles as plan
// management for paid readers and the upgrade path for free readers.
export const SUBSCRIPTION_ITEM: AccountMenuItem = {
  id: "subscription",
  label: "Manage subscription",
  href: "/subscribe",
  icon: CardIcon,
};

export const ROLE_LABELS: Record<string, string> = {
  admin: "Administrator",
  editor: "Editor",
  editorial: "Editor",
  journalist: "Journalist",
  subscriber: "Subscriber",
  reader: "Reader",
};

export const SUB_STATUS: Record<string, string> = {
  ACTIVE: "Active",
  INITIALIZED: "Starting",
  PENDING: "Pending",
  BANK_APPROVAL_PENDING: "Bank approval pending",
  CANCELLED: "Cancelled",
  COMPLETED: "Ended",
  EXPIRED: "Expired",
};

export function isItemActive(item: AccountMenuItem, pathname: string): boolean {
  if (item.match === "exact") return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
