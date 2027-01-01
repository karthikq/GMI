import { ObjectId } from "mongodb";
import amphtmlValidator from "amphtml-validator";
import { collections, connect } from "./db";
import {
  formatAmpValidationErrors,
  prepareStoryPreviewInput,
  renderAmpStory,
  safeStoryUrl,
  storySlugForInput,
} from "./webStoryAmp";
import { canPublishWebStory, type StoryStatus } from "./webStoryPermissions";
import { validateStoryTemplateSnapshot } from "./webStoryTemplates";
export { renderAmpStory, safeStoryUrl, storySlug, STORY_TEMPLATES, templateSlideHeadings } from "./webStoryAmp";
export { STORY_LAYOUTS, STORY_LAYOUT_OPTIONS, STORY_TEMPLATE_CATEGORIES, STORY_TEMPLATE_REGISTRY } from "./webStoryTemplates";
export { canPublishWebStory } from "./webStoryPermissions";
export type { StoryStatus } from "./webStoryPermissions";

export type StoryAnimation =
  | "fade-in"
  | "fly-in-left"
  | "fly-in-right"
  | "fly-in-top"
  | "fly-in-bottom"
  | "drop"
  | "twirl-in"
  | "whoosh-in-left"
  | "whoosh-in-right"
  | "zoom-in"
  | "pulse";

export type StoryFontFamily =
  | "Geist"
  | "Inter"
  | "Newsreader"
  | "Manrope"
  | "Bricolage Grotesque"
  | "Roboto"
  | "Playfair Display"
  | "Montserrat"
  | "DM Sans"
  | "Barlow Condensed"
  | "Barlow"
  | "Space Grotesk"
  | "IBM Plex Mono"
  | "Cormorant Garamond"
  | "Bebas Neue"
  | "Oswald"
  | "Lora"
  | "Libre Baskerville"
  | "Bodoni Moda"
  | "Noto Sans"
  | "Noto Serif"
  | "Noto Sans Devanagari"
  | "Noto Serif Devanagari"
  | "Noto Sans Tamil"
  | "Noto Sans Telugu"
  | "Noto Sans Kannada"
  | "Noto Sans Malayalam"
  | "Noto Sans Bengali"
  | "Noto Sans Gujarati"
  | "Noto Sans Gurmukhi"
  | "Noto Sans Oriya"
  | "Poppins"
  | "Arial"
  | "Georgia"
  | "sans-serif";

export type StoryElement = {
  id: string;
  type: "text" | "image" | "shape";
  placeholder?: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  text?: string;
  src?: string;
  alt?: string;
  attribution?: string;
  imagePositionX?: number;
  imagePositionY?: number;
  fit?: "cover" | "contain";
  opacity?: number;
  borderRadius?: number;
  rotation?: number;
  lineHeight?: number;
  letterSpacing?: number;
  padding?: number;
  shape?: "rectangle" | "circle" | "ellipse" | "line" | "triangle" | "diamond" | "arrow" | "star";
  fill?: string;
  fillOpacity?: number;
  borderColor?: string;
  borderWidth?: number;
  fontFamily?: StoryFontFamily;
  fontSize?: number;
  fontWeight?: "400" | "500" | "600" | "700" | "800";
  color?: string;
  align?: "left" | "center" | "right";
  backdropGradient?: "bottom" | "top";
  animation?: StoryAnimation;
  animationDelay?: number;
  animationDuration?: number;
};

export type StorySlide = {
  id: string;
  order: number;
  backdrop?: "bottom" | "top";
  background: {
    type: "image" | "video" | "color" | "gradient";
    src?: string;
    fit?: "cover" | "contain";
    positionX?: number;
    positionY?: number;
    poster?: string;
    color?: string;
    gradientStart?: string;
    gradientEnd?: string;
    alt?: string;
    attribution?: string;
    captions?: string;
  };
  elements: StoryElement[];
  duration: number;
  accessibility?: { label?: string; description?: string };
  relatedArticle?: string;
};

