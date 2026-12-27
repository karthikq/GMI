// Registry, migration and renderer-wiring tests for the newsletter format
// catalogue. Runs on Node's built-in test runner (no extra dependencies):
//   npm test
// The registry module is dependency-free TypeScript, which Node >= 23
// imports directly via type stripping.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  NEWSLETTER_FORMATS,
  HEALTH_FORMAT_IDS,
  DEFAULT_FORMAT_ID,
  LEGACY_FORMAT_MAP,
  getFormat,
  isKnownFormatId,
  normalizeFormatId,
  normalizeFormatList,
  normalizeFormatsForDesk,
  migrateLegacyFormatList,
} from "../src/lib/newsletterFormats.ts";
import { seedTemplates } from "../src/lib/letterTemplates.ts";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = (file) => readFileSync(path.join(root, file), "utf8");

const STANDARD_REQUIRED = [
  ["daily_digest", "Daily Digest"],
  ["quick_read", "Quick Read"],
  ["full_edition", "Full Edition"],
  ["visual_edition", "Visual Edition"],
  ["deep_dive", "Deep Dive"],
  ["data_brief", "Data Brief"],
];

const EDITORIAL_REQUIRED = [
  ["classic_newspaper", "Classic Newspaper"],
  ["editorial_magazine", "Editorial Magazine"],
  ["executive_edition", "Executive Edition"],
  ["immersive_edition", "Immersive Edition"],
  ["minimalist_edition", "Minimalist Edition"],
  ["insight_edition", "Insight Edition"],
  ["spotlight_edition", "Spotlight Edition"],
  ["modern_brief", "Modern Brief"],
];

const HEALTH_REQUIRED = [
  ["health-newspaper", "Editorial Newspaper"],
  ["health-lifestyle", "Lifestyle & Habits"],
  ["health-wellness-monthly", "Illustrated Wellness"],
  ["health-athletic", "Athletic & Active Living"],
  ["health-journal", "Wellness Journal & Nature"],
];

test("registry contains the six standard formats with stable ids", () => {
  for (const [id, name] of STANDARD_REQUIRED) {
    const format = NEWSLETTER_FORMATS.find((item) => item.id === id);
    assert.ok(format, `missing standard format ${id}`);
    assert.equal(format.name, name);
    assert.equal(format.category, "standard");
  }
});

test("registry contains all eight editorial formats, premium and enabled", () => {
  for (const [id, name] of EDITORIAL_REQUIRED) {
    const format = NEWSLETTER_FORMATS.find((item) => item.id === id);
    assert.ok(format, `missing editorial format ${id}`);
    assert.equal(format.name, name);
    assert.equal(format.category, "editorial");
    // Enabled by default = present in the registry (seeded templates enable
    // every registry id); editorial formats are premium unless configured.
    assert.equal(format.premium, true);
  }
});

test("registry contains selectable Health & Wellness formats", () => {
  for (const [id, name] of HEALTH_REQUIRED) {
    const format = NEWSLETTER_FORMATS.find((item) => item.id === id);
    assert.ok(format, `missing Health & Wellness format ${id}`);
    assert.equal(format.name, name);
    assert.equal(format.category, "health");
    assert.equal(format.premium, false);
    assert.equal(normalizeFormatId(id), id);
  }
  assert.deepEqual(HEALTH_FORMAT_IDS, HEALTH_REQUIRED.map(([id]) => id));
});

test("every format carries complete picker metadata", () => {
  const ids = new Set();
  for (const format of NEWSLETTER_FORMATS) {
    assert.ok(!ids.has(format.id), `duplicate registry id ${format.id}`);
    ids.add(format.id);
    assert.ok(format.name.length > 0);
    assert.ok(format.description.length > 0);
    assert.ok(format.readTime.length > 0);
    assert.ok(["standard", "editorial", "health"].includes(format.category));
    assert.equal(typeof format.premium, "boolean");
    assert.ok(format.minStories >= 5, "five-story minimum");
  }
});

test("category filtering counts are registry-driven (standard/editorial/all)", () => {
  const standard = NEWSLETTER_FORMATS.filter((f) => f.category === "standard");
  const editorial = NEWSLETTER_FORMATS.filter((f) => f.category === "editorial");
  const health = NEWSLETTER_FORMATS.filter((f) => f.category === "health");
  assert.equal(editorial.length, 8);
  assert.equal(health.length, 5);
  // The six required standards plus the two pre-existing extras
  // (readers_edition, minimalist) — none may be removed.
  assert.ok(standard.length >= 6);
  for (const [id] of STANDARD_REQUIRED) assert.ok(standard.some((f) => f.id === id));
  assert.equal(NEWSLETTER_FORMATS.length, standard.length + editorial.length + health.length);
});

test("editorial ids resolve to their own format, never the Daily Digest fallback", () => {
  for (const [id] of EDITORIAL_REQUIRED) {
    assert.equal(normalizeFormatId(id), id);
    assert.equal(getFormat(id).id, id);
    assert.ok(isKnownFormatId(id));
  }
});

test("legacy ids migrate; unknown values fall back to the default", () => {
  assert.equal(normalizeFormatId("daily"), "daily_digest");
  assert.equal(normalizeFormatId("classic"), "full_edition");
  assert.equal(normalizeFormatId("corporate"), "data_brief");
  assert.equal(normalizeFormatId("skyline"), "deep_dive");
  assert.equal(normalizeFormatId("scrapbook"), "visual_edition");
  assert.equal(normalizeFormatId(undefined), DEFAULT_FORMAT_ID);
  assert.equal(normalizeFormatId("not-a-format"), DEFAULT_FORMAT_ID);
  assert.ok(!isKnownFormatId("not-a-format"));
});

