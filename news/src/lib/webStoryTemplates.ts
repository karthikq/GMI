import type { StoryAnimation, StoryElement, StoryFontFamily, StorySlide } from "./webStories";
import { STORY_FONT_REGISTRY } from "./webStoryRendering.ts";

export type StoryTemplateCategory = "News" | "Business" | "Travel" | "Culture" | "Sports" | "Lifestyle" | "Education" | "Photography";
export type StoryLayoutId =
  | "cover"
  | "image-bottom-gradient"
  | "image-centered-text"
  | "image-top-text-below"
  | "text-top-image-below"
  | "split-image-text"
  | "numbered-list"
  | "quote"
  | "large-statistic"
  | "data-visualisation"
  | "comparison"
  | "timeline"
  | "photo-collage"
  | "section-divider"
  | "video-background"
  | "closing-cta";

type PlaceholderRole = "label" | "heading" | "body" | "quote" | "attribution" | "statistic" | "number" | "decoration";
type Placeholder = Pick<StoryElement, "type" | "x" | "y" | "width" | "height"> & {
  role: PlaceholderRole;
  text: string;
  fill?: string;
  shape?: NonNullable<StoryElement["shape"]>;
};

export type StoryLayout = {
  id: StoryLayoutId;
  name: string;
  description: string;
  backgroundType: "gradient" | "color";
  backdrop?: "top" | "bottom";
  placeholders: Placeholder[];
};

export type StoryTemplate = {
  id: string;
  name: string;
  description: string;
  category: StoryTemplateCategory;
  previewThumbnail: "generated-from-layout";
  version: number;
  headingFont: StoryFontFamily;
  headingWeight: "700";
  bodyFont: StoryFontFamily;
  bodyWeight: "400";
  fontSizes: { coverTitle: number; slideHeading: number; body: number; categoryLabel: number };
  lineHeights: { heading: number; body: number };
  letterSpacing: { heading: number; body: number };
  palette: { primary: string; secondary: string; accent: string; text: string; muted: string };
  background: { color: string; gradientStart: string; gradientEnd: string };
  imageTreatment: "cinematic" | "editorial" | "documentary" | "graphic";
  overlay: { position: "top" | "bottom" | "none"; opacity: number };
  textAlignment: "left" | "center" | "right";
  safeArea: { horizontal: number; vertical: number };
  logoPosition: "top-left" | "top-right" | "bottom-left" | "bottom-right";
  defaultAnimation: StoryAnimation | "none";
  animationDuration: number;
  defaultSlideLayouts: StoryLayoutId[];
  editablePlaceholders: string[];
};
export type StoryTemplateSnapshot = {
  id: string;
  version: number;
  configuration: Record<string, unknown>;
};

const text = (role: PlaceholderRole, value: string, x: number, y: number, width: number, height: number): Placeholder =>
  ({ type: "text", role, text: value, x, y, width, height });
const block = (value: string, x: number, y: number, width: number, height: number, fill = "#ffffff"): Placeholder =>
  ({ type: "shape", role: "decoration", text: value, x, y, width, height, shape: "rectangle", fill });
const imageFrame = (value: string, x: number, y: number, width: number, height: number): Placeholder =>
  ({ type: "image", role: "decoration", text: value, x, y, width, height });

