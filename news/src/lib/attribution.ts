// Article author attribution — the pure rules shared by the write path,
// the public renderer and the migration script. Three author types:
//   registered — a real user account; the byline and the /author link come
//                from that account, never from free text.
//   external   — manually entered names (wires, guest columnists); plain text
//                unless the editor supplied an explicit profile URL. Never
//                linked to an internal account and never creates one.
//   desk       — an editorial desk (top-level section); the desk name is the
//                byline and it links to the desk's public section page.
//
// The legacy fields stay canonical: `author` is the rendered byline string
// (search, cards, feeds already consume it), `authors`/`authorIds` are the
// registered co-author names/ids. `createdBy` records who filed the story
// and is deliberately independent of the public authorship.
// .ts suffix so type-stripping Node (tests) can load this module directly.
import { authorSlug } from "./text.ts";

export type AuthorType = "registered" | "external" | "desk";
export const AUTHOR_TYPES: AuthorType[] = ["registered", "external", "desk"];

export type ExternalAuthor = {
  name: string;
  organisation?: string;
  profileUrl?: string;
};

export function isAuthorType(value: unknown): value is AuthorType {
  return typeof value === "string" && (AUTHOR_TYPES as string[]).includes(value);
}

// A user's canonical public slug — the username when set, else the slugified
// display name. Used for stored `authorSlug` and /author resolution.
export function canonicalAuthorSlug(user: { username?: unknown; name?: unknown }): string {
  const username = typeof user.username === "string" ? user.username.trim().toLowerCase() : "";
  if (username) return username;
  return authorSlug(typeof user.name === "string" ? user.name : "");
}

// Validates and normalises the editor-entered external author list.
// Returns {error} on unusable input so the write path can surface it.
export function cleanExternalAuthors(
  value: unknown,
): { externalAuthors: ExternalAuthor[] } | { error: string } {
  if (!Array.isArray(value)) return { error: "Add at least one author name." };
  const cleaned: ExternalAuthor[] = [];
  for (const entry of value.slice(0, 8)) {
    const name = String((entry as ExternalAuthor)?.name ?? "").trim().slice(0, 80);
    if (!name) continue;
    const organisation = String((entry as ExternalAuthor)?.organisation ?? "")
      .trim()
      .slice(0, 120);
    const profileUrl = String((entry as ExternalAuthor)?.profileUrl ?? "").trim();
    cleaned.push({
      name,
      ...(organisation ? { organisation } : {}),
      // Only an explicit http(s) URL survives — anything else is dropped so
      // no internal-looking link is ever minted for an external author.
      ...(profileUrl && /^https?:\/\//i.test(profileUrl) ? { profileUrl } : {}),
    });
  }
  if (!cleaned.length) return { error: "Add at least one author name." };
  // Duplicate names (case-insensitive) collapse to one credit.
  const seen = new Set<string>();
  const deduped = cleaned.filter((author) => {
    const key = author.name.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { externalAuthors: deduped };
}

// "Keighley Rockcliffe, Robert Nemiroff and Jerry Bonnell" — the stored
// byline for external/derived authorship.
export function joinByline(names: string[]): string {
  const clean = names.map((name) => name.trim()).filter(Boolean);
  if (clean.length <= 1) return clean[0] ?? "";
  if (clean.length === 2) return `${clean[0]} and ${clean[1]}`;
  return `${clean.slice(0, -1).join(", ")} and ${clean[clean.length - 1]}`;
}

// Whether the stored document's public authorship is a registered account —
// used to gate author bio/role chrome. Legacy docs (no authorType) count
// when they carry an authorId whose stored slug still matches the byline;
// a diverging byline means the public credit isn't really the account.
export function isRegisteredAttribution(doc: {
  authorType?: string;
  authorId?: string;
  authorSlug?: string;
  author?: string;
}): boolean {
  if (doc.authorType) return doc.authorType === "registered";
  if (!doc.authorId) return false;
  if (doc.authorSlug) return authorSlug(doc.author ?? "") === doc.authorSlug;
  return true;
}

// Ownership of a stored story: the account that filed it. `authorId` was the
// sole identity field before `createdBy` existed, so legacy docs fall back
// to it — both fields are user id strings.
export function storyOwnerId(doc: Record<string, unknown> | null | undefined): string | undefined {
  const id = doc?.createdBy ?? doc?.authorId;
  return typeof id === "string" ? id : undefined;
}

// Mongo selector matching the story owner on new and legacy documents.
export function storyOwnerFilter(userId: string) {
  return {
    $or: [
      { createdBy: userId },
      { createdBy: { $exists: false }, authorId: userId },
    ],
  };
}