export type WebStory = {
  _id?: ObjectId;
  id: string;
  title: string;
  slug: string;
  description: string;
  authorId: string;
  authorName: string;
  deskId: string;
  deskSlug: string;
  subsectionId?: string;
  tags: string[];
  language: string;
  relatedArticleIds: string[];
  posters: { portrait: string; square: string; landscape: string };
  publisherLogo: string;
  slides: StorySlide[];
  templateSnapshot?: {
    id: string;
    version: number;
    configuration: Record<string, unknown>;
  };
  seo: { title: string; description: string };
  status: StoryStatus;
  featured: boolean;
  publishedAt?: Date;
  followNotifiedAt?: Date;
  modifiedAt: Date;
  createdAt: Date;
  createdBy: string;
  reviewedBy?: string;
  reviewComments: string[];
  ampValidation: { status: "not-run" | "valid" | "invalid"; errors: string[]; checkedAt?: Date };
  analytics: {
    views: number;
    slideViews: number;
    completions: number;
    relatedArticleClicks: number;
    slidesViewed: number;
  };
};

const ANIMATIONS = new Set<StoryAnimation>([
  "fade-in", "fly-in-left", "fly-in-right", "fly-in-top", "fly-in-bottom",
  "drop", "twirl-in", "whoosh-in-left", "whoosh-in-right", "zoom-in", "pulse",
]);
const SLUG = /^[a-z0-9][a-z0-9-]{0,119}$/;
const COLOR = /^#[0-9a-f]{3,8}$/i;
const FONT_FAMILIES = new Set<string>([
  "Inter", "Newsreader", "Manrope", "Bricolage Grotesque", "Roboto", "Playfair Display",
  "Montserrat", "DM Sans", "Barlow Condensed", "Barlow", "Space Grotesk", "IBM Plex Mono",
  "Cormorant Garamond", "Bebas Neue", "Oswald", "Lora", "Libre Baskerville", "Bodoni Moda",
  "Noto Sans", "Noto Serif", "Noto Sans Devanagari", "Noto Serif Devanagari", "Noto Sans Tamil",
  "Noto Sans Telugu", "Noto Sans Kannada", "Noto Sans Malayalam", "Noto Sans Bengali",
  "Noto Sans Gujarati", "Noto Sans Gurmukhi", "Noto Sans Oriya", "Poppins", "Arial", "Georgia",
  "sans-serif",
]);
const WEIGHTS = new Set(["400", "500", "600", "700", "800"]);
const ALIGNMENTS = new Set(["left", "center", "right"]);

function bounded(value: unknown, min: number, max: number, fallback: number): number {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

function cleanElement(value: unknown): StoryElement | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (!["text", "image", "shape"].includes(String(raw.type))) return null;
  const type = raw.type as StoryElement["type"];
  const id = typeof raw.id === "string" && /^[\w-]{1,64}$/.test(raw.id) ? raw.id : crypto.randomUUID();
  const base: StoryElement = {
    id,
    type,
    x: bounded(raw.x, 0, 100, 8),
    y: bounded(raw.y, 0, 100, 10),
    width: bounded(raw.width, 2, 100, 84),
    height: bounded(raw.height, 2, 100, 20),
    zIndex: Math.floor(bounded(raw.zIndex, 0, 20, 1)),
    opacity: bounded(raw.opacity, 0, 1, 1),
    rotation: bounded(raw.rotation, -180, 180, 0),
    borderRadius: bounded(raw.borderRadius, 0, 100, 0),
  };
  if (type === "text") {
    if (typeof raw.text !== "string" || !raw.text.trim() || raw.text.length > 1000) return null;
    base.text = raw.text.trim();
    base.fontFamily = FONT_FAMILIES.has(String(raw.fontFamily))
      ? raw.fontFamily as StoryElement["fontFamily"] : "Newsreader";
    base.fontSize = bounded(raw.fontSize, 12, 72, 30);
    base.fontWeight = WEIGHTS.has(String(raw.fontWeight))
      ? raw.fontWeight as StoryElement["fontWeight"] : "600";
    base.lineHeight = bounded(raw.lineHeight, 0.8, 2.5, 1.15);
    base.letterSpacing = bounded(raw.letterSpacing, -5, 20, 0);
    base.padding = bounded(raw.padding, 0, 100, 3);
    base.color = typeof raw.color === "string" && COLOR.test(raw.color) ? raw.color : "#ffffff";
    base.align = ALIGNMENTS.has(String(raw.align)) ? raw.align as StoryElement["align"] : "left";
    if (raw.backdropGradient === "bottom" || raw.backdropGradient === "top") {
      base.backdropGradient = raw.backdropGradient;
    }
  } else if (type === "image") {
    const src = safeStoryUrl(raw.src);
    if (!src && raw.placeholder !== true) return null;
    if (src) base.src = src;
    else base.placeholder = true;
    base.alt = typeof raw.alt === "string" ? raw.alt.trim().slice(0, 250) : "";
    base.attribution = typeof raw.attribution === "string" ? raw.attribution.trim().slice(0, 300) : "";
    base.imagePositionX = bounded(raw.imagePositionX, 0, 100, 50);
    base.imagePositionY = bounded(raw.imagePositionY, 0, 100, 50);
    base.fit = raw.fit === "contain" ? "contain" : "cover";
  } else {
    base.shape = ["rectangle", "circle", "ellipse", "line", "triangle", "diamond", "arrow", "star"].includes(String(raw.shape))
      ? raw.shape as StoryElement["shape"] : "rectangle";
    base.fill = typeof raw.fill === "string" && COLOR.test(raw.fill) ? raw.fill : "#b5122b";
    base.fillOpacity = bounded(raw.fillOpacity, 0, 1, 1);
    base.borderColor = typeof raw.borderColor === "string" && COLOR.test(raw.borderColor) ? raw.borderColor : "#000000";
    base.borderWidth = bounded(raw.borderWidth, 0, 20, 0);
    base.borderRadius = bounded(raw.borderRadius, 0, 100, 8);
  }
  if (typeof raw.animation === "string" && ANIMATIONS.has(raw.animation as StoryAnimation)) {
    base.animation = raw.animation as StoryAnimation;
    base.animationDelay = Math.floor(bounded(raw.animationDelay, 0, 10000, 0));
    base.animationDuration = Math.floor(bounded(raw.animationDuration, 100, 5000, 500));
  }
  return base;
}

