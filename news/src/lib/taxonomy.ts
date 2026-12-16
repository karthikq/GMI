// Editorial taxonomy — the pure core of the classification upgrade. Article
// types, navigation groups, subsection grouping, geographic aggregation maps
// and classification validation live here with no database or framework
// access so the whole module is unit-testable (see tests/taxonomy.test.mjs)
// and importable by both the Next.js app and plain-Node scripts.
// Explicit .ts-friendly imports only — keep this file dependency-free.

export const slugify = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// ── Article types ──────────────────────────────────────────────────────────
// Stored on articles.articleType. "News" is the fallback for ordinary
// stories; the other values let discovery pages and labels aggregate by
// editorial form instead of by desk. Breaking News also exists as a type,
// while the separate `breaking` flag stays the live editorial status that
// pins a story to the ticker — a breaking update can keep its real type.
export const ARTICLE_TYPES = [
  { id: "news", label: "News" },
  { id: "breaking-news", label: "Breaking News" },
  { id: "explainer", label: "Explainer" },
  { id: "analysis", label: "Analysis" },
  { id: "opinion", label: "Opinion" },
  { id: "editorial", label: "Editorial" },
  { id: "interview", label: "Interview" },
  { id: "investigation", label: "Investigation" },
  { id: "feature-story", label: "Feature Story" },
  { id: "longform", label: "Longform" },
  { id: "photo-story", label: "Photo Story" },
  { id: "live-blog", label: "Live Blog" },
  { id: "fact-check", label: "Fact Check" },
  { id: "review", label: "Review" },
  { id: "data-story", label: "Data Story" },
  { id: "special-report", label: "Special Report" },
  { id: "deep-dive", label: "Deep-dive Report" },
] as const;

export type ArticleType = (typeof ARTICLE_TYPES)[number]["id"];

export const ARTICLE_TYPE_IDS = ARTICLE_TYPES.map((t) => t.id) as ArticleType[];
export const ARTICLE_TYPE_LABELS: Record<ArticleType, string> = Object.fromEntries(
  ARTICLE_TYPES.map((t) => [t.id, t.label]),
) as Record<ArticleType, string>;

export const isArticleType = (value: unknown): value is ArticleType =>
  (ARTICLE_TYPE_IDS as string[]).includes(String(value));

export const DEFAULT_ARTICLE_TYPE: ArticleType = "news";

// Types readers must be able to tell apart from factual reporting — these get
// a visible label on the public article page and discovery cards.
export const OPINIONATED_TYPES: ReadonlySet<ArticleType> = new Set([
  "opinion",
  "editorial",
]);
export const LABELLED_TYPES: ReadonlySet<ArticleType> = new Set([
  "opinion",
  "editorial",
  "analysis",
  "explainer",
  "review",
  "fact-check",
  "interview",
  "investigation",
  "data-story",
  "live-blog",
  "photo-story",
  "special-report",
  "longform",
  "deep-dive",
]);

// schema.org mapping — NewsArticle stays the default; opinionated and review
// content gets its own type so structured data reflects editorial form.
export const ARTICLE_TYPE_SCHEMA: Record<ArticleType, string> = {
  news: "NewsArticle",
  "breaking-news": "NewsArticle",
  explainer: "NewsArticle",
  analysis: "AnalysisNewsArticle",
  opinion: "OpinionNewsArticle",
  editorial: "OpinionNewsArticle",
  interview: "NewsArticle",
  investigation: "NewsArticle",
  "feature-story": "NewsArticle",
  longform: "NewsArticle",
  "photo-story": "NewsArticle",
  "live-blog": "NewsArticle",
  "fact-check": "NewsArticle",
  review: "ReviewNewsArticle",
  "data-story": "NewsArticle",
  "special-report": "NewsArticle",
  "deep-dive": "Report",
};

