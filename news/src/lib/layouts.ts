// Editorial layout system — layout registry, per-section defaults, the
// article-count fallback table and validation for admin-submitted configs.
// Kept free of database imports so the admin client bundle can use it too.
import type { Sport } from "./sports/types";
import { SPORTS_SUBSECTIONS } from "./sports/sections.ts";

const SPORTS_SLUGS = SPORTS_SUBSECTIONS.map((item) => item.slug);

export type LayoutType =
  | "lead-story" // A — big feature left, two stacked right
  | "balanced-editorial" // B — feature left, 2x2 grid right
  | "three-column" // C — rows of three standard cards
  | "four-column" // D — rows of four standard cards
  | "featured-headlines" // E — feature left, headline list right
  | "horizontal-feed" // F — thumbnail rows, paginated feed
  | "visual-mosaic" // G — image-led mosaic
  | "magazine" // H — two equal large editorial cards
  | "opinion-columns" // I — columnist cards in a row
  | "premium-collection" // J — dark band of premium/longform cards
  | "market-pulse" // K — live financial dashboard for market pages
  | "adaptive"; // Automatically selects a layout based on article count.

// Which card family a layout renders. Drives the small-count fallbacks so
// specialised cards (opinion, visual, premium) survive downsizing.
export type CardKind = "standard" | "visual" | "opinion" | "premium";

export type LayoutMeta = {
  name: string;
  // Articles the arrangement was drawn for; extras flow into a standard
  // grid tail, shortfalls trigger the count-based fallback table.
  ideal: number;
  kind: CardKind;
  blurb: string;
};

export type PageLayoutSlug = "home" | "latest";

export type StructureType = "single" | "tabbed" | "stacked";

export const MARKET_GROUPS = [
  "indian_indices",
  "global_markets",
  "commodities",
  "forex",
  "crypto",
  "sectors",
  "movers",
] as const;
export type MarketGroupKey = (typeof MARKET_GROUPS)[number];

export type MarketConfig = {
  groups?: MarketGroupKey[];
  defaultTab?: string;
  showLiveBadge?: boolean;
  showDaysRange?: boolean;
  showVolume?: boolean;
  compactSidebarLists?: boolean;
};

export function defaultMarketConfig(): MarketConfig {
  return {
    groups: [...MARKET_GROUPS],
    defaultTab: "overview",
    showLiveBadge: true,
    showDaysRange: true,
    showVolume: true,
    compactSidebarLists: true,
  };
}

const HOME_BLOCKS: Array<{
  id: HomepageBlockType;
  title: string;
  source: ArticleSource;
  count: number;
  layout: LayoutType;
}> = [
  { id: "main-hero", title: "Main Hero", source: "featured", count: 1, layout: "adaptive" },
  { id: "latest-news", title: "World in Brief", source: "latest", count: 4, layout: "adaptive" },
  { id: "more-top-stories", title: "More Top Stories", source: "featured", count: 4, layout: "adaptive" },
  { id: "following", title: "From Your Following", source: "latest", count: 5, layout: "adaptive" },
  { id: "across-desks", title: "Across the Desks", source: "latest", count: 5, layout: "adaptive" },
  { id: "news-this-week", title: "News This Week", source: "latest", count: 4, layout: "adaptive" },
  { id: "desk-collections", title: "Desk Collections", source: "latest", count: 5, layout: "adaptive" },
  { id: "most-read", title: "Most Read", source: "most-read", count: 5, layout: "adaptive" },
  { id: "markets", title: "Markets", source: "latest", count: 0, layout: "adaptive" },
  { id: "morning-briefing", title: "Morning Briefing", source: "latest", count: 0, layout: "adaptive" },
  { id: "web-stories", title: "Web Stories", source: "latest", count: 6, layout: "adaptive" },
];

export function defaultPageConfig(page: PageLayoutSlug): SectionLayoutConfig {
  if (page === "latest") {
    return {
      sectionSlug: "page:latest",
      blocks: [{
        id: "latest-feed",
        title: "Latest News",
        layout: "horizontal-feed",
        source: "all",
        articleCount: 10,
        pageSize: 10,
        paginationEnabled: true,
        showAuthor: false,
        displayOrder: 1,
        enabled: true,
      }],
      collections: { enabled: false, layout: "three-column", articleCount: 3, max: 1, displayOrder: 2 },
    };
  }
  return {
    sectionSlug: "page:home",
    blocks: HOME_BLOCKS.map((item, index) => ({
      id: item.id,
      title: item.title,
      homepageBlockType: item.id,
      layout: item.layout,
      source: item.source,
      articleCount: item.count,
      displayOrder: index + 1,
      enabled: true,
      ...(item.id === "following" || item.id === "most-read"
        ? { excludePreviouslyDisplayedArticles: false }
        : {}),
      ...(item.id === "following"
        ? { followingPresentation: "featured-compact-list" as const }
        : {}),
      ...(item.id === "web-stories"
        ? { webStoriesSort: "latest" as const, webStoriesLayout: "carousel" as const }
        : {}),
    })),
    collections: { enabled: false, layout: "three-column", articleCount: 3, max: 1, displayOrder: 99 },
  };
}