function cleanSlide(value: unknown, index: number): StorySlide | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const bg = raw.background && typeof raw.background === "object"
    ? raw.background as Record<string, unknown> : {};
  const type = ["image", "video", "color", "gradient"].includes(String(bg.type))
    ? bg.type as StorySlide["background"]["type"] : "color";
  const src = safeStoryUrl(bg.src);
  if ((type === "image" || type === "video") && !src) return null;
  const color = typeof bg.color === "string" && COLOR.test(bg.color) ? bg.color : "#171717";
  const gradientStart = typeof bg.gradientStart === "string" && COLOR.test(bg.gradientStart)
    ? bg.gradientStart : "#171717";
  const gradientEnd = typeof bg.gradientEnd === "string" && COLOR.test(bg.gradientEnd)
    ? bg.gradientEnd : "#b5122b";
  const elements = Array.isArray(raw.elements)
    ? raw.elements.slice(0, 20).map(cleanElement).filter((item): item is StoryElement => item !== null)
    : [];
  const accessibility = raw.accessibility && typeof raw.accessibility === "object"
    ? raw.accessibility as Record<string, unknown> : {};
  const relatedArticle = typeof raw.relatedArticle === "string" && SLUG.test(raw.relatedArticle)
    ? raw.relatedArticle : undefined;
  return {
    id: typeof raw.id === "string" && /^[\w-]{1,64}$/.test(raw.id) ? raw.id : crypto.randomUUID(),
    order: index,
    ...(raw.backdrop === "bottom" || raw.backdrop === "top" ? { backdrop: raw.backdrop } : {}),
    background: {
      type,
      ...(src ? { src } : {}),
      fit: bg.fit === "contain" ? "contain" : "cover",
      positionX: bounded(bg.positionX, 0, 100, 50),
      positionY: bounded(bg.positionY, 0, 100, 50),
      ...(safeStoryUrl(bg.poster) ? { poster: safeStoryUrl(bg.poster) } : {}),
      color,
      gradientStart,
      gradientEnd,
      alt: typeof bg.alt === "string" ? bg.alt.trim().slice(0, 250) : "",
      attribution: typeof bg.attribution === "string" ? bg.attribution.trim().slice(0, 300) : "",
      ...(safeStoryUrl(bg.captions) ? { captions: safeStoryUrl(bg.captions) } : {}),
    },
    elements,
    duration: Math.floor(bounded(raw.duration, 5, 30, 8)),
    accessibility: {
      label: typeof accessibility.label === "string" ? accessibility.label.slice(0, 200) : "",
      description: typeof accessibility.description === "string" ? accessibility.description.slice(0, 500) : "",
    },
    ...(relatedArticle ? { relatedArticle } : {}),
  };
}

