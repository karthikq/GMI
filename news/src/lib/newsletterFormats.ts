// The supported newsletter email formats: standard, premium editorial, and
// Health & Wellness layouts scoped to the Health desk.
// `id` is stored on the subscriber's `letterFormats` map and on
// `letterDeliveries.format`, so ids are stable once shipped. DAILY_DIGEST is
// the default — every unrecognised or missing value resolves to it.
//
// The registry entry doubles as the renderer key: the email dispatcher
// (components/email) and the web renderer (components/edition) both switch
// on the same id, so adding a format here is the single source of truth.
//
// Legacy ids ("daily", "classic", "corporate", "heritage", "scrapbook",
// "storefront", "skyline", "digest") remain readable forever via
// LEGACY_FORMAT_MAP — stored picks are normalised at read/write time, so
// existing subscriptions keep working without a data migration.

export const MIN_STORIES = 5;
export const DEFAULT_ARTICLE_COUNT = 7;
export const MAX_ARTICLE_COUNT = 15;

export type FormatCategory = "standard" | "editorial" | "health";

export type NewsletterFormatId =
  | "quick_read"
  | "daily_digest"
  | "full_edition"
  | "visual_edition"
  | "deep_dive"
  | "data_brief"
  | "readers_edition"
  | "minimalist"
  | "classic_newspaper"
  | "editorial_magazine"
  | "executive_edition"
  | "immersive_edition"
  | "minimalist_edition"
  | "insight_edition"
  | "spotlight_edition"
  | "modern_brief"
  | "health-newspaper"
  | "health-lifestyle"
  | "health-wellness-monthly"
  | "health-athletic"
  | "health-journal";

export const HEALTH_FORMAT_IDS = [
  "health-newspaper",
  "health-lifestyle",
  "health-wellness-monthly",
  "health-athletic",
  "health-journal",
] as const satisfies readonly NewsletterFormatId[];

export type NewsletterFormat = {
  id: NewsletterFormatId;
  // Spec display code (QUICK_READ …) — surfaced in the admin centre.
  code: string;
  name: string;
  style: string;
  description: string;
  // Estimated reading time shown on the format picker.
  readTime: string;
  minStories: number;
  hasImages: boolean;
  // Whether this format requires a paid plan.
  premium: boolean;
  // Gallery grouping: the original set vs the premium editorial collection.
  category: FormatCategory;
  // Drives the gallery's Image-led / Text-focused filter.
  imageLed: boolean;
};