export const LAYOUTS: Record<LayoutType, LayoutMeta> = {
  "lead-story": { name: "Lead story", ideal: 3, kind: "standard", blurb: "One large feature, two stories stacked beside it." },
  "balanced-editorial": { name: "Balanced editorial", ideal: 5, kind: "standard", blurb: "One large feature beside a 2×2 grid." },
  "three-column": { name: "Three column grid", ideal: 3, kind: "standard", blurb: "Rows of three equal cards." },
  "four-column": { name: "Four column grid", ideal: 4, kind: "standard", blurb: "Rows of four compact cards." },
  "featured-headlines": { name: "Featured with headlines", ideal: 5, kind: "standard", blurb: "One feature beside a divided headline list." },
  "horizontal-feed": { name: "Horizontal news feed", ideal: 6, kind: "standard", blurb: "Thumbnail rows for latest and archive feeds." },
  "visual-mosaic": { name: "Visual mosaic", ideal: 4, kind: "visual", blurb: "Image-led arrangement for visual stories." },
  magazine: { name: "Magazine", ideal: 2, kind: "standard", blurb: "Two equal large editorial stories." },
  "opinion-columns": { name: "Opinion columns", ideal: 3, kind: "opinion", blurb: "Columnists in a row with author credit." },
  "premium-collection": { name: "Premium collection", ideal: 3, kind: "premium", blurb: "Dark band for premium and longform pieces." },
  "market-pulse": { name: "Market pulse / dashboard", ideal: 1, kind: "standard", blurb: "Live indices, commodities, currencies and market movers." },
  adaptive: { name: "Adaptive layout", ideal: 1, kind: "standard", blurb: "Adapts the story arrangement to the available article count." },
};

export const LAYOUT_TYPES = Object.keys(LAYOUTS) as LayoutType[];

export type ArticleSource =
  | "featured" // editors' picks, pinned/breaking first then latest
  | "latest" // newest first, minus stories already shown
  | "subsection" // stories filed under block.subsectionSlug
  | "most-read" // highest read counts inside an optional day range
  | "premium" // stories flagged premium/exclusive on the document
  | "manual" // only the hand-picked slugs on the block
  | "all"; // the whole published archive — the paginated feed block

export const ARTICLE_SOURCES: ArticleSource[] = [
  "featured",
  "latest",
  "subsection",
  "most-read",
  "premium",
  "manual",
  "all",
];

export type BlockSort = "newest" | "oldest" | "most-read";
export const BLOCK_SORTS: BlockSort[] = ["newest", "oldest", "most-read"];

export const DESK_COLLECTION_SLUGS = ["world", "business", "economy", "technology", "culture", "science"] as const;

export type HomepageBlockType =
  | "main-hero"
  | "latest-news"
  | "more-top-stories"
  | "following"
  | "across-desks"
  | "news-this-week"
  | "desk-collections"
  | "most-read"
  | "markets"
  | "morning-briefing"
  | "web-stories";

export type ImageAspectRatio = "auto" | "16/9" | "4/3" | "1/1" | "3/2";
export type SectionBackground = "default" | "surface" | "muted" | "crimson" | "dark";
export type SectionSpacing = "compact" | "normal" | "relaxed";
export type DeviceVisibility = "all" | "desktop" | "tablet" | "mobile";
export const SPORTS_WIDGET_TYPES = [
  "live-score-ticker",
  "match-centre",
  "cricket-scorecard",
  "football-match-centre",
  "upcoming-fixtures",
  "recent-results",
  "league-standings",
  "cricket-statistics",
  "football-statistics",
  "head-to-head",
  "fan-predictions",
  "favourite-teams",
  "player-rankings",
] as const;
export type SportsWidgetType = (typeof SPORTS_WIDGET_TYPES)[number];
export type SportsLayout = "compact" | "expanded";
export const ANIMATION_TYPES = ["none", "fade-in", "fade-up", "staggered"] as const;
export type AnimationType = (typeof ANIMATION_TYPES)[number];
export const DEFAULT_ANIMATION_DURATION = 600;
export const DEFAULT_STAGGER_DELAY = 80;