function cleanTemplateSnapshot(value: unknown): WebStory["templateSnapshot"] | undefined | null {
  return validateStoryTemplateSnapshot(value);
}

export type StoryInput = Partial<Pick<WebStory,
  "title" | "slug" | "description" | "deskId" | "deskSlug" | "subsectionId" | "tags" |
  "language" | "relatedArticleIds" | "posters" | "publisherLogo" | "slides" | "seo" | "featured" |
  "templateSnapshot"
>> & { authorName?: string };

export function validateStoryInput(input: unknown): { story?: StoryInput; error?: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { error: "Story data must be an object." };
  const raw = input as Record<string, unknown>;
  const title = typeof raw.title === "string" ? raw.title.trim().slice(0, 110) : "";
  const slug = storySlugForInput(raw.slug, title);
  if (title.length < 5) return { error: "Title must be at least five characters." };
  if (!SLUG.test(slug)) return { error: "Enter a valid story slug." };
  if (typeof raw.description !== "string" || !raw.description.trim() || raw.description.length > 300) {
    return { error: "Description is required and must be 300 characters or fewer." };
  }
  if (typeof raw.deskId !== "string" || raw.deskId.length > 100 ||
      typeof raw.deskSlug !== "string" || !SLUG.test(raw.deskSlug)) {
    return { error: "Choose a valid editorial desk." };
  }
  if (!Array.isArray(raw.slides) || raw.slides.length < 1 || raw.slides.length > 30) {
    return { error: "A story must contain between 1 and 30 slides." };
  }
  const slides = raw.slides.map(cleanSlide);
  if (slides.some((slide) => !slide)) return { error: "Every slide needs valid, safe media and content." };
  const templateSnapshot = cleanTemplateSnapshot(raw.templateSnapshot);
  if (templateSnapshot === null) return { error: "Choose a valid, supported Web Story template." };
  const posters = raw.posters && typeof raw.posters === "object"
    ? raw.posters as Record<string, unknown> : {};
  const portrait = safeStoryUrl(posters.portrait);
  const square = safeStoryUrl(posters.square);
  const landscape = safeStoryUrl(posters.landscape);
  const publisherLogo = safeStoryUrl(raw.publisherLogo);
  if (!portrait || !square || !landscape || !publisherLogo) {
    return { error: "Portrait, square, landscape and publisher-logo images are required." };
  }
  const tags = Array.isArray(raw.tags)
    ? raw.tags.filter((tag): tag is string => typeof tag === "string").map((tag) => tag.trim().slice(0, 40)).filter(Boolean).slice(0, 20)
    : [];
  const relatedArticleIds = Array.isArray(raw.relatedArticleIds)
    ? raw.relatedArticleIds.filter((id): id is string => typeof id === "string" && SLUG.test(id)).slice(0, 20)
    : [];
  const seo = raw.seo && typeof raw.seo === "object" ? raw.seo as Record<string, unknown> : {};
  return {
    story: {
      title,
      slug,
      description: raw.description.trim().slice(0, 300),
      deskId: raw.deskId,
      deskSlug: raw.deskSlug,
      ...(typeof raw.subsectionId === "string" ? { subsectionId: raw.subsectionId.slice(0, 100) } : {}),
      tags,
      language: typeof raw.language === "string" && /^[a-z]{2}(?:-[A-Z]{2})?$/.test(raw.language) ? raw.language : "en",
      relatedArticleIds,
      posters: { portrait, square, landscape },
      publisherLogo,
      slides: slides as StorySlide[],
      ...(Object.hasOwn(raw, "templateSnapshot") ? { templateSnapshot } : {}),
      seo: {
        title: typeof seo.title === "string" ? seo.title.trim().slice(0, 110) : title,
        description: typeof seo.description === "string" ? seo.description.trim().slice(0, 300) : raw.description.trim().slice(0, 300),
      },
      featured: raw.featured === true,
      ...(typeof raw.authorName === "string" ? { authorName: raw.authorName.slice(0, 100) } : {}),
    },
  };
}