// Safe defaults for legacy articles during migration — only applied where the
// existing classification already says enough. Ambiguity falls back to News.
export function defaultArticleTypeFor(section: string, subsection?: string): ArticleType {
  if (section === "opinion") {
    return subsection === "editorials" ? "editorial" : "opinion";
  }
  if (section === "longform") {
    if (subsection === "explainers") return "explainer";
    if (subsection === "interviews") return "interview";
    if (subsection === "investigations") return "investigation";
    if (subsection === "special-reports") return "special-report";
    return "longform";
  }
  if (section === "in-pictures") return "photo-story";
  return DEFAULT_ARTICLE_TYPE;
}

// ── Display-name renames (slugs preserved) ─────────────────────────────────
// Applied at seed-upsert and by the migration script. Renames touch `name`
// only — never the slug, never the document id.
export const SECTION_RENAMES: Record<string, string> = {
  education: "Education & Careers",
  automobile: "Auto",
};

// Subsection display renames keyed "section/child". Slugs are untouched.
export const SUBSECTION_RENAMES: Record<string, string> = {
  "india/defence": "Defence & Security",
  "entertainment/ott": "OTT & Streaming",
  "lifestyle/food": "Food & Recipes",
  "culture/books": "Books & Literature",
};

// Blurb corrections — the old World copy claimed correspondents in forty
// countries, which the desk can't verify.
export const SECTION_BLURB_FIXES: Record<string, { from: string; to: string }> = {
  world: {
    from: "Reporting from our correspondents in forty countries.",
    to: "Reporting from our correspondents and partner wires around the world.",
  },
};

// ── Navigation ─────────────────────────────────────────────────────────────
// Default primary nav order. The admin `order` field on section docs keeps
// this editable — the seed/migration only writes it once.
export const PRIMARY_NAV_SLUGS = [
  "india",
  "world",
  "politics",
  "business",
  "markets",
  "technology",
  "sports",
  "entertainment",
  "opinion",
] as const;

// Mega-menu groups. `sections` entries resolve live from the section tree so
// renames follow automatically; `links` entries are fixed discovery routes.
// Primary-nav sections are listed too — they join their column whenever they
// overflow off a crowded nav bar.
export type NavGroup = {
  id: string;
  label: string;
  sections: string[];
  links?: { label: string; href: string }[];
};

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "news-money",
    label: "News & Money",
    sections: ["india", "world", "politics", "economy", "environment", "business", "markets"],
    links: [{ label: "Personal Finance", href: "/business/personal-finance" }],
  },
  {
    id: "tech-science",
    label: "Tech & Science",
    sections: ["technology", "science", "automobile", "gaming"],
  },
  {
    id: "life-culture",
    label: "Life & Culture",
    sections: ["entertainment", "culture", "lifestyle", "travel"],
  },
  {
    id: "society",
    label: "Society",
    sections: ["education", "health", "sports"],
  },
  {
    id: "perspectives",
    label: "Perspectives",
    sections: ["opinion", "longform", "in-pictures"],
    links: [{ label: "Explainers", href: "/explainers" }],
  },
];

// The mega-menu footer strip — discovery links rendered under the five
// category columns. `icon` keys into the icon set in NavLinks/MobileMenu.
export type NavExploreLink = { label: string; href: string; icon: string };

export const NAV_EXPLORE: { label: string; links: NavExploreLink[] } = {
  label: "Explore",
  links: [
    { label: "Latest News", href: "/latest", icon: "clock" },
    { label: "Web Stories", href: "/web-stories", icon: "image" },
    { label: "Deep-dive Reports", href: "/deep-dives", icon: "file-text" },
    { label: "Trending", href: "/trending", icon: "trending-up" },
    { label: "Newsletters", href: "/newsletters", icon: "mail" },
    { label: "Archive", href: "/archive", icon: "archive" },
    { label: "Reader Polls", href: "/polls", icon: "chart" },
  ],
};

// ── Subsection grouping ────────────────────────────────────────────────────
// `group` on a subsection doc drives how landing pages cluster the strip:
// editorial topics stay separate from geography (states, countries, regions)
// and from industry groupings (cinema).
export const SUBSECTION_GROUP_LABELS: Record<string, string> = {
  topics: "Topics",
  states: "States & Union Territories",
  countries: "Countries",
  regions: "Regions",
  cinema: "Cinema",
};