export type LayoutBlock = {
  id: string;
  title: string;
  layout: LayoutType;
  structureType?: StructureType;
  subsections?: LayoutBlock[];
  marketConfig?: MarketConfig;
  source: ArticleSource;
  // Required when source is "subsection"; must be a child of the section.
  subsectionSlug?: string;
  articleCount: number;
  // Hand-picked article slugs; shown first for "featured"/"manual" blocks.
  selectedArticles?: string[];
  deskCollectionSlugs?: string[];
  sort?: BlockSort;
  // Optional window for "most-read" blocks; unset means all time.
  timeRangeDays?: number;
  // Adaptive resolution and presentation controls. Missing values retain
  // the legacy rendering defaults.
  adaptiveFallback?: boolean;
  minArticleCount?: number;
  hideEmptyBlocks?: boolean;
  excludePreviouslyDisplayedArticles?: boolean;
  imageAspectRatio?: ImageAspectRatio;
  showDescription?: boolean;
  descriptionLineClamp?: number;
  showAuthor?: boolean;
  showReadingTime?: boolean;
  sectionBackground?: SectionBackground;
  sectionSpacing?: SectionSpacing;
  deviceVisibility?: DeviceVisibility;
  paginationEnabled?: boolean;
  pageSize?: number;
  // Homepage-only block renderer; specialized modules are not article grids.
  homepageBlockType?: HomepageBlockType;
  followingPresentation?: "featured-compact-list" | "legacy";
  followingFeatured?: boolean;
  followingFilters?: boolean;
  followingReasons?: boolean;
  sportsWidgetType?: SportsWidgetType;
  sport?: Sport;
  competitionId?: string;
  teamIds?: string[];
  maximumMatches?: number;
  refreshIntervalSeconds?: number;
  sportsLayout?: SportsLayout;
  webStoriesSort?: "featured" | "latest";
  webStoriesDeskSlugs?: string[];
  webStoriesLayout?: "carousel" | "grid";
  animationEnabled?: boolean;
  animationType?: AnimationType;
  animationDuration?: number;
  staggerDelay?: number;
  displayOrder: number;
  enabled: boolean;
};

export function defaultAnimationType(blockType?: HomepageBlockType): AnimationType {
  if (blockType === "main-hero") return "none";
  if (
    blockType === "following" ||
    blockType === "across-desks" ||
    blockType === "news-this-week" ||
    blockType === "desk-collections"
  ) {
    return "staggered";
  }
  return "fade-up";
}

export function blockAnimation(block: Pick<
  LayoutBlock,
  "homepageBlockType" | "animationEnabled" | "animationType" | "animationDuration" | "staggerDelay"
>) {
  const isLeadHero = block.homepageBlockType === "main-hero";
  const type = isLeadHero ? "none" : block.animationType ?? defaultAnimationType(block.homepageBlockType);
  return {
    enabled: isLeadHero ? false : block.animationEnabled ?? true,
    type,
    duration: block.animationDuration ?? DEFAULT_ANIMATION_DURATION,
    staggerDelay: block.staggerDelay ?? DEFAULT_STAGGER_DELAY,
  };
}

// Auto-generated subsection collections: the featured subsections of a
// section each get a block rendered at `displayOrder` among the blocks.
export type CollectionsConfig = {
  enabled: boolean;
  layout: LayoutType;
  articleCount: number;
  // Cap on how many subsection collections a section page shows.
  max: number;
  displayOrder: number;
};

export type SectionLayoutConfig = {
  sectionSlug: string;
  subsectionSlug?: string;
  blocks: LayoutBlock[];
  collections: CollectionsConfig;
  sportsExplore?: SportsExploreConfig;
  heroBanner?: string;
};

export type SportsExploreConfig = {
  visible: boolean;
  initiallyVisible: number;
  order: string[];
  backgroundImages: Record<string, string>;
  cardHeight: number;
  columns: 2 | 3;
  showAllButton: boolean;
};

const DEFAULT_SPORTS_EXPLORE: SportsExploreConfig = {
  visible: true,
  initiallyVisible: 9,
  order: SPORTS_SLUGS,
  backgroundImages: {},
  cardHeight: 190,
  columns: 3,
  showAllButton: true,
};