export const STORY_LAYOUTS: readonly StoryLayout[] = [
  { id: "cover", name: "Cover", description: "Editorial kicker and a prominent story headline.", backgroundType: "gradient", backdrop: "bottom",
    placeholders: [text("label", "THE DAILY BRIEF", 7, 9, 86, 5), text("heading", "Your story headline", 7, 55, 86, 29), text("body", "A short, verified introduction.", 7, 84, 82, 9)] },
  { id: "image-bottom-gradient", name: "Full-screen image · bottom gradient", description: "Image-ready canvas with a grounded lower-third headline.", backgroundType: "gradient", backdrop: "bottom",
    placeholders: [imageFrame("Choose a background image", 0, 0, 100, 100), text("label", "IN FOCUS", 7, 67, 86, 5), text("heading", "A moment worth seeing", 7, 74, 86, 17), text("body", "Add context and image credit.", 7, 90, 86, 7)] },
  { id: "image-centered-text", name: "Full-screen image · centred text", description: "Centred title over a full-bleed image area.", backgroundType: "color",
    placeholders: [imageFrame("Choose a background image", 0, 0, 100, 100), text("label", "SPECIAL REPORT", 10, 39, 80, 5), text("heading", "The story in one line", 9, 45, 82, 22), text("body", "A concise supporting detail.", 12, 68, 76, 9)] },
  { id: "image-top-text-below", name: "Image top · text below", description: "Large image window above a clean text panel.", backgroundType: "color",
    placeholders: [imageFrame("Choose image", 0, 0, 100, 54), text("label", "THE PICTURE", 7, 59, 86, 5), text("heading", "What this image tells us", 7, 66, 86, 16), text("body", "Add sourced details below the image.", 7, 83, 86, 12)] },
  { id: "text-top-image-below", name: "Text top · image below", description: "Headline and dek lead into a large image area.", backgroundType: "color",
    placeholders: [text("label", "FIELD NOTES", 7, 8, 86, 5), text("heading", "A closer look", 7, 16, 86, 15), text("body", "Set up the scene with a short introduction.", 7, 33, 86, 12), imageFrame("Choose image", 0, 51, 100, 49)] },
  { id: "split-image-text", name: "Split image and text", description: "Asymmetric image and text columns.", backgroundType: "color",
    placeholders: [imageFrame("Choose image", 0, 0, 46, 100), text("label", "ON LOCATION", 53, 17, 40, 6), text("heading", "Two sides of the story", 53, 26, 40, 28), text("body", "A compact, fact-led explanation.", 53, 59, 40, 22)] },
  { id: "numbered-list", name: "Numbered list", description: "A clear vertical sequence of five short facts.", backgroundType: "color",
    placeholders: [text("label", "THE KEY POINTS", 7, 7, 86, 5), text("heading", "Five things to know", 7, 14, 86, 13),
      text("number", "01  First verified point", 7, 34, 86, 8), text("number", "02  Second verified point", 7, 46, 86, 8),
      text("number", "03  Third verified point", 7, 58, 86, 8), text("number", "04  Fourth verified point", 7, 70, 86, 8),
      text("number", "05  Fifth verified point", 7, 82, 86, 8)] },
  { id: "quote", name: "Quote", description: "A single attributed quote with generous breathing room.", backgroundType: "gradient",
    placeholders: [text("label", "IN THEIR WORDS", 8, 16, 84, 6), text("quote", "“Add the exact, verified quotation here.”", 8, 31, 84, 34), text("attribution", "— NAME · ROLE", 8, 72, 84, 8)] },
  { id: "large-statistic", name: "Large statistic", description: "An oversized key figure with context and source.", backgroundType: "color",
    placeholders: [text("label", "THE NUMBER", 8, 17, 84, 6), text("statistic", "42%", 8, 31, 84, 28), text("heading", "A meaningful change", 8, 61, 84, 12), text("body", "Explain the measure, period and source.", 8, 75, 84, 12)] },
  { id: "data-visualisation", name: "Data visualisation", description: "Headline, editable chart bars and source note.", backgroundType: "color",
    placeholders: [text("label", "DATA WATCH", 7, 8, 86, 5), text("heading", "The trend at a glance", 7, 15, 86, 12),
      block("SERIES A", 12, 38, 20, 33, "#70d6b1"), block("SERIES B", 40, 30, 20, 41, "#70d6b1"), block("SERIES C", 68, 22, 20, 49, "#70d6b1"),
      text("body", "Add units, time period and source.", 7, 79, 86, 10)] },
  { id: "comparison", name: "Comparison", description: "Two balanced columns for a fair comparison.", backgroundType: "color",
    placeholders: [text("label", "SIDE BY SIDE", 7, 8, 86, 5), text("heading", "What changed?", 7, 15, 86, 13),
      block("A", 7, 36, 40, 8, "#ffffff"), text("heading", "Option A", 8, 47, 38, 10), text("body", "Evidence and context for A.", 8, 60, 38, 20),
      block("B", 53, 36, 40, 8, "#ffffff"), text("heading", "Option B", 54, 47, 38, 10), text("body", "Evidence and context for B.", 54, 60, 38, 20)] },
  { id: "timeline", name: "Timeline", description: "Chronological milestones on a vertical track.", backgroundType: "color",
    placeholders: [text("label", "HOW WE GOT HERE", 7, 8, 86, 5), text("heading", "A timeline", 7, 15, 86, 12),
      block("", 12, 35, 1, 49, "#ffffff"), text("number", "2022  First milestone", 18, 33, 75, 10),
      text("number", "2024  A turning point", 18, 51, 75, 10), text("number", "2026  Where we are now", 18, 69, 75, 10)] },
  { id: "photo-collage", name: "Photo collage", description: "Three editable frames with individual captions.", backgroundType: "color",
    placeholders: [text("label", "A PHOTO ESSAY", 7, 7, 86, 5), block("PHOTO 1", 7, 17, 53, 37, "#333333"), block("PHOTO 2", 63, 17, 30, 37, "#444444"),
      block("PHOTO 3", 7, 59, 86, 24, "#3b3b3b"), text("body", "Add captions and credits for each image.", 7, 87, 86, 8)] },
  { id: "section-divider", name: "Section divider", description: "A typographic pause that introduces the next chapter.", backgroundType: "gradient",
    placeholders: [text("label", "CHAPTER 02", 8, 27, 84, 6), text("heading", "A new perspective", 8, 39, 84, 25), text("body", "One sentence to set up what follows.", 8, 67, 76, 11)] },
  { id: "video-background", name: "Video background", description: "A video-ready canvas with readable overlay text.", backgroundType: "gradient", backdrop: "bottom",
    placeholders: [imageFrame("Add video in Backgrounds", 0, 0, 100, 100), text("label", "MOTION · WITH CAPTIONS", 7, 70, 86, 5), text("heading", "The scene in motion", 7, 78, 86, 14), text("body", "Add a caption track and source credit.", 7, 92, 86, 6)] },
  { id: "closing-cta", name: "Closing and call to action", description: "A concise final takeaway and next step.", backgroundType: "gradient",
    placeholders: [text("label", "THE TAKEAWAY", 8, 18, 84, 6), text("heading", "What happens next?", 8, 30, 84, 20), text("body", "Close with a verified summary.", 8, 53, 84, 12), block("READ MORE", 8, 73, 52, 9, "#ffffff")] },
] as const;