export function validateStoryPreviewInput(input: unknown): { story?: StoryInput; error?: string } {
  const normalized = prepareStoryPreviewInput(input);
  return normalized
    ? validateStoryInput(normalized)
    : { error: "Story data must be an object." };
}

export async function createWebStory(input: StoryInput, user: { id: string; name: string }): Promise<WebStory> {
  await connect();
  const now = new Date();
  const story: WebStory = {
    id: crypto.randomUUID(),
    title: input.title!,
    slug: input.slug!,
    description: input.description!,
    authorId: user.id,
    authorName: input.authorName || user.name,
    deskId: input.deskId!,
    deskSlug: input.deskSlug!,
    ...(input.subsectionId ? { subsectionId: input.subsectionId } : {}),
    tags: input.tags ?? [],
    language: input.language ?? "en",
    relatedArticleIds: input.relatedArticleIds ?? [],
    posters: input.posters!,
    publisherLogo: input.publisherLogo!,
    slides: input.slides!,
    ...(input.templateSnapshot ? { templateSnapshot: input.templateSnapshot } : {}),
    seo: input.seo ?? { title: input.title!, description: input.description! },
    status: "draft",
    featured: input.featured === true,
    modifiedAt: now,
    createdAt: now,
    createdBy: user.id,
    reviewComments: [],
    ampValidation: { status: "not-run", errors: [] },
    analytics: { views: 0, slideViews: 0, completions: 0, relatedArticleClicks: 0, slidesViewed: 0 },
  };
  const result = await collections.webStories.insertOne(story as never);
  return { ...story, _id: result.insertedId };
}

export async function updateWebStory(
  id: string,
  input: StoryInput,
  user: { id: string; name: string; role: string },
): Promise<{ story?: WebStory; error?: string } | null> {
  if (!ObjectId.isValid(id)) return null;
  await connect();
  const query: Record<string, unknown> = { _id: new ObjectId(id) };
  if (user.role === "journalist") query.createdBy = user.id;
  const current = await collections.webStories.findOne(query);
  if (!current || (user.role === "journalist" && !["draft", "rejected"].includes(current.status))) return null;
  const { templateSnapshot, ...inputFields } = input;
  const clean = {
    ...inputFields,
    ...(templateSnapshot ? { templateSnapshot } : {}),
    slides: input.slides!.map((slide, order) => ({ ...slide, order })),
  };
  const modifiedAt = new Date();
  const candidate = { ...current, ...clean, modifiedAt } as WebStory;
  const validation = current.status === "published" ? await validateWebStory(candidate) : undefined;
  if (validation?.status === "invalid") {
    return { error: "AMP validation failed; the published story was not changed." };
  }
  const unsetFields = {
    ...(current.status === "rejected" ? { reviewedBy: "", publishedAt: "" } : {}),
    ...(Object.hasOwn(input, "templateSnapshot") && !templateSnapshot ? { templateSnapshot: "" } : {}),
  };
  const updated = await collections.webStories.updateOne(
    { ...query, status: current.status, modifiedAt: current.modifiedAt },
    {
      $set: {
        ...clean,
        modifiedAt,
        status: current.status === "rejected" ? "draft" : current.status,
        ampValidation: validation
          ? { ...validation, checkedAt: modifiedAt }
          : { status: "not-run", errors: [] },
      },
      ...(Object.keys(unsetFields).length ? { $unset: unsetFields } : {}),
    },
  );
  if (updated.matchedCount !== 1) return { error: "The story changed while it was being saved. Reload and try again." };
  const saved = await collections.webStories.findOne(query) as WebStory | null;
  return { story: saved ?? undefined };
}

export async function getWebStoryById(id: string): Promise<WebStory | null> {
  if (!ObjectId.isValid(id)) return null;
  await connect();
  return await collections.webStories.findOne({ _id: new ObjectId(id) }) as WebStory | null;
}

export async function getPublicWebStory(slug: string): Promise<WebStory | null> {
  await connect();
  return await collections.webStories.findOne({ slug, status: "published" }) as WebStory | null;
}

