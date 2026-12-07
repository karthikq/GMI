// Tiny text helpers shared by server and client bundles — no server-only
// imports allowed in this file.

// "Priya Nair" → "priya-nair" — the slug used in /author/ URLs and bylines.
export function authorSlug(name: string): string {
  return String(name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Initials circle used where a person has no stored photo.
export const initials = (name: string) =>
  name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