const LAYOUT_BY_ID = new Map(STORY_LAYOUTS.map((layout) => [layout.id, layout]));
export const STORY_LAYOUT_OPTIONS = STORY_LAYOUTS.map(({ id, name, description }) => ({ id, name, description }));

function config(input: Omit<StoryTemplate, "previewThumbnail" | "version" | "headingWeight" | "bodyWeight" | "fontSizes" | "lineHeights" | "letterSpacing" | "safeArea" | "defaultAnimation" | "animationDuration" | "editablePlaceholders"> &
  Partial<Pick<StoryTemplate, "fontSizes" | "lineHeights" | "letterSpacing" | "safeArea" | "defaultAnimation" | "animationDuration" | "editablePlaceholders">>): StoryTemplate {
  return {
    ...input,
    previewThumbnail: "generated-from-layout",
    version: 1,
    headingWeight: "700",
    bodyWeight: "400",
    fontSizes: input.fontSizes ?? { coverTitle: 64, slideHeading: 52, body: 44, categoryLabel: 28 },
    lineHeights: input.lineHeights ?? { heading: 1.15, body: 1.4 },
    letterSpacing: input.letterSpacing ?? { heading: 0, body: 0 },
    safeArea: input.safeArea ?? { horizontal: 48, vertical: 64 },
    defaultAnimation: input.defaultAnimation ?? "fade-in",
    animationDuration: input.animationDuration ?? 400,
    editablePlaceholders: input.editablePlaceholders ?? ["category", "headline", "body", "media", "attribution"],
  };
}