// Default layout triple per section (top stories / latest / collections).
const SECTION_DEFAULTS: Record<string, { top: LayoutType; latest: LayoutType; collections: LayoutType }> = {
  india: { top: "balanced-editorial", latest: "horizontal-feed", collections: "three-column" },
  world: { top: "balanced-editorial", latest: "horizontal-feed", collections: "three-column" },
  politics: { top: "featured-headlines", latest: "horizontal-feed", collections: "three-column" },
  business: { top: "lead-story", latest: "three-column", collections: "four-column" },
  markets: { top: "featured-headlines", latest: "horizontal-feed", collections: "four-column" },
  technology: { top: "balanced-editorial", latest: "three-column", collections: "four-column" },
  science: { top: "lead-story", latest: "three-column", collections: "magazine" },
  sports: { top: "balanced-editorial", latest: "horizontal-feed", collections: "four-column" },
  entertainment: { top: "visual-mosaic", latest: "four-column", collections: "three-column" },
  culture: { top: "magazine", latest: "three-column", collections: "visual-mosaic" },
  lifestyle: { top: "visual-mosaic", latest: "four-column", collections: "three-column" },
  health: { top: "lead-story", latest: "horizontal-feed", collections: "three-column" },
  education: { top: "featured-headlines", latest: "horizontal-feed", collections: "three-column" },
  environment: { top: "lead-story", latest: "three-column", collections: "magazine" },
  travel: { top: "visual-mosaic", latest: "four-column", collections: "magazine" },
  automobile: { top: "balanced-editorial", latest: "four-column", collections: "three-column" },
  gaming: { top: "visual-mosaic", latest: "four-column", collections: "three-column" },
  opinion: { top: "opinion-columns", latest: "horizontal-feed", collections: "opinion-columns" },
  "in-pictures": { top: "visual-mosaic", latest: "visual-mosaic", collections: "magazine" },
  longform: { top: "magazine", latest: "premium-collection", collections: "three-column" },
  economy: { top: "featured-headlines", latest: "horizontal-feed", collections: "three-column" },
};

const GENERIC_DEFAULT = { top: "lead-story", latest: "horizontal-feed", collections: "three-column" as LayoutType };

// Latest-blocks get a slightly bigger count when the layout eats rows.
const LATEST_COUNT: Partial<Record<LayoutType, number>> = {
  "three-column": 6,
  "four-column": 8,
  "horizontal-feed": 6,
  "visual-mosaic": 8,
  "premium-collection": 3,
  magazine: 2,
};

export const FEED_PAGE_SIZE = 12;
const COLLECTION_MAX = 4;

let blockSeq = 0;
const blockId = () => `b${Date.now().toString(36)}${(blockSeq += 1).toString(36)}`;

// The stock page program for a section: top stories, latest, auto
// collections of featured subsections, then the paginated archive feed.
export function defaultSectionConfig(sectionSlug: string, sectionName?: string): SectionLayoutConfig {
  const pick = SECTION_DEFAULTS[sectionSlug] ?? GENERIC_DEFAULT;
  if (sectionSlug === "markets") {
    return {
      sectionSlug,
      blocks: [
        {
          id: "market-pulse",
          title: "Market Pulse Dashboard",
          layout: "market-pulse",
          source: "latest",
          articleCount: 0,
          displayOrder: 1,
          enabled: true,
          hideEmptyBlocks: false,
          marketConfig: defaultMarketConfig(),
        },
        {
          id: "market-insights",
          title: "Market Insights",
          layout: "three-column",
          source: "featured",
          articleCount: 3,
          displayOrder: 2,
          enabled: true,
        },
        {
          id: "market-news",
          title: "Latest Market News",
          layout: "horizontal-feed",
          source: "all",
          articleCount: FEED_PAGE_SIZE,
          pageSize: FEED_PAGE_SIZE,
          paginationEnabled: true,
          displayOrder: 3,
          enabled: true,
        },
      ],
      collections: {
        enabled: false,
        layout: "three-column",
        articleCount: 3,
        max: 1,
        displayOrder: 4,
      },
    };
  }
  const sports = sectionSlug === "sports";
  if (sports) {
    const defaultBlocks: LayoutBlock[] = [
      {
        id: "top-stories",
        title: "Top Stories",
        layout: pick.top,
        source: "featured",
        articleCount: LAYOUTS[pick.top].ideal,
        sort: "newest",
        displayOrder: 1,
        enabled: true,
      },
      {
        id: "latest-news",
        title: "Latest News",
        layout: pick.latest,
        source: "latest",
        articleCount: LATEST_COUNT[pick.latest] ?? LAYOUTS[pick.latest].ideal,
        sort: "newest",
        displayOrder: 2,
        enabled: true,
      },
      {
        id: "most-read",
        title: "Most Read",
        layout: "three-column",
        source: "most-read",
        articleCount: 3,
        sort: "most-read",
        displayOrder: 3,
        enabled: true,
      },
      {
        id: "all-articles",
        title: `All ${sectionName ?? "Section"} News`,
        layout: "horizontal-feed",
        source: "all",
        articleCount: 10,
        pageSize: 10,
        paginationEnabled: true,
        sort: "newest",
        displayOrder: 4,
        enabled: true,
      },
    ];
    return {
      sectionSlug,
      blocks: defaultBlocks,
      collections: {
        enabled: true,
        layout: pick.collections,
        articleCount: LAYOUTS[pick.collections].ideal,
        max: COLLECTION_MAX,
        displayOrder: 5,
      },
      sportsExplore: structuredClone(DEFAULT_SPORTS_EXPLORE),
    };
  }
  return {
    sectionSlug,
    blocks: [
      {
        id: "top-stories",
        title: "Top Stories",
        layout: pick.top,
        source: "featured",
        articleCount: LAYOUTS[pick.top].ideal,
        sort: "newest",
        displayOrder: 1,
        enabled: true,
      },
      {
        id: "latest-news",
        title: "Latest News",
        layout: pick.latest,
        source: "latest",
        articleCount: LATEST_COUNT[pick.latest] ?? LAYOUTS[pick.latest].ideal,
        sort: "newest",
        displayOrder: 2,
        enabled: true,
      },
      {
        id: "all-articles",
        title: `All ${sectionName ?? "Section"} News`,
        layout: "horizontal-feed",
        source: "all",
        articleCount: FEED_PAGE_SIZE,
        sort: "newest",
        displayOrder: 4,
        enabled: true,
      },
    ],
    collections: {
      enabled: true,
      layout: pick.collections,
      articleCount: LAYOUTS[pick.collections].ideal,
      max: COLLECTION_MAX,
      displayOrder: 3,
    },
  };
}