export async function listWebStories(options: {
  status?: StoryStatus;
  desk?: string;
  subsectionId?: string;
  q?: string;
  page?: number;
  limit?: number;
  sort?: "newest" | "oldest" | "views" | "featured";
  desks?: string[];
  ownBy?: string;
  publicOnly?: boolean;
} = {}) {
  await connect();
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const limit = Math.min(50, Math.max(1, Math.floor(options.limit ?? 12)));
  const filter: Record<string, unknown> = {};
  if (options.publicOnly) filter.status = "published";
  else if (options.status) filter.status = options.status;
  if (options.desk) filter.deskSlug = options.desk;
  if (options.subsectionId) filter.subsectionId = options.subsectionId;
  if (options.desks?.length) filter.deskSlug = { $in: options.desks };
  if (options.ownBy) filter.createdBy = options.ownBy;
  if (options.q?.trim()) {
    const escaped = options.q.trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [{ title: { $regex: escaped, $options: "i" } }, { description: { $regex: escaped, $options: "i" } }];
  }
  const sort: Record<string, 1 | -1> = options.sort === "oldest" ? { publishedAt: 1 }
    : options.sort === "views" ? { "analytics.views": -1, publishedAt: -1 }
      : options.sort === "featured" ? { featured: -1, publishedAt: -1 }
        : { publishedAt: -1 };
  const [stories, total] = await Promise.all([
    collections.webStories.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).toArray(),
    collections.webStories.countDocuments(filter),
  ]);
  return { stories: stories as WebStory[], total, page, pages: Math.max(1, Math.ceil(total / limit)) };
}

export async function dashboardWebStoryCounts(ownBy?: string) {
  await connect();
  const filter = ownBy ? { createdBy: ownBy } : {};
  const [total, published, drafts, pending, rejected, approved, unpublished, views, validationFailures] = await Promise.all([
    collections.webStories.countDocuments(filter),
    collections.webStories.countDocuments({ ...filter, status: "published" }),
    collections.webStories.countDocuments({ ...filter, status: "draft" }),
    collections.webStories.countDocuments({ ...filter, status: "pending" }),
    collections.webStories.countDocuments({ ...filter, status: "rejected" }),
    collections.webStories.countDocuments({ ...filter, status: "approved" }),
    collections.webStories.countDocuments({ ...filter, status: "unpublished" }),
    collections.webStories.aggregate([{ $match: filter }, { $group: {
      _id: null,
      views: { $sum: "$analytics.views" },
      completions: { $sum: "$analytics.completions" },
      slidesViewed: { $sum: "$analytics.slidesViewed" },
    } }]).toArray(),
    collections.webStories.countDocuments({ ...filter, "ampValidation.status": "invalid" }),
  ]);
  const analytics = views[0] ?? { views: 0, completions: 0, slidesViewed: 0 };
  return {
    total,
    published,
    drafts,
    pending,
    rejected,
    approved,
    unpublished,
    views: analytics.views,
    completionRate: analytics.views ? Math.round((analytics.completions / analytics.views) * 100) : null,
    averageSlidesViewed: analytics.views ? Math.round((analytics.slidesViewed / analytics.views) * 10) / 10 : null,
    validationFailures,
  };
}