export const STORY_TEMPLATE_REGISTRY: readonly StoryTemplate[] = [
  config({ id: "the-editorial", name: "The Editorial", description: "A confident newsroom cover with an ivory headline panel and crimson rule.", category: "News",
    headingFont: "Newsreader", bodyFont: "Inter", palette: { primary: "#C81035", secondary: "#F7F1E8", accent: "#8D1730", text: "#281F1B", muted: "#73665E" },
    background: { color: "#F7F1E8", gradientStart: "#FFFDF8", gradientEnd: "#EADFD2" }, imageTreatment: "editorial", overlay: { position: "bottom", opacity: 0.62 },
    textAlignment: "left", logoPosition: "top-left", defaultSlideLayouts: ["cover", "image-top-text-below", "quote", "closing-cta"] }),
  config({ id: "wanderlust", name: "Wanderlust", description: "A field-journal composition built around an image window and generous serif type.", category: "Travel",
    headingFont: "Playfair Display", bodyFont: "DM Sans", palette: { primary: "#214B3A", secondary: "#F3EBDD", accent: "#C18C5D", text: "#17372C", muted: "#63766A" },
    background: { color: "#F3EBDD", gradientStart: "#E5E8D5", gradientEnd: "#F5EBDD" }, imageTreatment: "documentary", overlay: { position: "bottom", opacity: 0.55 },
    textAlignment: "left", logoPosition: "bottom-right", defaultSlideLayouts: ["text-top-image-below", "split-image-text", "photo-collage", "closing-cta"] }),
  config({ id: "breaking-now", name: "Breaking Now", description: "A high-impact bulletin with a vertical crimson masthead and condensed headline.", category: "News",
    headingFont: "Barlow Condensed", bodyFont: "Inter", palette: { primary: "#C81035", secondary: "#FFFFFF", accent: "#C81035", text: "#FFFFFF", muted: "#D5D5D5" },
    background: { color: "#111111", gradientStart: "#111111", gradientEnd: "#3A111B" }, imageTreatment: "cinematic", overlay: { position: "bottom", opacity: 0.72 },
    textAlignment: "left", logoPosition: "top-left", defaultSlideLayouts: ["section-divider", "image-bottom-gradient", "timeline", "closing-cta"] }),
  config({ id: "market-pulse", name: "Market Pulse", description: "A structured market card with monospaced figures and chart-first layouts.", category: "Business",
    headingFont: "Space Grotesk", bodyFont: "IBM Plex Mono", palette: { primary: "#102A43", secondary: "#E8F4F0", accent: "#16A879", text: "#F5FAFC", muted: "#AFC5D1" },
    background: { color: "#102A43", gradientStart: "#0B2137", gradientEnd: "#163D4C" }, imageTreatment: "graphic", overlay: { position: "none", opacity: 0 },
    textAlignment: "left", logoPosition: "top-right", defaultSlideLayouts: ["large-statistic", "data-visualisation", "comparison", "closing-cta"] }),
  config({ id: "future-forward", name: "Future Forward", description: "A modular technology story using strong negative space and geometric panels.", category: "Business",
    headingFont: "Space Grotesk", bodyFont: "Inter", palette: { primary: "#8B72F8", secondary: "#12152B", accent: "#B29CFF", text: "#F7F6FF", muted: "#B7B8D4" },
    background: { color: "#12152B", gradientStart: "#10152F", gradientEnd: "#292044" }, imageTreatment: "graphic", overlay: { position: "top", opacity: 0.45 },
    textAlignment: "left", logoPosition: "top-right", defaultSlideLayouts: ["split-image-text", "numbered-list", "data-visualisation", "closing-cta"] }),
  config({ id: "lifestyle-journal", name: "Lifestyle Journal", description: "A warm magazine spread with an image-led opener and fine typographic details.", category: "Lifestyle",
    headingFont: "Cormorant Garamond", bodyFont: "DM Sans", palette: { primary: "#A7553D", secondary: "#F2E6D8", accent: "#D08A6B", text: "#3D2B26", muted: "#80685E" },
    background: { color: "#F2E6D8", gradientStart: "#EEDCCB", gradientEnd: "#F9F1E7" }, imageTreatment: "editorial", overlay: { position: "bottom", opacity: 0.48 },
    textAlignment: "center", logoPosition: "bottom-left", defaultSlideLayouts: ["image-centered-text", "photo-collage", "quote", "closing-cta"] }),
  config({ id: "cinema-noir", name: "Cinema Noir", description: "A dramatic poster-like frame with gold accents and towering condensed type.", category: "Culture",
    headingFont: "Bebas Neue", bodyFont: "Montserrat", palette: { primary: "#D4AF62", secondary: "#080808", accent: "#F0D38B", text: "#F6F0E4", muted: "#C3B99F" },
    background: { color: "#080808", gradientStart: "#050505", gradientEnd: "#242018" }, imageTreatment: "cinematic", overlay: { position: "bottom", opacity: 0.78 },
    textAlignment: "center", logoPosition: "bottom-right", defaultSlideLayouts: ["image-centered-text", "quote", "section-divider", "closing-cta"] }),
  config({ id: "game-day", name: "Game Day", description: "A fast, scoreboard-inspired layout with bold numbers and diagonal energy.", category: "Sports",
    headingFont: "Oswald", bodyFont: "Barlow", palette: { primary: "#A7E22E", secondary: "#123B2C", accent: "#D1FF55", text: "#F7FFF0", muted: "#C4D7B7" },
    background: { color: "#123B2C", gradientStart: "#102F25", gradientEnd: "#1B5537" }, imageTreatment: "graphic", overlay: { position: "bottom", opacity: 0.6 },
    textAlignment: "left", logoPosition: "top-right", defaultSlideLayouts: ["large-statistic", "image-bottom-gradient", "timeline", "closing-cta"] }),
  config({ id: "the-explainer", name: "The Explainer", description: "A clean, high-contrast visual explainer with clear steps and ample space.", category: "Education",
    headingFont: "Manrope", bodyFont: "Inter", palette: { primary: "#C81035", secondary: "#FFFFFF", accent: "#C81035", text: "#171717", muted: "#5B5B5B" },
    background: { color: "#FFFFFF", gradientStart: "#FFFFFF", gradientEnd: "#F4F0EE" }, imageTreatment: "graphic", overlay: { position: "none", opacity: 0 },
    textAlignment: "left", logoPosition: "top-left", defaultSlideLayouts: ["cover", "numbered-list", "comparison", "closing-cta"] }),
  config({ id: "the-archive", name: "The Archive", description: "An archival document treatment with a measured timeline and source-forward details.", category: "News",
    headingFont: "Libre Baskerville", bodyFont: "IBM Plex Mono", palette: { primary: "#795A3A", secondary: "#EEE2CC", accent: "#A27A4D", text: "#392E23", muted: "#756653" },
    background: { color: "#EEE2CC", gradientStart: "#F5EBD7", gradientEnd: "#DCC8A7" }, imageTreatment: "documentary", overlay: { position: "top", opacity: 0.38 },
    textAlignment: "left", logoPosition: "bottom-left", defaultSlideLayouts: ["timeline", "quote", "image-top-text-below", "closing-cta"] }),
  config({ id: "earth-nature", name: "Earth & Nature", description: "A calm, photo-led nature story with botanical greens and spacious captions.", category: "Lifestyle",
    headingFont: "Lora", bodyFont: "DM Sans", palette: { primary: "#315B43", secondary: "#E7EBDD", accent: "#9EBD8C", text: "#183528", muted: "#637864" },
    background: { color: "#E7EBDD", gradientStart: "#D6E0CF", gradientEnd: "#F1F1E6" }, imageTreatment: "documentary", overlay: { position: "bottom", opacity: 0.52 },
    textAlignment: "left", logoPosition: "top-left", defaultSlideLayouts: ["image-bottom-gradient", "photo-collage", "large-statistic", "closing-cta"] }),
  config({ id: "photo-essay", name: "Photo Essay", description: "A monochrome visual sequence with generous image space and restrained captions.", category: "Photography",
    headingFont: "Bodoni Moda", bodyFont: "Inter", palette: { primary: "#FFFFFF", secondary: "#171717", accent: "#BDBDBD", text: "#FFFFFF", muted: "#D0D0D0" },
    background: { color: "#171717", gradientStart: "#101010", gradientEnd: "#3B3B3B" }, imageTreatment: "documentary", overlay: { position: "bottom", opacity: 0.6 },
    textAlignment: "left", logoPosition: "bottom-right", defaultSlideLayouts: ["photo-collage", "image-centered-text", "image-top-text-below", "closing-cta"] }),
] as const;