export function ensureSportsEditorialBlocks(
  config: SectionLayoutConfig,
  sectionName: string,
): SectionLayoutConfig {
  if (config.sectionSlug !== "sports") return config;
  const defaults = defaultSectionConfig("sports", sectionName);
  const blocks = [...config.blocks];
  for (const required of defaults.blocks) {
    if (blocks.some((block) => block.source === required.source)) continue;
    const displayOrder = Math.max(0, ...blocks.map((block) => block.displayOrder)) + 1;
    blocks.push({ ...required, displayOrder });
  }
  return { ...config, blocks };
}

// ── Article-count fallback ────────────────────────────────────────────────
// The configured layout only renders when it can be filled believably;
// smaller counts degrade to a simpler arrangement that keeps the layout's
// card family. Internal ids are rendered by the same switch as the public
// layouts — "single" shows one big card, "row" shows n cards of the kind.

export type EffectiveLayout =
  | { id: Exclude<LayoutType, "adaptive"> }
  | { id: "single" | "row"; kind: CardKind };

const STANDARD_FALLBACK: Record<number, Exclude<LayoutType, "adaptive">> = {
  3: "three-column",
  4: "four-column",
  5: "balanced-editorial",
};

export function resolveLayout(
  configured: LayoutType,
  count: number,
  adaptiveFallback = false,
): EffectiveLayout | null {
  if (configured === "market-pulse") return { id: "market-pulse" };
  if (count <= 0) return null;
  if (configured === "adaptive" || adaptiveFallback) {
    if (count === 1) return { id: "horizontal-feed" };
    if (count === 2) return { id: "magazine" };
    if (count === 3) return { id: "lead-story" };
    if (count === 4) return { id: "four-column" };
    if (count === 5) return { id: "balanced-editorial" };
    return { id: "three-column" };
  }
  const meta = LAYOUTS[configured];
  const kind = meta.kind;

  if (count === 1) return { id: "single", kind };
  if (count === 2) return kind === "standard" ? { id: "magazine" } : { id: "row", kind };

  // Grids, feeds, opinion and premium rows all cope with any count.
  if (count >= meta.ideal) return { id: configured };

  // Short of the ideal: degrade inside the same card family.
  if (kind !== "standard") return { id: "row", kind };
  return { id: STANDARD_FALLBACK[count] ?? "horizontal-feed" };
}

// ── Admin input validation ────────────────────────────────────────────────

const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;