export async function transitionWebStory(
  id: string,
  action: "submit" | "approve" | "reject" | "publish" | "unpublish" | "delete" | "duplicate",
  user: { id: string; name: string; role: string },
  comment?: string,
): Promise<{ story?: WebStory; error?: string }> {
  if (!ObjectId.isValid(id)) return { error: "Story not found." };
  await connect();
  const story = await getWebStoryById(id);
  if (!story) return { error: "Story not found." };
  const privileged = user.role === "admin" || user.role === "editor";
  if (!privileged && story.createdBy !== user.id) return { error: "You don't have permission to change this story." };
  const now = new Date();
  if (action === "delete") {
    if (!privileged && !["draft", "rejected"].includes(story.status)) return { error: "Only drafts can be deleted by journalists." };
    await collections.webStories.deleteOne({ _id: new ObjectId(id) });
    return {};
  }
  if (action === "duplicate") {
    const copy = { ...story, _id: undefined, id: crypto.randomUUID(), title: `${story.title} (copy)`,
      slug: `${story.slug}-copy-${Date.now().toString(36)}`, status: "draft", featured: false,
      publishedAt: undefined, reviewedBy: undefined, reviewComments: [], createdAt: now, modifiedAt: now,
      createdBy: user.id, authorId: user.id, authorName: user.name,
      ampValidation: { status: "not-run", errors: [] },
      analytics: { views: 0, slideViews: 0, completions: 0, relatedArticleClicks: 0, slidesViewed: 0 } };
    const result = await collections.webStories.insertOne(copy as never);
    return { story: { ...copy, _id: result.insertedId } as WebStory };
  }
  if (action === "submit") {
    if (!["draft", "rejected"].includes(story.status)) return { error: "Only drafts or rejected stories can be submitted." };
    await collections.webStories.updateOne({ _id: new ObjectId(id) }, { $set: { status: "pending", modifiedAt: now, reviewComments: story.status === "rejected" ? [] : story.reviewComments } });
  } else if (action === "approve" || action === "reject") {
    if (!privileged) return { error: "Only editors and administrators can review stories." };
    if (story.status !== "pending") return { error: "Only stories awaiting approval can be reviewed." };
    if (action === "reject" && !comment?.trim()) return { error: "Add a rejection comment." };
    await collections.webStories.updateOne({ _id: new ObjectId(id) }, {
      $set: { status: action === "approve" ? "approved" : "rejected", reviewedBy: user.id, modifiedAt: now },
      ...(action === "reject" ? { $push: { reviewComments: comment!.trim().slice(0, 1000) } } : {}),
    } as never);
  } else if (action === "publish") {
    if (story.status === "published") return { story };
    const adminOverride = user.role === "admin" && ["draft", "rejected"].includes(story.status);
    if (!canPublishWebStory(story.status, user.role)) {
      return { error: "Only approved stories can be published. Administrators may publish drafts directly." };
    }
    if (story.ampValidation.status !== "valid") {
      return { error: "Run AMP validation before publishing this story." };
    }
    const updated = await collections.webStories.updateOne(
      { _id: new ObjectId(id), status: story.status, "ampValidation.status": "valid" },
      {
        $set: {
          status: "published",
          publishedAt: now,
          modifiedAt: now,
          ...(adminOverride ? { reviewedBy: user.id } : {}),
        },
      },
    );
    if (updated.matchedCount !== 1) return { error: "The story changed during validation; validate it again." };
  } else {
    if (!privileged || story.status !== "published") return { error: "Only published stories can be unpublished by editors or administrators." };
    await collections.webStories.updateOne({ _id: new ObjectId(id) }, { $set: { status: "unpublished", modifiedAt: now, featured: false } });
  }
  return { story: await getWebStoryById(id) ?? undefined };
}

export async function recordStoryEvent(slug: string, event: string, slideId?: string, referrer?: string) {
  if (!["view", "slide", "complete", "related-click"].includes(event)) return;
  await connect();
  const increments: Record<string, number> = {};
  if (event === "view") increments["analytics.views"] = 1;
  if (event === "slide") increments["analytics.slideViews"] = 1;
  if (event === "complete") increments["analytics.completions"] = 1;
  if (event === "related-click") increments["analytics.relatedArticleClicks"] = 1;
  if (event === "slide" && slideId) increments["analytics.slidesViewed"] = 1;
  if (event === "view") {
    let source = "direct";
    if (referrer) {
      try {
        const host = new URL(referrer).hostname.toLowerCase();
        source = /google|bing|yahoo|duckduckgo/.test(host)
          ? "search"
          : /facebook|instagram|twitter|x\\.com|linkedin|tiktok/.test(host)
            ? "social"
            : "referral";
      } catch {
        source = "other";
      }
    }
    increments[`analytics.trafficSources.${source}`] = 1;
  }
  await collections.webStories.updateOne({ slug, status: "published" }, { $inc: increments });
}

export async function validateWebStory(story: WebStory): Promise<{ status: "valid" | "invalid"; errors: string[] }> {
  const html = renderAmpStory(story, { validationPaths: true });
  const validator = await amphtmlValidator.getInstance();
  const result = validator.validateString(html, "AMP4STORY");
  return {
    status: result.status === "PASS" ? "valid" : "invalid",
    errors: formatAmpValidationErrors(
      html,
      result.errors.filter((error) => error.severity === "ERROR").slice(0, 50),
    ),
  };
}