export const STORY_TEMPLATES = STORY_TEMPLATE_REGISTRY;
export const STORY_TEMPLATE_CATEGORIES = ["All", ...new Set(STORY_TEMPLATE_REGISTRY.map((template) => template.category))] as const;

export function getStoryTemplate(id: string): StoryTemplate | undefined {
  return STORY_TEMPLATE_REGISTRY.find((template) => template.id === id);
}

export function createTemplateSnapshot(template: StoryTemplate) {
  return {
    id: template.id,
    version: template.version,
    configuration: JSON.parse(JSON.stringify(template)) as Record<string, unknown>,
  };
}

export function validateStoryTemplateSnapshot(value: unknown): StoryTemplateSnapshot | undefined | null {
  if (value === undefined || value === null) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const template = typeof raw.id === "string" ? getStoryTemplate(raw.id) : undefined;
  const version = Number(raw.version);
  if (!template || !Number.isInteger(version) || version < 1 || version > 100 ||
      !raw.configuration || typeof raw.configuration !== "object" || Array.isArray(raw.configuration)) return null;
  const configuration = raw.configuration as Record<string, unknown>;
  const expected = createTemplateSnapshot(template).configuration;
  const isRecord = (record: unknown): record is Record<string, unknown> =>
    Boolean(record) && typeof record === "object" && !Array.isArray(record);
  const isColor = (color: unknown) => typeof color === "string" && /^#[0-9a-f]{3,8}$/i.test(color);
  const boundedNumbers = (record: unknown, keys: string[], min: number, max: number) =>
    isRecord(record) && keys.every((key) => typeof record[key] === "number" &&
      Number.isFinite(record[key]) && Number(record[key]) >= min && Number(record[key]) <= max);
  const palette = configuration.palette;
  const background = configuration.background;
  const overlay = configuration.overlay;
  const safeColors = isRecord(palette) && isRecord(background)
    ? [...Object.values(palette), ...Object.values(background)] : [];
  const layoutIds = new Set(STORY_LAYOUTS.map((layout) => layout.id));
  const animations = new Set(["none", "fade-in", "fly-in-left", "fly-in-right", "fly-in-top",
    "fly-in-bottom", "drop", "twirl-in", "whoosh-in-left", "whoosh-in-right", "zoom-in", "pulse"]);
  const categories = new Set(STORY_TEMPLATE_CATEGORIES.slice(1));
  const imageTreatments = new Set(["cinematic", "editorial", "documentary", "graphic"]);
  if (configuration.id !== raw.id || configuration.version !== version ||
      typeof configuration.name !== "string" || configuration.name.length < 1 || configuration.name.length > 80 ||
      typeof configuration.description !== "string" || configuration.description.length > 300 ||
      !categories.has(configuration.category as StoryTemplateCategory) ||
      configuration.previewThumbnail !== "generated-from-layout" ||
      !Object.hasOwn(STORY_FONT_REGISTRY, String(configuration.headingFont)) ||
      !Object.hasOwn(STORY_FONT_REGISTRY, String(configuration.bodyFont)) ||
      configuration.headingWeight !== "700" || configuration.bodyWeight !== "400" ||
      !boundedNumbers(configuration.fontSizes, ["coverTitle", "slideHeading", "body", "categoryLabel"], 12, 72) ||
      !boundedNumbers(configuration.lineHeights, ["heading", "body"], 0.8, 2.5) ||
      !boundedNumbers(configuration.letterSpacing, ["heading", "body"], -5, 20) ||
      safeColors.length !== 8 || safeColors.some((color) => !isColor(color)) ||
      !imageTreatments.has(String(configuration.imageTreatment)) ||
      !isRecord(overlay) || !["top", "bottom", "none"].includes(String(overlay.position)) ||
      typeof overlay.opacity !== "number" || !Number.isFinite(overlay.opacity) || overlay.opacity < 0 || overlay.opacity > 1 ||
      !["left", "center", "right"].includes(String(configuration.textAlignment)) ||
      !boundedNumbers(configuration.safeArea, ["horizontal", "vertical"], 0, 360) ||
      !["top-left", "top-right", "bottom-left", "bottom-right"].includes(String(configuration.logoPosition)) ||
      !animations.has(String(configuration.defaultAnimation)) ||
      typeof configuration.animationDuration !== "number" || configuration.animationDuration < 100 || configuration.animationDuration > 5000 ||
      !Array.isArray(configuration.defaultSlideLayouts) || !configuration.defaultSlideLayouts.length ||
      configuration.defaultSlideLayouts.some((id) => !layoutIds.has(id as StoryLayoutId)) ||
      !Array.isArray(configuration.editablePlaceholders) ||
      configuration.editablePlaceholders.length > 20 ||
      configuration.editablePlaceholders.some((item) => typeof item !== "string" || item.length > 80) ||
      JSON.stringify(Object.keys(configuration).sort()) !== JSON.stringify(Object.keys(expected).sort())) return null;
  return JSON.parse(JSON.stringify(raw)) as StoryTemplateSnapshot;
}