export function sanitizeBlock(
  input: unknown,
  validSubSlugs: string[],
  depth = 0,
): LayoutBlock | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  const enumValue = <T extends string>(value: unknown, values: readonly T[]): T | undefined =>
    values.includes(value as T) ? (value as T) : undefined;
  const layout = String(raw.layout ?? "") as LayoutType;
  const source = String(raw.source ?? "") as ArticleSource;
  if (!LAYOUT_TYPES.includes(layout) || !ARTICLE_SOURCES.includes(source)) return null;

  const structureType = enumValue(raw.structureType, ["single", "tabbed", "stacked"]) ?? "single";
  let subsections: LayoutBlock[] | undefined;
  if (Array.isArray(raw.subsections) && raw.subsections.length > 0 && depth < 1) {
    const children = raw.subsections.slice(0, 12).map((child) =>
      sanitizeBlock(child, validSubSlugs, depth + 1),
    );
    if (children.some((child) => child === null)) return null;
    subsections = children.filter((child): child is LayoutBlock => child !== null);
  }
  const rawMarket = raw.marketConfig && typeof raw.marketConfig === "object"
    ? raw.marketConfig as Record<string, unknown>
    : null;
  const marketConfig: MarketConfig | undefined = rawMarket
    ? {
        groups: Array.isArray(rawMarket.groups)
          ? [...new Set(rawMarket.groups.filter(
              (group): group is MarketGroupKey =>
                typeof group === "string" && MARKET_GROUPS.includes(group as MarketGroupKey),
            ))]
          : undefined,
        defaultTab:
          typeof rawMarket.defaultTab === "string" &&
          ["overview", ...MARKET_GROUPS, "news"].includes(rawMarket.defaultTab)
            ? rawMarket.defaultTab
            : "overview",
        ...(typeof rawMarket.showLiveBadge === "boolean"
          ? { showLiveBadge: rawMarket.showLiveBadge }
          : {}),
        ...(typeof rawMarket.showDaysRange === "boolean"
          ? { showDaysRange: rawMarket.showDaysRange }
          : {}),
        ...(typeof rawMarket.showVolume === "boolean" ? { showVolume: rawMarket.showVolume } : {}),
        ...(typeof rawMarket.compactSidebarLists === "boolean"
          ? { compactSidebarLists: rawMarket.compactSidebarLists }
          : {}),
      }
    : layout === "market-pulse"
      ? defaultMarketConfig()
      : undefined;

  const subsectionSlug = raw.subsectionSlug ? String(raw.subsectionSlug) : undefined;
  if (source === "subsection" && (!subsectionSlug || !validSubSlugs.includes(subsectionSlug))) {
    return null;
  }
  const homepageBlockType = enumValue(raw.homepageBlockType, HOME_BLOCKS.map(({ id }) => id));
  const parsedCount = Math.floor(Number(raw.articleCount));
  const articleCount = Math.min(
    Math.max(
      Number.isFinite(parsedCount) ? parsedCount : 0,
      layout === "market-pulse" || homepageBlockType === "markets" || homepageBlockType === "morning-briefing" ? 0 : 1,
    ),
    24,
  );
  const sort = BLOCK_SORTS.includes(raw.sort as BlockSort) ? (raw.sort as BlockSort) : "newest";
  const timeRangeDays =
    typeof raw.timeRangeDays === "number" && raw.timeRangeDays > 0 && raw.timeRangeDays <= 365
      ? Math.floor(raw.timeRangeDays)
      : undefined;
  const imageAspectRatio = enumValue(raw.imageAspectRatio, ["auto", "16/9", "4/3", "1/1", "3/2"]);
  const sectionBackground = enumValue(raw.sectionBackground, ["default", "surface", "muted", "crimson", "dark"]);
  const sectionSpacing = enumValue(raw.sectionSpacing, ["compact", "normal", "relaxed"]);
  const deviceVisibility = enumValue(raw.deviceVisibility, ["all", "desktop", "tablet", "mobile"]);
  const followingPresentation = enumValue(raw.followingPresentation, ["featured-compact-list", "legacy"]);
  const sportsWidgetType = enumValue(raw.sportsWidgetType, SPORTS_WIDGET_TYPES);
  const sport = enumValue(raw.sport, ["cricket", "football", "tennis", "formula-1", "badminton", "kabaddi"]);
  const maximumMatches =
    typeof raw.maximumMatches === "number" && raw.maximumMatches >= 1 && raw.maximumMatches <= 50
      ? Math.floor(raw.maximumMatches)
      : undefined;
  const refreshIntervalSeconds =
    typeof raw.refreshIntervalSeconds === "number" && raw.refreshIntervalSeconds >= 15 && raw.refreshIntervalSeconds <= 3600
      ? Math.floor(raw.refreshIntervalSeconds)
      : undefined;
  const sportsLayout = enumValue(raw.sportsLayout, ["compact", "expanded"]);
  const webStoriesSort = enumValue(raw.webStoriesSort, ["featured", "latest"]);
  const webStoriesLayout = enumValue(raw.webStoriesLayout, ["carousel", "grid"]);
  const webStoriesDeskSlugs = Array.isArray(raw.webStoriesDeskSlugs)
    ? [...new Set(raw.webStoriesDeskSlugs
        .filter((slug): slug is string => typeof slug === "string" && SLUG.test(slug))
        .slice(0, 20))]
    : undefined;
  const deskCollectionSlugs = Array.isArray(raw.deskCollectionSlugs)
    ? [...new Set(raw.deskCollectionSlugs
        .filter((slug): slug is string =>
          typeof slug === "string" && SLUG.test(slug))
        .slice(0, 1))]
    : undefined;
  const animationType = enumValue(raw.animationType, ANIMATION_TYPES);
  const animationDuration =
    typeof raw.animationDuration === "number" && raw.animationDuration >= 100 && raw.animationDuration <= 2000
      ? Math.floor(raw.animationDuration)
      : undefined;
  const staggerDelay =
    typeof raw.staggerDelay === "number" && raw.staggerDelay >= 0 && raw.staggerDelay <= 500
      ? Math.floor(raw.staggerDelay)
      : undefined;
  const teamIds = Array.isArray(raw.teamIds)
    ? raw.teamIds.slice(0, 2).map((id) => typeof id === "string" ? id.trim().slice(0, 160) : "")
    : undefined;
  const descriptionLineClamp =
    typeof raw.descriptionLineClamp === "number" && raw.descriptionLineClamp >= 1 && raw.descriptionLineClamp <= 8
      ? Math.floor(raw.descriptionLineClamp)
      : undefined;
  const minArticleCount =
    typeof raw.minArticleCount === "number" && raw.minArticleCount >= 0 && raw.minArticleCount <= 24
      ? Math.floor(raw.minArticleCount)
      : undefined;
  const pageSize =
    typeof raw.pageSize === "number" && raw.pageSize >= 1 && raw.pageSize <= 50
      ? Math.floor(raw.pageSize)
      : undefined;

  return {
    id: typeof raw.id === "string" && raw.id ? raw.id.slice(0, 40) : blockId(),
    title: String(raw.title ?? "").trim().slice(0, 60) || LAYOUTS[layout].name,
    layout,
    structureType,
    ...(subsections?.length ? { subsections } : {}),
    ...(marketConfig ? { marketConfig } : {}),
    source,
    ...(subsectionSlug && validSubSlugs.includes(subsectionSlug) ? { subsectionSlug } : {}),
    articleCount,
    selectedArticles: (Array.isArray(raw.selectedArticles) ? raw.selectedArticles : [])
      .map((slug) => String(slug).trim().toLowerCase())
      .filter((slug) => SLUG.test(slug))
      .slice(0, 24),
    sort,
    ...(timeRangeDays ? { timeRangeDays } : {}),
    ...(typeof raw.adaptiveFallback === "boolean" ? { adaptiveFallback: raw.adaptiveFallback } : {}),
    ...(minArticleCount !== undefined ? { minArticleCount } : {}),
    ...(typeof raw.hideEmptyBlocks === "boolean" ? { hideEmptyBlocks: raw.hideEmptyBlocks } : {}),
    ...(typeof raw.excludePreviouslyDisplayedArticles === "boolean"
      ? { excludePreviouslyDisplayedArticles: raw.excludePreviouslyDisplayedArticles }
      : {}),
    ...(imageAspectRatio ? { imageAspectRatio } : {}),
    ...(typeof raw.showDescription === "boolean" ? { showDescription: raw.showDescription } : {}),
    ...(descriptionLineClamp !== undefined ? { descriptionLineClamp } : {}),
    ...(typeof raw.showAuthor === "boolean" ? { showAuthor: raw.showAuthor } : {}),
    ...(typeof raw.showReadingTime === "boolean" ? { showReadingTime: raw.showReadingTime } : {}),
    ...(sectionBackground ? { sectionBackground } : {}),
    ...(sectionSpacing ? { sectionSpacing } : {}),
    ...(deviceVisibility ? { deviceVisibility } : {}),
    ...(typeof raw.paginationEnabled === "boolean" ? { paginationEnabled: raw.paginationEnabled } : {}),
    ...(pageSize !== undefined ? { pageSize } : {}),
    ...(homepageBlockType ? { homepageBlockType } : {}),
    ...(followingPresentation ? { followingPresentation } : {}),
    ...(typeof raw.followingFeatured === "boolean" ? { followingFeatured: raw.followingFeatured } : {}),
    ...(typeof raw.followingFilters === "boolean" ? { followingFilters: raw.followingFilters } : {}),
    ...(typeof raw.followingReasons === "boolean" ? { followingReasons: raw.followingReasons } : {}),
    ...(sportsWidgetType ? { sportsWidgetType } : {}),
    ...(sport ? { sport } : {}),
    ...(typeof raw.competitionId === "string" && raw.competitionId.trim()
      ? { competitionId: raw.competitionId.trim().slice(0, 100) }
      : {}),
    ...(teamIds?.some(Boolean) ? { teamIds } : {}),
    ...(maximumMatches !== undefined ? { maximumMatches } : {}),
    ...(refreshIntervalSeconds !== undefined ? { refreshIntervalSeconds } : {}),
    ...(sportsLayout ? { sportsLayout } : {}),
    ...(webStoriesSort ? { webStoriesSort } : {}),
    ...(webStoriesDeskSlugs ? { webStoriesDeskSlugs } : {}),
    ...(deskCollectionSlugs?.length ? { deskCollectionSlugs } : {}),
    ...(webStoriesLayout ? { webStoriesLayout } : {}),
    ...(typeof raw.animationEnabled === "boolean" ? { animationEnabled: raw.animationEnabled } : {}),
    ...(animationType ? { animationType } : {}),
    ...(animationDuration !== undefined ? { animationDuration } : {}),
    ...(staggerDelay !== undefined ? { staggerDelay } : {}),
    displayOrder: Math.min(Math.max(Math.floor(Number(raw.displayOrder)) || 0, 0), 99),
    enabled: raw.enabled !== false,
  };
}

