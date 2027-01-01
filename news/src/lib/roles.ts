export type Role = "admin" | "editor" | "journalist" | "subscriber" | "reader";

// Granted only by admin invitation; these roles can write and review stories.
export const EDITORIAL_ROLES: Role[] = ["admin", "editor", "journalist"];
export const INVITABLE_ROLES = EDITORIAL_ROLES;

export const NEWSROOM_ROLE_DESCRIPTIONS: Record<
  "admin" | "editor" | "journalist",
  { title: string; description: string }
> = {
  journalist: {
    title: "Journalist",
    description:
      "Research, write and edit your own stories, then submit them to an editor for review.",
  },
  editor: {
    title: "Editor",
    description:
      "Review newsroom submissions, request changes, approve stories and help maintain editorial standards.",
  },
  admin: {
    title: "Administrator",
    description:
      "Manage newsroom users, editorial settings and publishing permissions across the publication.",
  },
};

export function isEditorial(role?: string): boolean {
  return EDITORIAL_ROLES.includes(role as Role);
}

export function canManageSources(role?: string): boolean {
  return role === "admin" || role === "editor";
}

// Older accounts store "editorial"; treat it as editor. Readers on a paid
// plan count as subscribers even if their role was never updated.
export function normalizeRole(role?: string, plan?: string): Role {
  if (role === "editorial") return "editor";
  if (role === "admin" || role === "editor" || role === "journalist") return role;
  if (plan && plan !== "free") return "subscriber";
  if (role === "subscriber") return "subscriber";
  return "reader";
}