// India: which subsection slugs are states/UTs (everything else is a topic).
export const INDIA_STATE_SUBSLUGS = new Set([
  "andhra-pradesh", "arunachal-pradesh", "assam", "bihar", "chhattisgarh",
  "goa", "gujarat", "haryana", "himachal-pradesh", "jharkhand", "karnataka",
  "kerala", "madhya-pradesh", "maharashtra", "manipur", "meghalaya", "mizoram",
  "nagaland", "odisha", "punjab", "rajasthan", "sikkim", "tamil-nadu",
  "telangana", "tripura", "uttar-pradesh", "uttarakhand", "west-bengal",
  "delhi", "jammu-kashmir", "ladakh", "chandigarh", "puducherry",
  "lakshadweep", "andaman-nicobar-islands", "dadra-nagar-haveli-daman-diu",
]);

// World: regions, member countries and plain topics.
export const WORLD_REGION_SUBSLUGS = new Set([
  "southeast-asia", "south-asia", "east-asia", "europe", "middle-east",
  "africa", "north-america", "latin-america", "oceania", "asia-pacific",
]);

// Country subsection → its region subsection (parentSub in the stored doc).
// Powers region aggregation and the World landing page layout.
export const WORLD_REGION_OF: Record<string, string> = {
  "united-states": "north-america",
  canada: "north-america",
  "united-kingdom": "europe",
  france: "europe",
  germany: "europe",
  ukraine: "europe",
  russia: "europe",
  china: "east-asia",
  japan: "east-asia",
  "south-korea": "east-asia",
  "north-korea": "east-asia",
  singapore: "southeast-asia",
  australia: "oceania",
  pakistan: "south-asia",
  bangladesh: "south-asia",
  "sri-lanka": "south-asia",
  nepal: "south-asia",
  bhutan: "south-asia",
  maldives: "south-asia",
  afghanistan: "south-asia",
  israel: "middle-east",
  palestine: "middle-east",
  iran: "middle-east",
  uae: "middle-east",
  "saudi-arabia": "middle-east",
};

export const WORLD_COUNTRY_SUBSLUGS = new Set(Object.keys(WORLD_REGION_OF));

// Parent-child subsection relationships keyed section → child → parent.
// A parent subsection aggregates its children: South Cinema collects the four
// southern industries, Cricket collects the internationals and leagues.
export const PARENT_SUB: Record<string, Record<string, string>> = {
  world: WORLD_REGION_OF,
  entertainment: {
    "kannada-cinema": "south-cinema",
    "tamil-cinema": "south-cinema",
    "telugu-cinema": "south-cinema",
    "malayalam-cinema": "south-cinema",
  },
  sports: {
    "international-cricket": "cricket",
    ipl: "cricket",
    wpl: "cricket",
  },
  science: {
    isro: "space",
    nasa: "space",
    "space-missions": "space",
  },
  markets: {
    "gold-silver": "commodities",
    "crude-oil": "commodities",
  },
};

// The default `group` written onto a subsection doc at upsert time, unless a
// more specific assignment exists in SUBSECTION_GROUP_OVERRIDES.
export function defaultSubsectionGroup(sectionSlug: string, subSlug: string): string {
  if (sectionSlug === "india" && INDIA_STATE_SUBSLUGS.has(subSlug)) return "states";
  if (sectionSlug === "world") {
    if (WORLD_REGION_SUBSLUGS.has(subSlug)) return "regions";
    if (WORLD_COUNTRY_SUBSLUGS.has(subSlug)) return "countries";
  }
  if (sectionSlug === "entertainment" && subSlug.endsWith("-cinema")) return "cinema";
  return "topics";
}