export const NEWSLETTER_FORMATS: NewsletterFormat[] = [
  {
    id: "daily_digest",
    code: "DAILY_DIGEST",
    name: "Daily Digest",
    style: "Featured story + headline cards",
    description:
      "A personalised greeting, one featured story with a large image, and the day's essential cards with reading times.",
    readTime: "≈ 4 min",
    minStories: MIN_STORIES,
    hasImages: true,
    premium: false,
    category: "standard",
    imageLed: true,
  },
  {
    id: "quick_read",
    code: "QUICK_READ",
    name: "Quick Read",
    style: "Numbered, scannable briefing",
    description:
      "Numbered stories with a category, headline and a tight summary — the whole edition in under two minutes.",
    readTime: "≈ 2 min",
    minStories: MIN_STORIES,
    hasImages: false,
    premium: true,
    category: "standard",
    imageLed: false,
  },
  {
    id: "full_edition",
    code: "FULL_EDITION",
    name: "Full Edition",
    style: "Classic newspaper layout",
    description:
      "The complete paper: a large lead story, Why It Matters, editorial cards and optional opinion and analysis.",
    readTime: "≈ 8 min",
    minStories: MIN_STORIES,
    hasImages: true,
    premium: true,
    category: "standard",
    imageLed: true,
  },
  {
    id: "visual_edition",
    code: "VISUAL_EDITION",
    name: "Visual Edition",
    style: "Photo-first two-column gallery",
    description:
      "A photographic lead story and an image-first gallery with captions and credits where required.",
    readTime: "≈ 5 min",
    minStories: MIN_STORIES,
    hasImages: true,
    premium: true,
    category: "standard",
    imageLed: true,
  },
  {
    id: "deep_dive",
    code: "DEEP_DIVE",
    name: "Deep Dive",
    style: "Magazine analysis, charcoal & gold",
    description:
      "One story in depth — background, context and Why It Matters — with related analysis and reading times.",
    readTime: "≈ 10 min",
    minStories: MIN_STORIES,
    hasImages: true,
    premium: true,
    category: "standard",
    imageLed: true,
  },
  {
    id: "data_brief",
    code: "DATA_BRIEF",
    name: "Data Brief",
    style: "Numbers, charts & sources",
    description:
      "The edition in numbers — market indices, statistics with sources, and a data-led featured story.",
    readTime: "≈ 4 min",
    minStories: MIN_STORIES,
    hasImages: false,
    premium: true,
    category: "standard",
    imageLed: false,
  },
  {
    id: "readers_edition",
    code: "READERS_EDITION",
    name: "Reader's Edition",
    style: "Stories plus poll & quiz",
    description:
      "The day's stories plus a reader poll, a quiz, discussion prompts and recommendations.",
    readTime: "≈ 6 min",
    minStories: MIN_STORIES,
    hasImages: true,
    premium: true,
    category: "standard",
    imageLed: true,
  },
  {
    id: "minimalist",
    code: "MINIMALIST",
    name: "Minimalist",
    style: "Plain-text personal letter",
    description:
      "No images, no cards — a personal letter with the stories that matter, written for quiet reading.",
    readTime: "≈ 3 min",
    minStories: MIN_STORIES,
    hasImages: false,
    premium: true,
    category: "standard",
    imageLed: false,
  },
  {
    id: "classic_newspaper",
    code: "CLASSIC_NEWSPAPER",
    name: "Classic Newspaper",
    style: "Broadsheet front page",
    description:
      "A traditional newspaper page — serif masthead, a full-width lead photograph, two-column summaries and a highlighted editorial quote.",
    readTime: "≈ 8–10 min",
    minStories: MIN_STORIES,
    hasImages: true,
    premium: true,
    category: "editorial",
    imageLed: true,
  },
  {
    id: "editorial_magazine",
    code: "EDITORIAL_MAGAZINE",
    name: "Editorial Magazine",
    style: "Bold contemporary magazine",
    description:
      "Oversized masthead, a crimson editorial banner, alternating image and text sections and a featured story on a crimson panel.",
    readTime: "≈ 6–8 min",
    minStories: MIN_STORIES,
    hasImages: true,
    premium: true,
    category: "editorial",
    imageLed: true,
  },
  {
    id: "executive_edition",
    code: "EXECUTIVE_EDITION",
    name: "Executive Edition",
    style: "Sophisticated business brief",
    description:
      "A navy-masthead business publication — executive summary, industry spotlight, market snapshot and key takeaways.",
    readTime: "≈ 7 min",
    minStories: MIN_STORIES,
    hasImages: true,
    premium: true,
    category: "editorial",
    imageLed: true,
  },
  {
    id: "immersive_edition",
    code: "IMMERSIVE_EDITION",
    name: "Immersive Edition",
    style: "Cinematic photo-led",
    description:
      "Photography first — a large photographic masthead, image-led features, dark editorial panels, captions and credits.",
    readTime: "≈ 6 min",
    minStories: MIN_STORIES,
    hasImages: true,
    premium: true,
    category: "editorial",
    imageLed: true,
  },
  {
    id: "minimalist_edition",
    code: "MINIMALIST_EDITION",
    name: "Minimalist Edition",
    style: "Clean modern editorial",
    description:
      "Generous whitespace and strong black typography — alternating image-left and image-right rows, nothing decorative.",
    readTime: "≈ 4–5 min",
    minStories: MIN_STORIES,
    hasImages: true,
    premium: true,
    category: "editorial",
    imageLed: true,
  },
  {
    id: "insight_edition",
    code: "INSIGHT_EDITION",
    name: "Insight Edition",
    style: "Analysis-focused briefing",
    description:
      "Analysis first — a featured photograph, highlighted insight panels, Why It Matters and key takeaways from the desk.",
    readTime: "≈ 8 min",
    minStories: MIN_STORIES,
    hasImages: true,
    premium: true,
    category: "editorial",
    imageLed: true,
  },
  {
    id: "spotlight_edition",
    code: "SPOTLIGHT_EDITION",
    name: "Spotlight Edition",
    style: "Human-interest magazine",
    description:
      "A warm editorial palette — a featured lead story, portrait photography, community stories and highlighted quotations.",
    readTime: "≈ 7 min",
    minStories: MIN_STORIES,
    hasImages: true,
    premium: true,
    category: "editorial",
    imageLed: true,
  },
  {
    id: "modern_brief",
    code: "MODERN_BRIEF",
    name: "Modern Brief",
    style: "Scannable visual brief",
    description:
      "Bold sans-serif masthead, numbered top stories, highlighted panels and alternating image blocks — built for a fast scan.",
    readTime: "≈ 4 min",
    minStories: MIN_STORIES,
    hasImages: true,
    premium: true,
    category: "editorial",
    imageLed: true,
  },
  {
    id: "health-newspaper",
    code: "HEALTH_NEWSPAPER",
    name: "Editorial Newspaper",
    style: "Warm newsprint health edition",
    description: "A newspaper-inspired health edition with a lead story, wellbeing notes and food coverage.",
    readTime: "≈ 6 min",
    minStories: MIN_STORIES,
    hasImages: true,
    premium: false,
    category: "health",
    imageLed: true,
  },
  {
    id: "health-lifestyle",
    code: "HEALTH_LIFESTYLE",
    name: "Lifestyle & Habits",
    style: "Soft stone and sage daily edition",
    description: "A calm, practical layout for health reporting, habits and reflection.",
    readTime: "≈ 5 min",
    minStories: MIN_STORIES,
    hasImages: true,
    premium: false,
    category: "health",
    imageLed: true,
  },
  {
    id: "health-wellness-monthly",
    code: "HEALTH_WELLNESS_MONTHLY",
    name: "Illustrated Wellness",
    style: "Pastel community edition",
    description: "A colorful, illustrated collection of health and wellbeing stories.",
    readTime: "≈ 5 min",
    minStories: MIN_STORIES,
    hasImages: true,
    premium: false,
    category: "health",
    imageLed: true,
  },
  {
    id: "health-athletic",
    code: "HEALTH_ATHLETIC",
    name: "Athletic & Active Living",
    style: "High-contrast active living edition",
    description: "A bold movement-focused layout for activity, mobility and community stories.",
    readTime: "≈ 5 min",
    minStories: MIN_STORIES,
    hasImages: true,
    premium: false,
    category: "health",
    imageLed: true,
  },
  {
    id: "health-journal",
    code: "HEALTH_JOURNAL",
    name: "Wellness Journal & Nature",
    style: "Botanical journal layout",
    description: "A quiet, nature-led journal layout for health and everyday wellbeing.",
    readTime: "≈ 5 min",
    minStories: MIN_STORIES,
    hasImages: true,
    premium: false,
    category: "health",
    imageLed: true,
  },
];