function styleForRole(template: StoryTemplate, role: PlaceholderRole, index: number) {
  const isHeading = role === "heading" || role === "quote" || role === "statistic";
  const size = role === "label" ? template.fontSizes.categoryLabel
    : role === "statistic" ? 72
      : index === 0 && role === "heading" ? template.fontSizes.coverTitle
        : isHeading ? template.fontSizes.slideHeading : template.fontSizes.body;
  return {
    fontFamily: isHeading ? template.headingFont : template.bodyFont,
    fontSize: size,
    fontWeight: isHeading ? template.headingWeight : template.bodyWeight,
    lineHeight: isHeading ? template.lineHeights.heading : template.lineHeights.body,
    letterSpacing: isHeading ? template.letterSpacing.heading : template.letterSpacing.body,
    color: role === "label" ? template.palette.primary
      : role === "attribution" ? template.palette.muted
        : role === "decoration" ? template.palette.text : template.palette.text,
    align: template.textAlignment,
    padding: role === "label" ? 0 : 4,
  } as const;
}

export function createTemplateSlide(template: StoryTemplate, layoutId: StoryLayoutId, order = 0, title = ""): StorySlide {
  const layout = LAYOUT_BY_ID.get(layoutId);
  if (!layout) throw new Error(`Unknown Web Story layout: ${layoutId}`);
  const id = crypto.randomUUID();
  const headingPlaceholderIndex = layout.placeholders.findIndex((placeholder) => placeholder.role === "heading");
  const titlePlaceholderIndex = headingPlaceholderIndex >= 0
    ? headingPlaceholderIndex
    : layout.placeholders.findIndex((placeholder) => placeholder.type === "text");
  const elements: StoryElement[] = layout.placeholders.map((placeholder, index) => {
    const element: StoryElement = {
      id: crypto.randomUUID(), type: placeholder.type,
      x: placeholder.x, y: placeholder.y, width: placeholder.width, height: placeholder.height,
      zIndex: index + 1,
      ...(placeholder.type === "text" ? {
        text: order === 0 && index === titlePlaceholderIndex && title ? title : placeholder.text,
        ...styleForRole(template, placeholder.role, index),
        ...(template.defaultAnimation !== "none" && placeholder.role !== "decoration"
          ? { animation: template.defaultAnimation, animationDuration: template.animationDuration } : {}),
      } : placeholder.type === "image" ? {
        placeholder: true,
        src: "",
        alt: "",
        attribution: "",
        fit: "cover" as const,
        imagePositionX: 50,
        imagePositionY: 50,
      } : {
        shape: placeholder.shape ?? "rectangle",
        fill: placeholder.role === "decoration" ? placeholder.fill ?? template.palette.accent : template.palette.accent,
        borderRadius: 0,
      }),
    };
    return element;
  });
  return {
    id, order, background: {
      type: layout.backgroundType,
      color: template.background.color,
      gradientStart: template.background.gradientStart,
      gradientEnd: template.background.gradientEnd,
      fit: "cover", positionX: 50, positionY: 50, alt: "", attribution: "",
    },
    ...(layout.backdrop && template.overlay.opacity > 0 ? { backdrop: layout.backdrop } : {}),
    duration: 8, accessibility: { label: "", description: "" }, elements,
  };
}