// ── Geographic classification ──────────────────────────────────────────────
// Maps a legacy subsection slug to the stable location id it doubles as, so
// state/country pages aggregate both old subsection refs and new location
// tags. Location ids are defined in locations.ts — the maps here stay
// slug-keyed to avoid a dependency.
export const INDIA_STATE_LOCATION_IDS: Record<string, string> = {
  "andhra-pradesh": "in-andhra-pradesh",
  "arunachal-pradesh": "in-arunachal-pradesh",
  assam: "in-assam",
  bihar: "in-bihar",
  chhattisgarh: "in-chhattisgarh",
  goa: "in-goa",
  gujarat: "in-gujarat",
  haryana: "in-haryana",
  "himachal-pradesh": "in-himachal-pradesh",
  jharkhand: "in-jharkhand",
  karnataka: "in-karnataka",
  kerala: "in-kerala",
  "madhya-pradesh": "in-madhya-pradesh",
  maharashtra: "in-maharashtra",
  manipur: "in-manipur",
  meghalaya: "in-meghalaya",
  mizoram: "in-mizoram",
  nagaland: "in-nagaland",
  odisha: "in-odisha",
  punjab: "in-punjab",
  rajasthan: "in-rajasthan",
  sikkim: "in-sikkim",
  "tamil-nadu": "in-tamil-nadu",
  telangana: "in-telangana",
  tripura: "in-tripura",
  "uttar-pradesh": "in-uttar-pradesh",
  uttarakhand: "in-uttarakhand",
  "west-bengal": "in-west-bengal",
  delhi: "in-delhi",
  "jammu-kashmir": "in-jammu-and-kashmir",
  ladakh: "in-ladakh",
  chandigarh: "in-chandigarh",
  puducherry: "in-puducherry",
  lakshadweep: "in-lakshadweep",
  "andaman-nicobar-islands": "in-andaman-and-nicobar-islands",
  "dadra-nagar-haveli-daman-diu": "in-dadra-and-nagar-haveli-and-daman-and-diu",
};

// World country subsection slug → stable country location id.
export const WORLD_COUNTRY_LOCATION_IDS: Record<string, string> = {
  "united-states": "united-states",
  "united-kingdom": "united-kingdom",
  canada: "canada",
  australia: "australia",
  china: "china",
  russia: "russia",
  japan: "japan",
  pakistan: "pakistan",
  bangladesh: "bangladesh",
  "sri-lanka": "sri-lanka",
  nepal: "nepal",
  bhutan: "bhutan",
  maldives: "maldives",
  afghanistan: "afghanistan",
  israel: "israel",
  palestine: "palestine",
  iran: "iran",
  uae: "united-arab-emirates",
  "saudi-arabia": "saudi-arabia",
  france: "france",
  germany: "germany",
  ukraine: "ukraine",
  "south-korea": "south-korea",
  "north-korea": "north-korea",
  singapore: "singapore",
};

// Countries that make up each region location id — used when a region-level
// article must surface on member country pages is out of scope; regions
// aggregate only through parentSub children (country subsections).
export const REGION_LOCATION_IDS: Record<string, string> = {
  "south-asia": "south-asia",
  "east-asia": "east-asia",
  "southeast-asia": "southeast-asia",
  europe: "europe",
  "middle-east": "middle-east",
  africa: "africa",
  "north-america": "north-america",
  "latin-america": "latin-america",
  oceania: "oceania",
};

// ── Discovery pages ────────────────────────────────────────────────────────
// Non-desk destinations that aggregate existing articles by type, flags,
// engagement and recency — never by duplicating stories.
export type DiscoveryKind =
  | "latest"
  | "trending"
  | "most-read"
  | "explainers"
  | "fact-check"
  | "data-stories"
  | "polls"
  | "briefing"
  | "live"
  | "deep-dives";

export const DISCOVERY_PAGES: Record<
  DiscoveryKind,
  { slug: string; title: string; description: string }