export const DEFAULT_FORMAT_ID: NewsletterFormatId = "daily_digest";

// Backward-compatible migration for format values stored before the eight
// editorial formats shipped (letterTemplates.formats, subscriber
// letterFormats, letterDeliveries.format).
export const LEGACY_FORMAT_MAP: Record<string, NewsletterFormatId> = {
  daily: "daily_digest",
  digest: "quick_read",
  classic: "full_edition",
  storefront: "visual_edition",
  scrapbook: "visual_edition",
  skyline: "deep_dive",
  heritage: "full_edition",
  corporate: "data_brief",
};

const FORMAT_IDS = new Set<string>(NEWSLETTER_FORMATS.map((f) => f.id));

// Any value we accept as a format pick — new ids or migratable legacy ids.
export function isKnownFormatId(raw: unknown): raw is string {
  return typeof raw === "string" && (FORMAT_IDS.has(raw) || raw in LEGACY_FORMAT_MAP);
}

// Resolves any stored value to a current format id — legacy ids migrate,
// unknown or missing values fall back to the default.
export function normalizeFormatId(raw: unknown): NewsletterFormatId {
  if (typeof raw === "string") {
    if (FORMAT_IDS.has(raw)) return raw as NewsletterFormatId;
    const migrated = LEGACY_FORMAT_MAP[raw];
    if (migrated) return migrated;
  }
  return DEFAULT_FORMAT_ID;
}

export function getFormat(id: unknown): NewsletterFormat {
  const resolved = normalizeFormatId(id);
  return NEWSLETTER_FORMATS.find((item) => item.id === resolved) ?? NEWSLETTER_FORMATS[0];
}

// Dedupes a stored formats array through the migration map — used when
// reading letterTemplates docs written against the legacy catalogue.
export function normalizeFormatList(raw: unknown): NewsletterFormatId[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<NewsletterFormatId>();
  for (const item of raw) {
    if (isKnownFormatId(item)) out.add(normalizeFormatId(item));
  }
  return [...out];
}

export function normalizeFormatsForDesk(
  raw: unknown,
  templateId: string,
  deskSlug?: string,
): NewsletterFormatId[] {
  const formats = normalizeFormatList(raw).filter(
    (format) => !HEALTH_FORMAT_IDS.some((healthFormat) => healthFormat === format),
  );
  if (templateId !== "health" && deskSlug !== "health") return formats;
  return [...new Set([...formats, ...HEALTH_FORMAT_IDS])];
}

// One-time upgrade for letterTemplates docs seeded before the current
// catalogue shipped: their `formats` arrays still hold legacy ids ("daily",
// "classic", …), which normalise to only the original standard set and so
// hide every newer format from the picker. Returns the expanded list —
// the doc's existing picks (normalised) plus the full current catalogue —
// when there is anything to migrate, or null when the doc is already on
// current ids. Because migrated and admin-saved docs contain no legacy ids,
// the upgrade is naturally idempotent and never overwrites an admin's
// later restriction of the format list.
export function migrateLegacyFormatList(raw: unknown): NewsletterFormatId[] | null {
  if (!Array.isArray(raw) || !raw.some((item) => typeof item === "string" && item in LEGACY_FORMAT_MAP)) {
    return null;
  }
  const generalFormats = NEWSLETTER_FORMATS
    .filter((format) => format.category !== "health")
    .map((format) => format.id);
  return [...new Set([...normalizeFormatList(raw), ...generalFormats])];
}
