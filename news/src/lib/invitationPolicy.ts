import { createHash } from "node:crypto";
import type { Role } from "./roles";

const ROLE_RANK: Record<string, number> = {
  reader: 0,
  subscriber: 0,
  journalist: 1,
  editor: 2,
  admin: 3,
};

export function hashInvitationToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function roleAfterInvitation(
  currentRole: Role,
  invitedRole: "admin" | "editor" | "journalist",
): { role: "admin" | "editor" | "journalist"; changed: boolean } {
  const currentRank = ROLE_RANK[currentRole] ?? 0;
  const invitedRank = ROLE_RANK[invitedRole];
  if (invitedRank === undefined || invitedRank === 0) {
    throw new Error("Unsupported newsroom invitation role.");
  }
  if (currentRank > invitedRank) {
    if (currentRole === "admin" || currentRole === "editor" || currentRole === "journalist") {
      return { role: currentRole, changed: false };
    }
  }
  return { role: invitedRole, changed: invitedRole !== currentRole };
}

export function isKnownRole(role: string): boolean {
  return ["admin", "editor", "editorial", "journalist", "subscriber", "reader"].includes(role);
}

export function invitationDisplayState(
  status: string,
  expiresAt: Date,
  now: Date,
): string {
  return status === "pending" && expiresAt <= now ? "expired" : status;
}