test("normalizeFormatList dedupes and drops unknown ids", () => {
  const list = normalizeFormatList(["daily", "daily_digest", "classic_newspaper", "junk", 42]);
  assert.deepEqual(list.sort(), ["classic_newspaper", "daily_digest"]);
  assert.deepEqual(normalizeFormatList("nope"), []);
});

test("legacy template docs upgrade to the full catalogue exactly once", () => {
  // The exact pre-migration production shape: eight legacy ids only.
  const legacy = ["daily", "classic", "corporate", "heritage", "scrapbook", "storefront", "skyline", "digest"];
  const upgraded = migrateLegacyFormatList(legacy);
  assert.ok(upgraded, "legacy doc must migrate");
  // Existing picks survive; non-health formats are enabled for general letters.
  for (const format of NEWSLETTER_FORMATS.filter((item) => item.category !== "health")) {
    assert.ok(upgraded.includes(format.id), `missing ${format.id}`);
  }
  assert.ok(upgraded.includes("daily_digest"));
  for (const format of HEALTH_FORMAT_IDS) assert.ok(!upgraded.includes(format));
  assert.equal(new Set(upgraded).size, upgraded.length, "no duplicate ids");
  // Idempotent: the migrated list contains no legacy ids, so a second run
  // returns null and leaves the doc alone.
  assert.equal(migrateLegacyFormatList(upgraded), null);
  assert.ok(!upgraded.some((id) => id in LEGACY_FORMAT_MAP));
});

test("Health formats are added to Health desk templates only", () => {
  const health = normalizeFormatsForDesk(["daily_digest"], "health");
  const healthEdit = normalizeFormatsForDesk(["daily_digest"], "health-edit", "health");
  const sports = normalizeFormatsForDesk(["daily_digest"], "sports", "sports");
  const sportsWithHealth = normalizeFormatsForDesk(["daily_digest", "health-journal"], "sports", "sports");
  for (const id of HEALTH_FORMAT_IDS) {
    assert.ok(health.includes(id));
    assert.ok(healthEdit.includes(id));
    assert.ok(!sports.includes(id));
    assert.ok(!sportsWithHealth.includes(id));
  }
  const seeded = seedTemplates();
  assert.ok(HEALTH_FORMAT_IDS.every((id) => seeded.find((item) => item.id === "health")?.formats.includes(id)));
});

test("admin-curated format lists are never rewritten by the migration", () => {
  assert.equal(migrateLegacyFormatList(["daily_digest", "quick_read"]), null);
  assert.equal(migrateLegacyFormatList(["modern_brief"]), null);
  assert.equal(migrateLegacyFormatList([]), null);
  assert.equal(migrateLegacyFormatList(undefined), null);
});

test("all eight editorial ids are wired into the email renderer dispatcher", () => {
  const formats = src("src/components/email/formats.tsx");
  const editorial = src("src/components/email/editorial.tsx");
  for (const [id] of EDITORIAL_REQUIRED) {
    assert.ok(formats.includes(`"${id}"`), `formats.tsx does not reference ${id}`);
    assert.ok(editorial.includes(`case "${id}":`), `editorial email dispatcher missing case ${id}`);
  }
});

test("all eight editorial ids are wired into the web renderer dispatcher", () => {
  const web = src("src/components/edition/WebEdition.tsx");
  for (const [id] of EDITORIAL_REQUIRED) {
    assert.ok(web.includes(`case "${id}":`), `web dispatcher missing case ${id}`);
  }
});

test("editorial email layouts are distinct components, not one recoloured layout", () => {
  const editorial = src("src/components/email/editorial.tsx");
  for (const name of [
    "ClassicNewspaper",
    "EditorialMagazine",
    "ExecutiveEdition",
    "ImmersiveEdition",
    "MinimalistEdition",
    "InsightEdition",
    "SpotlightEdition",
    "ModernBrief",
  ]) {
    assert.ok(editorial.includes(`function ${name}(`), `missing renderer ${name}`);
  }
});

test("every format has a gallery thumbnail (standard + editorial)", () => {
  const formats = src("src/components/email/formats.tsx");
  const editorial = src("src/components/email/editorial.tsx");
  assert.ok(formats.includes("export function FormatThumb"));
  assert.ok(editorial.includes("export function EditorialThumb"));
  for (const [id] of EDITORIAL_REQUIRED) {
    assert.ok(editorial.includes(`"${id}"`), `EditorialThumb missing ${id}`);
  }
});

test("Health layouts are wired to selectable Health previews and live email renderers", () => {
  const dispatcher = src("emails/index.ts");
  const gallery = src("src/components/NewsletterSampleModal.tsx");
  const actions = src("src/app/actions.ts");
  const components = [
    "EditorialNewspaper",
    "LifestyleHabits",
    "IllustratedWellness",
    "AthleticActive",
    "WellnessJournal",
  ];
  for (const [index, [id]] of HEALTH_REQUIRED.entries()) {
    assert.ok(dispatcher.includes(`templateId === "${id}"`), `email dispatcher missing ${id}`);
    assert.ok(dispatcher.includes(`import ${components[index]} from "./templates/health/${components[index]}"`));
    assert.ok(src(`emails/templates/health/${components[index]}.tsx`).length > 0);
  }
  assert.ok(gallery.includes('item.category === "health"'), "Health layouts need distinct selectable cards");
  assert.ok(gallery.includes("healthTemplates.map"), "Health category must show the enabled Health formats");
  assert.ok(actions.includes("renderNewsletter(format"), "Health previews must use the production renderer");
  assert.ok(actions.includes("Health layouts are only available for the Health Desk."));
});