// Validates a whole submitted config; returns an error string or the clean
// blocks. `validSubSlugs` are the section's real children — blocks pointing
// anywhere else are rejected rather than silently dropped.
export function sanitizeLayoutInput(
  input: unknown,
  validSubSlugs: string[],
): {
  blocks: LayoutBlock[];
  collections: CollectionsConfig;
  sportsExplore?: SportsExploreConfig;
  heroBanner?: string;
} | { error: string } {
  if (!input || typeof input !== "object") return { error: "Nothing to save." };
  const raw = input as {
    blocks?: unknown;
    collections?: unknown;
    sportsExplore?: unknown;
    heroBanner?: unknown;
  };
  const list = Array.isArray(raw.blocks) ? raw.blocks : [];
  const blocks: LayoutBlock[] = [];
  // A rejected block used to vanish silently — the editor would keep showing
  // it in the draft while the saved page never rendered it. Report the first
  // rejection so the admin knows what to fix instead of losing the block.
  let problem: string | null = null;
  list.forEach((item, index) => {
    const block = sanitizeBlock(item, validSubSlugs);
    if (block) {
      blocks.push(block);
    } else if (!problem) {
      const source = (item as Record<string, unknown> | null)?.source;
      problem =
        source === "subsection"
          ? `Block ${index + 1} needs a subsection — pick one or change its source.`
          : `Block ${index + 1} has an unknown layout or source.`;
    }
  });
  if (problem) return { error: problem };
  blocks.sort((a, b) => a.displayOrder - b.displayOrder);
  if (!blocks.length) return { error: "Add at least one content block." };

  const rawCollections = (raw.collections ?? {}) as Record<string, unknown>;
  const collections: CollectionsConfig = {
    enabled: rawCollections.enabled !== false,
    layout: LAYOUT_TYPES.includes(rawCollections.layout as LayoutType)
      ? (rawCollections.layout as LayoutType)
      : "three-column",
    articleCount: Math.min(Math.max(Math.floor(Number(rawCollections.articleCount)) || 3, 1), 12),
    max: Math.min(Math.max(Math.floor(Number(rawCollections.max)) || 3, 1), 8),
    displayOrder: Math.min(Math.max(Math.floor(Number(rawCollections.displayOrder)) || 3, 0), 99),
  };
  const safeImagePath = (value: unknown) => {
    if (typeof value !== "string") return undefined;
    const path = value.trim();
    return /^\/sports\/[a-z0-9-]+\.webp$/.test(path) ||
      /^\/api\/sports\/assets\/[a-z0-9-]{1,100}(?:\?v=\d+)?$/.test(path)
      ? path
      : undefined;
  };
  let sportsExplore: SportsExploreConfig | undefined;
  if (raw.sportsExplore && typeof raw.sportsExplore === "object") {
    const source = raw.sportsExplore as Record<string, unknown>;
    const requestedOrder = Array.isArray(source.order)
      ? source.order.filter(
          (slug): slug is string => typeof slug === "string" && SPORTS_SLUGS.includes(slug),
        )
      : [];
    const order = [...new Set(requestedOrder)];
    for (const slug of SPORTS_SLUGS) {
      if (!order.includes(slug)) order.push(slug);
    }
    const backgroundImages: Record<string, string> = {};
    if (source.backgroundImages && typeof source.backgroundImages === "object") {
      for (const [slug, value] of Object.entries(source.backgroundImages)) {
        if (!SPORTS_SLUGS.includes(slug)) continue;
        const path = safeImagePath(value);
        if (path) backgroundImages[slug] = path;
      }
    }
    sportsExplore = {
      visible: source.visible !== false,
      initiallyVisible: Math.min(Math.max(Math.floor(Number(source.initiallyVisible)) || 9, 1), 32),
      order,
      backgroundImages,
      cardHeight: Math.min(Math.max(Math.floor(Number(source.cardHeight)) || 190, 130), 260),
      columns: source.columns === 2 ? 2 : 3,
      showAllButton: source.showAllButton !== false,
    };
  }
  const heroBanner = safeImagePath(raw.heroBanner);
  return {
    blocks,
    collections,
    ...(sportsExplore ? { sportsExplore } : {}),
    ...(heroBanner ? { heroBanner } : {}),
  };
}