export function createTemplateSlides(template: StoryTemplate, title = ""): StorySlide[] {
  return template.defaultSlideLayouts.map((layoutId, index) =>
    createTemplateSlide(template, layoutId, index, index === 0 ? title : ""),
  );
}

export function applyTemplateTheme(slides: StorySlide[], template: StoryTemplate): StorySlide[] {
  return slides.map((slide, slideIndex) => ({
    ...slide,
    background: ["image", "video"].includes(slide.background.type)
      ? slide.background
      : {
          ...slide.background,
          type: "gradient",
          color: template.background.color,
          gradientStart: template.background.gradientStart,
          gradientEnd: template.background.gradientEnd,
        },
    elements: slide.elements.map((element, index) => {
      if (element.type !== "text") return element;
      const role: PlaceholderRole = index === 0 ? "heading" : "body";
      const style = styleForRole(template, role, index);
      return {
        ...element,
        ...style,
        fontSize: slideIndex === 0 && index === 0 ? template.fontSizes.coverTitle : style.fontSize,
        ...(template.defaultAnimation === "none"
          ? { animation: undefined, animationDuration: undefined }
          : { animation: template.defaultAnimation, animationDuration: template.animationDuration }),
      };
    }),
  }));
}

export function applyTemplateLayout(slide: StorySlide, template: StoryTemplate, layoutId: StoryLayoutId): StorySlide {
  const layout = LAYOUT_BY_ID.get(layoutId);
  if (!layout) throw new Error(`Unknown Web Story layout: ${layoutId}`);
  const unused = new Set(slide.elements.map((_, index) => index));
  const elements = layout.placeholders.flatMap((placeholder, index) => {
    const matchIndex = slide.elements.findIndex((element, candidate) =>
      unused.has(candidate) && element.type === placeholder.type,
    );
    if (matchIndex < 0) {
      if (placeholder.type === "image") {
        return [{
          id: crypto.randomUUID(), type: "image" as const, placeholder: true, src: "", alt: "",
          attribution: "", fit: "cover" as const, imagePositionX: 50, imagePositionY: 50,
          x: placeholder.x, y: placeholder.y, width: placeholder.width, height: placeholder.height,
          zIndex: index + 1,
        }];
      }
      if (placeholder.type === "shape") {
        return [{
          id: crypto.randomUUID(), type: "shape" as const, x: placeholder.x, y: placeholder.y,
          width: placeholder.width, height: placeholder.height, zIndex: index + 1,
          shape: placeholder.shape ?? "rectangle", fill: placeholder.fill ?? template.palette.accent,
        }];
      }
      return [{
        id: crypto.randomUUID(), type: "text" as const, x: placeholder.x, y: placeholder.y,
        width: placeholder.width, height: placeholder.height, zIndex: index + 1,
        text: placeholder.text, ...styleForRole(template, placeholder.role, index),
        ...(template.defaultAnimation !== "none"
          ? { animation: template.defaultAnimation, animationDuration: template.animationDuration } : {}),
      }];
    }
    unused.delete(matchIndex);
    const existing = slide.elements[matchIndex];
    return [{
      ...existing,
      x: placeholder.x, y: placeholder.y, width: placeholder.width, height: placeholder.height, zIndex: index + 1,
      ...(existing.type === "text" ? styleForRole(template, placeholder.role, index) : {}),
      ...(existing.type === "shape" ? { fill: placeholder.fill ?? template.palette.accent, shape: placeholder.shape ?? existing.shape } : {}),
      ...(existing.type === "text" && template.defaultAnimation !== "none"
        ? { animation: template.defaultAnimation, animationDuration: template.animationDuration } : {}),
    }];
  });
  elements.push(...[...unused].map((index) => slide.elements[index]));
  return {
    ...slide,
    background: ["image", "video"].includes(slide.background.type)
      ? slide.background
      : { ...slide.background, type: layout.backgroundType, color: template.background.color,
          gradientStart: template.background.gradientStart, gradientEnd: template.background.gradientEnd },
    backdrop: layout.backdrop && template.overlay.opacity > 0 ? layout.backdrop : undefined,
    elements,
  };
}
