// Author attribution rules — byline derivation, external-author cleaning,
// canonical public slugs, registered detection and story ownership. Pure
// module; type-stripping Node loads it directly.
import test from "node:test";
import assert from "node:assert/strict";
import {
  canonicalAuthorSlug,
  cleanExternalAuthors,
  isAuthorType,
  isRegisteredAttribution,
  joinByline,
  storyOwnerFilter,
  storyOwnerId,
} from "../src/lib/attribution.ts";

test("author types are recognised, anything else is not", () => {
  assert.equal(isAuthorType("registered"), true);
  assert.equal(isAuthorType("external"), true);
  assert.equal(isAuthorType("desk"), true);
  assert.equal(isAuthorType("staff"), false);
  assert.equal(isAuthorType(""), false);
  assert.equal(isAuthorType(undefined), false);
});

test("joinByline joins names naturally", () => {
  assert.equal(joinByline([]), "");
  assert.equal(joinByline(["Keighley Rockcliffe"]), "Keighley Rockcliffe");
  assert.equal(joinByline(["A B", "C D"]), "A B and C D");
  assert.equal(joinByline(["A", "B", "C"]), "A, B and C");
  assert.equal(joinByline(["  A  ", " ", "B"]), "A and B");
});

test("cleanExternalAuthors keeps names, orgs and http(s) URLs only", () => {
  const out = cleanExternalAuthors([
    { name: "  Keighley Rockcliffe ", organisation: " NASA ", profileUrl: "https://apod.nasa.gov" },
    { name: "No URL", profileUrl: "javascript:alert(1)" },
    { name: "   ", organisation: "ignored" },
    { name: "KEIGHLEY ROCKCLIFFE" }, // case-insensitive duplicate
  ]);
  assert.deepEqual(out, {
    externalAuthors: [
      { name: "Keighley Rockcliffe", organisation: "NASA", profileUrl: "https://apod.nasa.gov" },
      { name: "No URL" },
    ],
  });
});

test("cleanExternalAuthors requires at least one name", () => {
  assert.deepEqual(cleanExternalAuthors(undefined), { error: "Add at least one author name." });
  assert.deepEqual(cleanExternalAuthors([{ name: " " }]), { error: "Add at least one author name." });
});

test("canonicalAuthorSlug prefers the stored username", () => {
  assert.equal(canonicalAuthorSlug({ username: "Karthik-JS", name: "Someone Else" }), "karthik-js");
  assert.equal(canonicalAuthorSlug({ name: "Karthik Js" }), "karthik-js");
  assert.equal(canonicalAuthorSlug({}), "");
});

test("isRegisteredAttribution reads the stored evidence, not the session", () => {
  assert.equal(isRegisteredAttribution({ authorType: "registered" }), true);
  assert.equal(isRegisteredAttribution({ authorType: "external" }), false);
  assert.equal(isRegisteredAttribution({ authorType: "desk" }), false);
  // Legacy docs: no authorType — the account + matching slug is registered…
  assert.equal(
    isRegisteredAttribution({ authorId: "x", authorSlug: "karthik-js", author: "Karthik Js" }),
    true,
  );
  // …but a diverging byline means the public credit isn't that account.
  assert.equal(
    isRegisteredAttribution({
      authorId: "x",
      authorSlug: "karthik-js",
      author: "Keighley Rockcliffe",
    }),
    false,
  );
  // Pre-migration docs without the stored slug keep legacy behaviour.
  assert.equal(isRegisteredAttribution({ authorId: "x" }), true);
  assert.equal(isRegisteredAttribution({}), false);
});

test("storyOwnerId prefers createdBy over the legacy authorId", () => {
  assert.equal(storyOwnerId({ createdBy: "c", authorId: "a" }), "c");
  assert.equal(storyOwnerId({ authorId: "a" }), "a");
  assert.equal(storyOwnerId({}), undefined);
  assert.equal(storyOwnerId({ createdBy: 42 }), undefined);
});

test("storyOwnerFilter covers new and legacy documents", () => {
  assert.deepEqual(storyOwnerFilter("u1"), {
    $or: [{ createdBy: "u1" }, { createdBy: { $exists: false }, authorId: "u1" }],
  });
});
