// Granular notification permissions mapped onto the existing five-role
// system (admin / editor / journalist / subscriber / reader). There is no
// separate permission store — capabilities derive from the role, matching
// how the rest of the admin surface gates features.
import type { Role } from "../roles";
import type { AudienceSpec } from "./types";

export type NotifyPermission =
  | "view" // see the notification centre
  | "create" // compose campaigns and drafts
  | "sendDesk" // send to audiences scoped to desks/subsections
  | "sendGlobal" // send to site-wide audiences
  | "sendBreaking" // mark a campaign breaking / urgent
  | "approve" // approve PENDING_APPROVAL campaigns
  | "schedule" // schedule campaigns for later
  | "manageRules" // configure automation rules
  | "viewLogs" // delivery logs and subscriber records
  | "manageSubscribers" // deactivate subscriptions, view subscriber detail
  | "retry" // retry failed deliveries
  | "manageSettings" // centre-wide settings and templates
  | "test"; // send test notifications to authorised devices

const EDITORIAL: NotifyPermission[] = [
  "view",
  "create",
  "sendDesk",
  "approve",
  "schedule",
  "viewLogs",
  "retry",
  "test",
];

const PERMISSIONS: Record<Role, NotifyPermission[]> = {
  admin: [
    "view",
    "create",
    "sendDesk",
    "sendGlobal",
    "sendBreaking",
    "approve",
    "schedule",
    "manageRules",
    "viewLogs",
    "manageSubscribers",
    "retry",
    "manageSettings",
    "test",
  ],
  editor: EDITORIAL,
  // Journalists may view the centre and notify readers about their own
  // stories through the publish flow — nothing site-wide.
  journalist: ["view", "create", "sendDesk", "test"],
  subscriber: [],
  reader: [],
};

export function canNotify(role: Role | undefined, permission: NotifyPermission): boolean {
  if (!role) return false;
  return PERMISSIONS[role]?.includes(permission) ?? false;
}

// Audience kinds that count as "global" broadcasts — everything else is
// treated as a desk-scoped or targeted send.
const GLOBAL_AUDIENCES = new Set(["all-push", "all-users", "anonymous", "authenticated", "free", "premium", "active", "inactive"]);

export function audienceIsGlobal(spec: AudienceSpec): boolean {
  return GLOBAL_AUDIENCES.has(spec.kind);
}

// Whether the role may send to this audience at all.
export function canTargetAudience(role: Role | undefined, spec: AudienceSpec): boolean {
  if (audienceIsGlobal(spec)) return canNotify(role, "sendGlobal");
  return canNotify(role, "sendDesk");
}