> = {
  latest: {
    slug: "latest",
    title: "Latest News",
    description: "The newest published stories across every desk.",
  },
  trending: {
    slug: "trending",
    title: "Trending",
    description: "What readers are opening right now — measured by real views and reads.",
  },
  "most-read": {
    slug: "most-read",
    title: "Most Read",
    description: "The most-opened stories on Good Morning Indian.",
  },
  explainers: {
    slug: "explainers",
    title: "Explainers",
    description: "The background and context behind the headlines.",
  },
  "fact-check": {
    slug: "fact-check",
    title: "Fact Check",
    description: "Claims checked against the evidence.",
  },
  "data-stories": {
    slug: "data-stories",
    title: "Data Stories",
    description: "Stories built on the numbers.",
  },
  polls: {
    slug: "polls",
    title: "Reader Polls",
    description: "What readers told us — and the stories built on your votes.",
  },
  briefing: {
    slug: "briefing",
    title: "Morning Briefing",
    description: "The day's essential read, refreshed every morning.",
  },
  live: {
    slug: "live",
    title: "Live Updates",
    description: "Breaking stories and live blogs, updated as they happen.",
  },
  "deep-dives": {
    slug: "deep-dives",
    title: "Deep-dive Reports",
    description: "Long-form investigations and research reports for Premium Plus members.",
  },
};

export const DISCOVERY_KINDS = Object.keys(DISCOVERY_PAGES) as DiscoveryKind[];
export const isDiscoveryKind = (value: unknown): value is DiscoveryKind =>
  DISCOVERY_KINDS.includes(value as DiscoveryKind);

// ── Classification validation ──────────────────────────────────────────────
// Limits keep the payloads honest; the server enforces them again in
// prepareArticle, the editor enforces them client-side.
export const MAX_RELATED_SECTIONS = 6;
export const MAX_RELATED_SUBSECTIONS = 10;
export const MAX_TOPICS = 10;
export const MAX_LOCATIONS = 8;

export type ClassificationInput = {
  section: string;
  subsection?: string;
  relatedSections?: string[];
  relatedSubsections?: { section: string; slug: string }[];
  articleType?: string;
  topics?: string[];
  sponsored?: boolean;
};

// Validates the shape of a classification before the server resolves ids.
// `childrenOf` maps section slug → its active subsection slugs. Returns a
// list of human-readable problems; empty means valid.
export function validateClassification(
  input: ClassificationInput,
  childrenOf: (sectionSlug: string) => string[],
): string[] {
  const problems: string[] = [];
  const section = String(input.section ?? "").trim();
  const subsection = String(input.subsection ?? "").trim();
  const relatedSections = [...new Set((input.relatedSections ?? []).map((s) => String(s).trim()).filter(Boolean))];
  const relatedSubs = input.relatedSubsections ?? [];

  if (subsection && !childrenOf(section).includes(subsection)) {
    problems.push("The primary subsection doesn't belong to the primary section.");
  }
  if (relatedSections.includes(section)) {
    problems.push("The primary section can't also be a related section.");
  }
  if (relatedSections.length > MAX_RELATED_SECTIONS) {
    problems.push(`Pick at most ${MAX_RELATED_SECTIONS} related sections.`);
  }
  if (relatedSubs.length > MAX_RELATED_SUBSECTIONS) {
    problems.push(`Pick at most ${MAX_RELATED_SUBSECTIONS} related subsections.`);
  }
  const seenSubs = new Set<string>();
  for (const sub of relatedSubs) {
    const key = `${sub.section}/${sub.slug}`;
    if (!relatedSections.includes(sub.section)) {
      problems.push(`Related subsection "${sub.slug}" needs its section "${sub.section}" selected as related.`);
    } else if (!childrenOf(sub.section).includes(sub.slug)) {
      problems.push(`Related subsection "${sub.slug}" doesn't belong to "${sub.section}".`);
    } else if (key === `${section}/${subsection}`) {
      problems.push("The primary subsection can't also be a related subsection.");
    } else if (seenSubs.has(key)) {
      problems.push(`Duplicate related subsection "${sub.slug}".`);
    }
    seenSubs.add(key);
    if (problems.length > 8) break;
  }
  if (input.articleType && !isArticleType(input.articleType)) {
    problems.push("Choose a valid article type.");
  }
  return problems;
}
