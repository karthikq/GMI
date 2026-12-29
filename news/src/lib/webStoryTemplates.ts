import type { StoryAnimation, StoryElement, StoryFontFamily, StorySlide } from "./webStories";
import { STORY_FONT_REGISTRY } from "./webStoryRendering.ts";

export type StoryTemplateCategory =
  | "Breaking News"
  | "Daily News"
  | "Politics"
  | "Business & Markets"
  | "Sports"
  | "Entertainment"
  | "Travel"
  | "Explainers"
  | "Did You Know"
  | "Top 10 Lists";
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
  editorial?: EditorialTemplateContent;
};
type EditorialScene = "cover" | "split" | "comparison" | "statistic" | "steps" | "timeline" | "closing";
type EditorialTemplateSlide = {
  scene: EditorialScene;
  heading: string;
  body: string;
  metric?: string;
  detailLines?: string[];
  imageAlt?: string;
  cta?: string;
};
type EditorialTemplateContent = {
  accent: string;
  badge: string;
  bestFor: string;
  headline: string;
  body: string;
  metric: string;
  cta: string;
  sampleNotice: string;
  slides: [EditorialTemplateSlide, EditorialTemplateSlide, EditorialTemplateSlide, EditorialTemplateSlide];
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
  config({ id: "the-editorial", name: "The Editorial", description: "A confident newsroom cover with an ivory headline panel and crimson rule.", category: "Breaking News",
    headingFont: "Newsreader", bodyFont: "Inter", palette: { primary: "#C81035", secondary: "#F7F1E8", accent: "#8D1730", text: "#281F1B", muted: "#73665E" },
    background: { color: "#F7F1E8", gradientStart: "#FFFDF8", gradientEnd: "#EADFD2" }, imageTreatment: "editorial", overlay: { position: "bottom", opacity: 0.62 },
    textAlignment: "left", logoPosition: "top-left", defaultSlideLayouts: ["cover", "image-top-text-below", "quote", "closing-cta"] }),
  config({ id: "wanderlust", name: "Wanderlust", description: "A field-journal composition built around an image window and generous serif type.", category: "Travel",
    headingFont: "Playfair Display", bodyFont: "DM Sans", palette: { primary: "#214B3A", secondary: "#F3EBDD", accent: "#C18C5D", text: "#17372C", muted: "#63766A" },
    background: { color: "#F3EBDD", gradientStart: "#E5E8D5", gradientEnd: "#F5EBDD" }, imageTreatment: "documentary", overlay: { position: "bottom", opacity: 0.55 },
    textAlignment: "left", logoPosition: "bottom-right", defaultSlideLayouts: ["text-top-image-below", "split-image-text", "photo-collage", "closing-cta"] }),
  config({ id: "breaking-now", name: "Breaking Now", description: "A high-impact bulletin with a vertical crimson masthead and condensed headline.", category: "Breaking News",
    headingFont: "Barlow Condensed", bodyFont: "Inter", palette: { primary: "#C81035", secondary: "#FFFFFF", accent: "#C81035", text: "#FFFFFF", muted: "#D5D5D5" },
    background: { color: "#111111", gradientStart: "#111111", gradientEnd: "#3A111B" }, imageTreatment: "cinematic", overlay: { position: "bottom", opacity: 0.72 },
    textAlignment: "left", logoPosition: "top-left", defaultSlideLayouts: ["section-divider", "image-bottom-gradient", "timeline", "closing-cta"] }),
  config({ id: "market-pulse", name: "Market Pulse", description: "A structured market card with monospaced figures and chart-first layouts.", category: "Business & Markets",
    headingFont: "Space Grotesk", bodyFont: "IBM Plex Mono", palette: { primary: "#102A43", secondary: "#E8F4F0", accent: "#16A879", text: "#F5FAFC", muted: "#AFC5D1" },
    background: { color: "#102A43", gradientStart: "#0B2137", gradientEnd: "#163D4C" }, imageTreatment: "graphic", overlay: { position: "none", opacity: 0 },
    textAlignment: "left", logoPosition: "top-right", defaultSlideLayouts: ["large-statistic", "data-visualisation", "comparison", "closing-cta"] }),
  config({ id: "future-forward", name: "Future Forward", description: "A modular technology story using strong negative space and geometric panels.", category: "Business & Markets",
    headingFont: "Space Grotesk", bodyFont: "Inter", palette: { primary: "#8B72F8", secondary: "#12152B", accent: "#B29CFF", text: "#F7F6FF", muted: "#B7B8D4" },
    background: { color: "#12152B", gradientStart: "#10152F", gradientEnd: "#292044" }, imageTreatment: "graphic", overlay: { position: "top", opacity: 0.45 },
    textAlignment: "left", logoPosition: "top-right", defaultSlideLayouts: ["split-image-text", "numbered-list", "data-visualisation", "closing-cta"] }),
  config({ id: "lifestyle-journal", name: "Lifestyle Journal", description: "A warm magazine spread with an image-led opener and fine typographic details.", category: "Did You Know",
    headingFont: "Cormorant Garamond", bodyFont: "DM Sans", palette: { primary: "#A7553D", secondary: "#F2E6D8", accent: "#D08A6B", text: "#3D2B26", muted: "#80685E" },
    background: { color: "#F2E6D8", gradientStart: "#EEDCCB", gradientEnd: "#F9F1E7" }, imageTreatment: "editorial", overlay: { position: "bottom", opacity: 0.48 },
    textAlignment: "center", logoPosition: "bottom-left", defaultSlideLayouts: ["image-centered-text", "photo-collage", "quote", "closing-cta"] }),
  config({ id: "cinema-noir", name: "Cinema Noir", description: "A dramatic poster-like frame with gold accents and towering condensed type.", category: "Entertainment",
    headingFont: "Bebas Neue", bodyFont: "Montserrat", palette: { primary: "#D4AF62", secondary: "#080808", accent: "#F0D38B", text: "#F6F0E4", muted: "#C3B99F" },
    background: { color: "#080808", gradientStart: "#050505", gradientEnd: "#242018" }, imageTreatment: "cinematic", overlay: { position: "bottom", opacity: 0.78 },
    textAlignment: "center", logoPosition: "bottom-right", defaultSlideLayouts: ["image-centered-text", "quote", "section-divider", "closing-cta"] }),
  config({ id: "game-day", name: "Game Day", description: "A fast, scoreboard-inspired layout with bold numbers and diagonal energy.", category: "Sports",
    headingFont: "Oswald", bodyFont: "Barlow", palette: { primary: "#A7E22E", secondary: "#123B2C", accent: "#D1FF55", text: "#F7FFF0", muted: "#C4D7B7" },
    background: { color: "#123B2C", gradientStart: "#102F25", gradientEnd: "#1B5537" }, imageTreatment: "graphic", overlay: { position: "bottom", opacity: 0.6 },
    textAlignment: "left", logoPosition: "top-right", defaultSlideLayouts: ["large-statistic", "image-bottom-gradient", "timeline", "closing-cta"] }),
  config({ id: "the-explainer", name: "The Explainer", description: "A clean, high-contrast visual explainer with clear steps and ample space.", category: "Explainers",
    headingFont: "Manrope", bodyFont: "Inter", palette: { primary: "#C81035", secondary: "#FFFFFF", accent: "#C81035", text: "#171717", muted: "#5B5B5B" },
    background: { color: "#FFFFFF", gradientStart: "#FFFFFF", gradientEnd: "#F4F0EE" }, imageTreatment: "graphic", overlay: { position: "none", opacity: 0 },
    textAlignment: "left", logoPosition: "top-left", defaultSlideLayouts: ["cover", "numbered-list", "comparison", "closing-cta"] }),
  config({ id: "the-archive", name: "The Archive", description: "An archival document treatment with a measured timeline and source-forward details.", category: "Daily News",
    headingFont: "Libre Baskerville", bodyFont: "IBM Plex Mono", palette: { primary: "#795A3A", secondary: "#EEE2CC", accent: "#A27A4D", text: "#392E23", muted: "#756653" },
    background: { color: "#EEE2CC", gradientStart: "#F5EBD7", gradientEnd: "#DCC8A7" }, imageTreatment: "documentary", overlay: { position: "top", opacity: 0.38 },
    textAlignment: "left", logoPosition: "bottom-left", defaultSlideLayouts: ["timeline", "quote", "image-top-text-below", "closing-cta"] }),
  config({ id: "earth-nature", name: "Earth & Nature", description: "A calm, photo-led nature story with botanical greens and spacious captions.", category: "Did You Know",
    headingFont: "Lora", bodyFont: "DM Sans", palette: { primary: "#315B43", secondary: "#E7EBDD", accent: "#9EBD8C", text: "#183528", muted: "#637864" },
    background: { color: "#E7EBDD", gradientStart: "#D6E0CF", gradientEnd: "#F1F1E6" }, imageTreatment: "documentary", overlay: { position: "bottom", opacity: 0.52 },
    textAlignment: "left", logoPosition: "top-left", defaultSlideLayouts: ["image-bottom-gradient", "photo-collage", "large-statistic", "closing-cta"] }),
  config({ id: "photo-essay", name: "Photo Essay", description: "A monochrome visual sequence with generous image space and restrained captions.", category: "Did You Know",
    headingFont: "Bodoni Moda", bodyFont: "Inter", palette: { primary: "#FFFFFF", secondary: "#171717", accent: "#BDBDBD", text: "#FFFFFF", muted: "#D0D0D0" },
    background: { color: "#171717", gradientStart: "#101010", gradientEnd: "#3B3B3B" }, imageTreatment: "documentary", overlay: { position: "bottom", opacity: 0.6 },
    textAlignment: "left", logoPosition: "bottom-right", defaultSlideLayouts: ["photo-collage", "image-centered-text", "image-top-text-below", "closing-cta"] }),
  config({ id: "campaign-tracker", name: "Campaign Tracker", description: "A clear election and policy story with a restrained crimson civic palette.", category: "Politics",
    headingFont: "Newsreader", bodyFont: "Inter", palette: { primary: "#C81035", secondary: "#F7F1E8", accent: "#C81035", text: "#281F1B", muted: "#73665E" },
    background: { color: "#F7F1E8", gradientStart: "#FFFDF8", gradientEnd: "#EADFD2" }, imageTreatment: "editorial", overlay: { position: "bottom", opacity: 0.62 },
    textAlignment: "left", logoPosition: "top-left", defaultSlideLayouts: ["cover", "timeline", "comparison", "closing-cta"] }),
  config({ id: "top-ten-countdown", name: "Top 10 Countdown", description: "A bold numbered countdown built for lists, rankings and rapid recaps.", category: "Top 10 Lists",
    headingFont: "Barlow Condensed", bodyFont: "Inter", palette: { primary: "#C81035", secondary: "#FFFFFF", accent: "#C81035", text: "#FFFFFF", muted: "#D5D5D5" },
    background: { color: "#111111", gradientStart: "#111111", gradientEnd: "#3A111B" }, imageTreatment: "graphic", overlay: { position: "bottom", opacity: 0.72 },
    textAlignment: "left", logoPosition: "top-left", defaultSlideLayouts: ["section-divider", "numbered-list", "large-statistic", "closing-cta"] }),
  ...([
    {
      id: "box-office-card", name: "Box Office & Cast Card", category: "Entertainment",
      accent: "#F43F5E", badge: "BOX OFFICE", bestFor: "Bollywood, Hollywood and regional cinema",
      headline: "Opening Weekend Blockbuster",
      body: "Poster still, weekend collection, cameo highlights, and critic pulse.",
      metric: "SAMPLE · ₹142 Cr · Day 3", cta: "Read Review →",
      layouts: ["image-bottom-gradient", "large-statistic", "photo-collage", "closing-cta"],
      slides: [
        { scene: "cover", heading: "Opening Weekend Blockbuster", body: "Sample cinema template. Replace with verified film details and an approved poster.", metric: "SAMPLE · ₹142 Cr · Day 3", imageAlt: "Sample movie poster — replace with licensed media." },
        { scene: "statistic", heading: "Domestic & Worldwide", body: "Replace sample figures with verified collection data and reporting period.", metric: "SAMPLE · ₹98 Cr domestic", detailLines: ["Worldwide: SAMPLE · ₹142 Cr", "As of: SAMPLE · Day 3"] },
        { scene: "split", heading: "Cast, Director & Cameos", body: "Add confirmed cast and director credits. Identify cameo highlights only after verification.", metric: "CAST FILE", imageAlt: "Sample cast portrait — replace with licensed media." },
        { scene: "closing", heading: "Critical Reception", body: "Add sourced critic responses, a clearly attributed verdict, and a review link.", metric: "SAMPLE · critic pulse", cta: "Read Review →" },
      ],
    },
    {
      id: "cast-dossier", name: "Cast & Character Dossier", category: "Entertainment",
      accent: "#E11D48", badge: "CAST FILE", bestFor: "Cast announcements, character introductions and interviews",
      headline: "Inside the Lead Role & Arc",
      body: "Character brief, director note, prior credits, and teaser hook.",
      metric: "SAMPLE · 4 Slides · Trailer", cta: "Watch Trailer →",
      layouts: ["image-centered-text", "split-image-text", "quote", "closing-cta"],
      slides: [
        { scene: "cover", heading: "Inside the Lead Role & Arc", body: "Sample character dossier. Replace all names, credits and media with verified material.", metric: "CAST FILE", imageAlt: "Sample actor portrait — replace with licensed media." },
        { scene: "split", heading: "Character Background", body: "Describe the character's background and role using confirmed production information.", metric: "SAMPLE · character brief", imageAlt: "Sample character still — replace with licensed media." },
        { scene: "steps", heading: "Director Notes & Credits", body: "Add an attributed director note and verified previous film credits.", metric: "SAMPLE · interview notes", detailLines: ["Director note: SAMPLE · verify quote", "Previous credit: SAMPLE · verify", "Role arc: SAMPLE · verify"] },
        { scene: "closing", heading: "A Teaser for What's Next", body: "Replace with the confirmed teaser details and the official trailer destination.", metric: "SAMPLE · trailer details", cta: "Watch Trailer →" },
      ],
    },
    {
      id: "awards-tracker", name: "Awards & Festival Tracker", category: "Entertainment",
      accent: "#FB7185", badge: "AWARDS", bestFor: "Oscars, film festivals and national film awards",
      headline: "Shortlist & Nomination Watch",
      body: "Key categories, score/cinematography nods, and ceremony date.",
      metric: "SAMPLE · 6 Nominations", cta: "See Full List →",
      layouts: ["section-divider", "numbered-list", "large-statistic", "closing-cta"],
      slides: [
        { scene: "cover", heading: "Shortlist & Nomination Watch", body: "Sample awards tracker. Replace with the official announcement and source.", metric: "AWARDS", imageAlt: "Sample film festival image — replace with licensed media." },
        { scene: "steps", heading: "Major Nominations", body: "List verified categories and nominees from the official shortlist.", metric: "SAMPLE · nominations", detailLines: ["Category 1: SAMPLE · verify", "Category 2: SAMPLE · verify", "Category 3: SAMPLE · verify"] },
        { scene: "statistic", heading: "Technical Categories", body: "Highlight verified score, cinematography or other technical achievements.", metric: "SAMPLE · 6 Nominations", detailLines: ["Score: SAMPLE · verify", "Cinematography: SAMPLE · verify"] },
        { scene: "closing", heading: "Ceremony & Full List", body: "Add the official ceremony date and link to the complete verified list.", metric: "SAMPLE · ceremony date", cta: "See Full List →" },
      ],
    },
    {
      id: "healthy-swap", name: "Healthy Swap & Nutrition", category: "Did You Know",
      accent: "#10B981", badge: "SMART SWAP", bestFor: "Nutrition, healthy food and lifestyle",
      headline: "Swap This for Better Energy",
      body: "Side-by-side pantry alternative, fiber/protein lift, and portion guide.",
      metric: "SAMPLE · -45% Added Sugar", cta: "Nutrition Guide →",
      layouts: ["comparison", "split-image-text", "large-statistic", "closing-cta"],
      slides: [
        { scene: "cover", heading: "Swap This for Better Energy", body: "Sample nutrition explainer. Use evidence-based advice and cite qualified sources.", metric: "SMART SWAP", imageAlt: "Sample food comparison — replace with approved media." },
        { scene: "split", heading: "Original vs. Alternative", body: "Show an accurately portioned side-by-side food comparison.", metric: "SAMPLE · serving comparison", imageAlt: "Sample food alternative — replace with approved media." },
        { scene: "statistic", heading: "Compare the Nutrition", body: "Verify nutrition figures for equal serving sizes and cite the source.", metric: "SAMPLE · -45% Added Sugar", detailLines: ["Fiber: SAMPLE · cite source", "Protein: SAMPLE · cite source"] },
        { scene: "closing", heading: "A Practical Portion Guide", body: "Use a registered dietitian or authoritative source for portion recommendations.", metric: "SOURCE REQUIRED · nutrition claims", cta: "Nutrition Guide →" },
      ],
    },
    {
      id: "label-decoder", name: "Label Decoder", category: "Did You Know",
      accent: "#14B8A6", badge: "READ THE LABEL", bestFor: "Food labels, consumer awareness and nutrition",
      headline: "Serving Size vs. Packet Reality",
      body: "Spot hidden sodium, sweeteners, and oils in 3 quick label checks.",
      metric: "SAMPLE · 3 Label Rules", cta: "See Breakdown →",
      layouts: ["image-top-text-below", "comparison", "numbered-list", "closing-cta"],
      slides: [
        { scene: "cover", heading: "Serving Size vs. Packet Reality", body: "Sample label-reading guide. Replace packaging and values with verified examples.", metric: "READ THE LABEL", imageAlt: "Sample food package — replace with approved media." },
        { scene: "split", heading: "Serving Size & Nutrition", body: "Compare the stated serving to the amount typically consumed; do not assume portions.", metric: "SAMPLE · serving values", imageAlt: "Sample nutrition label — replace with approved media." },
        { scene: "steps", heading: "Ingredients, Sugar & Sodium", body: "Explain ingredient order and nutrition values with accurate label context.", metric: "SAMPLE · label checks", detailLines: ["Added sugar: SAMPLE · verify", "Sodium: SAMPLE · verify", "Oils: SAMPLE · verify"] },
        { scene: "closing", heading: "Three Label Checks", body: "Finish with a practical checklist and source attribution for any health claims.", metric: "SAMPLE · 3 Label Rules", cta: "See Breakdown →" },
      ],
    },
    {
      id: "pantry-prep", name: "Pantry Prep 3-Step", category: "Did You Know",
      accent: "#22C55E", badge: "PREP IN 5 MIN", bestFor: "Healthy recipes, meal preparation and food storage",
      headline: "Soak, Roast & Portion Right",
      body: "Storage window, container tips, and daily meal pairings.",
      metric: "SAMPLE · 5-Min Routine", cta: "Save Checklist →",
      layouts: ["cover", "numbered-list", "timeline", "closing-cta"],
      slides: [
        { scene: "cover", heading: "Soak, Roast & Portion Right", body: "Sample pantry-prep guide. Verify food safety guidance before use.", metric: "PREP IN 5 MIN", imageAlt: "Sample pantry ingredients — replace with approved media." },
        { scene: "steps", heading: "Ingredients & Setup", body: "List ingredients and preparation steps with accurate measurements.", metric: "SAMPLE · prep routine", detailLines: ["Ingredient 1: SAMPLE · verify", "Ingredient 2: SAMPLE · verify", "Equipment: SAMPLE · verify"] },
        { scene: "timeline", heading: "Steps Two & Three", body: "Add clear instructions and verified cooking or preparation times.", metric: "SAMPLE · steps 2–3", detailLines: ["02 · Roast: SAMPLE · verify", "03 · Portion: SAMPLE · verify"] },
        { scene: "closing", heading: "Storage & Meal Pairings", body: "Use authoritative food-safety guidance for storage windows and temperatures.", metric: "SOURCE REQUIRED · storage safety", cta: "Save Checklist →" },
      ],
    },
    {
      id: "mission-brief", name: "Mission & Cosmos Brief", category: "Top 10 Lists",
      accent: "#38BDF8", badge: "MISSION LOG", bestFor: "ISRO, NASA, ESA and space missions",
      headline: "Deep-Space Telemetry Update",
      body: "Orbit/payload figures, maneuver summary, and next milestone.",
      metric: "SAMPLE · 1.5M km · L2", cta: "Follow Space Desk →",
      layouts: ["image-bottom-gradient", "large-statistic", "timeline", "closing-cta"],
      slides: [
        { scene: "cover", heading: "Deep-Space Telemetry Update", body: "Sample mission brief. Replace all measurements with mission-source reporting.", metric: "MISSION LOG", imageAlt: "Sample spacecraft image — replace with credited media." },
        { scene: "statistic", heading: "Objectives, Orbit & Payload", body: "Summarize verified mission objectives and cite the agency or primary source.", metric: "SAMPLE · 1.5M km · L2", detailLines: ["Orbit: SAMPLE · verify", "Payload: SAMPLE · verify"] },
        { scene: "timeline", heading: "Latest Maneuver", body: "Add a dated, sourced mission milestone and explain its significance.", metric: "SAMPLE · milestone", detailLines: ["Milestone: SAMPLE · verify", "Date/time: SAMPLE · verify"] },
        { scene: "closing", heading: "The Next Mission Event", body: "Use the official mission schedule and label any time zone explicitly.", metric: "SAMPLE · next milestone", cta: "Follow Space Desk →" },
      ],
    },
    {
      id: "skywatching-window", name: "Skywatching Window", category: "Did You Know",
      accent: "#0EA5E9", badge: "TONIGHT'S SKY", bestFor: "Meteor showers, eclipses and planetary events",
      headline: "Peak Viewing & Direction Guide",
      body: "IST window, horizon bearing, binocular notes, and moon phase.",
      metric: "SAMPLE · 10:40 PM IST", cta: "Sky Calendar →",
      layouts: ["image-centered-text", "timeline", "comparison", "closing-cta"],
      slides: [
        { scene: "cover", heading: "Peak Viewing & Direction Guide", body: "Sample skywatching guide. This is not an astronomical forecast.", metric: "TONIGHT'S SKY", imageAlt: "Sample night sky — replace with credited media." },
        { scene: "statistic", heading: "Date, Time & Location", body: "Replace with a verified event, local viewing window and named location.", metric: "SAMPLE ONLY · 10:40 PM IST", detailLines: ["Date: SAMPLE · verify", "Location: SAMPLE · verify"] },
        { scene: "split", heading: "Direction & Equipment", body: "Confirm horizon direction and visibility with a trusted astronomy source.", metric: "SAMPLE · viewing direction", imageAlt: "Sample horizon guide — replace with original or licensed media." },
        { scene: "closing", heading: "Observation Tips", body: "Include safe viewing guidance, equipment notes and the verified moon phase.", metric: "SAMPLE · moon phase", cta: "Sky Calendar →" },
      ],
    },
    {
      id: "telescope-compare", name: "Discovery & Scale Card", category: "Explainers",
      accent: "#818CF8", badge: "COSMOS", bestFor: "Astronomy discoveries, telescope images and scientific research",
      headline: "What the Latest Frame Reveals",
      body: "Spectral takeaway, scale comparison, and researcher note.",
      metric: "SAMPLE · 4 Slides · Data", cta: "Read Brief →",
      layouts: ["image-bottom-gradient", "large-statistic", "comparison", "closing-cta"],
      slides: [
        { scene: "cover", heading: "What the Latest Frame Reveals", body: "Sample discovery explainer. Credit the observatory and verify the source image.", metric: "COSMOS", imageAlt: "Sample telescope image — replace with credited media." },
        { scene: "split", heading: "Scientific Observations", body: "Explain what researchers observed and distinguish evidence from interpretation.", metric: "SAMPLE · spectral takeaway", imageAlt: "Sample observation image — replace with credited media." },
        { scene: "statistic", heading: "Compare the Scale", body: "Give units, reference points and a clear explanation for distance or size.", metric: "SAMPLE · scale comparison", detailLines: ["Distance: SAMPLE · verify", "Reference: SAMPLE · verify"] },
        { scene: "closing", heading: "Researcher Findings", body: "Add an attributed researcher note and cite the published study or agency.", metric: "SOURCE REQUIRED · research", cta: "Read Brief →" },
      ],
    },
    {
      id: "destination-deck", name: "Destination Deck", category: "Travel",
      accent: "#F59E0B", badge: "DESTINATION", bestFor: "Destination guides, weekend trips and tourism",
      headline: "48 Hours in [City / Coast]",
      body: "Best season, crowd level, 3-stop route, and budget tier.",
      metric: "SAMPLE · 2-Day Route", cta: "Plan Your Trip →",
      layouts: ["image-bottom-gradient", "photo-collage", "timeline", "closing-cta"],
      slides: [
        { scene: "cover", heading: "48 Hours in [City / Coast]", body: "Sample destination guide. Replace bracketed text and verify seasonal advice.", metric: "DESTINATION", imageAlt: "Sample destination image — replace with credited media." },
        { scene: "split", heading: "Best Season & Highlights", body: "Add verified seasonal information and practical destination highlights.", metric: "SAMPLE · best season", imageAlt: "Sample destination highlight — replace with credited media." },
        { scene: "timeline", heading: "A Two-Day Itinerary", body: "Build a realistic route with travel time and accessible alternatives.", metric: "SAMPLE · 3-stop route", detailLines: ["Day 1: SAMPLE · verify route", "Day 2: SAMPLE · verify route"] },
        { scene: "closing", heading: "Budget & Travel Tips", body: "Verify current costs, local conditions and transport details before publishing.", metric: "SAMPLE · budget tier", cta: "Plan Your Trip →" },
      ],
    },
    {
      id: "transit-stay", name: "Transit & Stay Cheat Sheet", category: "Travel",
      accent: "#EC4899", badge: "GETTING THERE", bestFor: "Transport guides, accommodation and trip planning",
      headline: "Fastest Routes & Neighborhoods",
      body: "Rail, flight, and road options plus where to base yourself.",
      metric: "SAMPLE · 3 Zones", cta: "Full Itinerary →",
      layouts: ["cover", "comparison", "numbered-list", "closing-cta"],
      slides: [
        { scene: "cover", heading: "Fastest Routes & Neighborhoods", body: "Sample transit guide. Verify current schedules, fares and local conditions.", metric: "GETTING THERE", imageAlt: "Sample transit image — replace with credited media." },
        { scene: "comparison", heading: "Flight, Train & Road", body: "Compare realistic journey options, travel time and booking details.", metric: "SAMPLE · route options", detailLines: ["Flight: SAMPLE · verify", "Train: SAMPLE · verify", "Road: SAMPLE · verify"] },
        { scene: "steps", heading: "Where to Stay", body: "Describe practical neighborhoods using verified access and accommodation information.", metric: "SAMPLE · 3 Zones", detailLines: ["Zone 1: SAMPLE · verify", "Zone 2: SAMPLE · verify", "Zone 3: SAMPLE · verify"] },
        { scene: "closing", heading: "Costs & Booking Tips", body: "Confirm prices and booking rules close to publication; identify the source.", metric: "SAMPLE · transport costs", cta: "Full Itinerary →" },
      ],
    },
    {
      id: "hidden-gems", name: "Local Stops & Cost Guide", category: "Travel",
      accent: "#A855F7", badge: "TRAVEL GUIDE", bestFor: "Hidden destinations, local experiences and budget travel",
      headline: "Morning, Cafe & Sunset Pins",
      body: "Entry tips, local dishes, and realistic per-day spend.",
      metric: "SAMPLE · ₹₹ Budget", cta: "Open Guide →",
      layouts: ["image-bottom-gradient", "photo-collage", "split-image-text", "closing-cta"],
      slides: [
        { scene: "cover", heading: "Morning, Cafe & Sunset Pins", body: "Sample local guide. Verify place details and use credited photography.", metric: "TRAVEL GUIDE", imageAlt: "Sample hidden destination — replace with credited media." },
        { scene: "steps", heading: "Morning Stops", body: "Add verified local attractions, opening times and practical entry information.", metric: "SAMPLE · local stops", detailLines: ["Stop 1: SAMPLE · verify", "Stop 2: SAMPLE · verify", "Entry: SAMPLE · verify"] },
        { scene: "split", heading: "Cafes, Food & Sunset", body: "Verify local dishes, venue details and sunset location guidance.", metric: "SAMPLE · local picks", imageAlt: "Sample local food image — replace with credited media." },
        { scene: "closing", heading: "Daily Budget & Entry", body: "Replace cost placeholders with sourced current prices and date of verification.", metric: "SAMPLE · ₹₹ Budget", cta: "Open Guide →" },
      ],
    },
  ] satisfies Array<{
    id: string;
    name: string;
    category: StoryTemplateCategory;
    accent: string;
    badge: string;
    bestFor: string;
    headline: string;
    body: string;
    metric: string;
    cta: string;
    layouts: [StoryLayoutId, StoryLayoutId, StoryLayoutId, StoryLayoutId];
    slides: EditorialTemplateContent["slides"];
  }>).map((definition) => {
    const { accent, badge, bestFor, headline, body, metric, cta, slides, layouts, ...template } = definition;
    const editorial: EditorialTemplateContent = {
      accent, badge, bestFor, headline, body, metric, cta,
      sampleNotice: "SAMPLE CONTENT · Replace with verified information before editorial review.",
      slides,
    };
    return config({
      ...template,
      description: `${body} Best for: ${bestFor}. Sample template content; replace with verified information.`,
      headingFont: "Playfair Display",
      bodyFont: "Inter",
      palette: { primary: accent, secondary: "#131722", accent, text: "#F8FAFC", muted: "#CBD5E1" },
      background: { color: "#0B0D12", gradientStart: "#0B0D12", gradientEnd: "#131722" },
      imageTreatment: template.category === "Entertainment" || template.category === "Top 10 Lists" ? "cinematic" : "editorial",
      overlay: { position: "bottom", opacity: 0.72 },
      textAlignment: "left",
      logoPosition: "top-left",
      defaultSlideLayouts: layouts,
      fontSizes: { coverTitle: 64, slideHeading: 42, body: 25, categoryLabel: 18 },
      lineHeights: { heading: 1.08, body: 1.3 },
      letterSpacing: { heading: -0.2, body: 0 },
      safeArea: { horizontal: 48, vertical: 64 },
      defaultAnimation: "fade-in",
      animationDuration: 400,
      editablePlaceholders: ["badge", "headline", "body", "metric", "media", "source", "cta"],
      editorial,
    });
  }),
] as const;

export const STORY_TEMPLATES = STORY_TEMPLATE_REGISTRY;
if (new Set(STORY_TEMPLATE_REGISTRY.map((template) => template.id)).size !== STORY_TEMPLATE_REGISTRY.length) {
  throw new Error("Web Story template IDs must be unique.");
}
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
  const editorial = configuration.editorial;
  const validEditorial = !Object.hasOwn(expected, "editorial")
    ? editorial === undefined
    : isRecord(editorial) &&
      isColor(editorial.accent) &&
      ["badge", "bestFor", "headline", "body", "metric", "cta", "sampleNotice"].every((key) =>
        typeof editorial[key] === "string" && String(editorial[key]).length > 0 && String(editorial[key]).length <= 300,
      ) &&
      Array.isArray(editorial.slides) && editorial.slides.length === 4 &&
      editorial.slides.every((slide) => isRecord(slide) &&
        ["cover", "split", "comparison", "statistic", "steps", "timeline", "closing"].includes(String(slide.scene)) &&
        typeof slide.heading === "string" && slide.heading.length > 0 && slide.heading.length <= 160 &&
        typeof slide.body === "string" && slide.body.length > 0 && slide.body.length <= 500 &&
        (slide.metric === undefined || typeof slide.metric === "string" && slide.metric.length <= 100) &&
        (slide.cta === undefined || typeof slide.cta === "string" && slide.cta.length <= 100) &&
        (slide.imageAlt === undefined || typeof slide.imageAlt === "string" && slide.imageAlt.length <= 200) &&
        (slide.detailLines === undefined || Array.isArray(slide.detailLines) &&
          slide.detailLines.length <= 5 && slide.detailLines.every((line) => typeof line === "string" && line.length <= 200)));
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
      !validEditorial ||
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

function createEditorialTemplateSlide(
  template: StoryTemplate,
  order: number,
  title = "",
): StorySlide {
  const editorial = template.editorial;
  const content = editorial?.slides[order];
  if (!editorial || !content) throw new Error(`Missing editorial slide ${order + 1} for template ${template.id}.`);
  const accent = editorial.accent;
  const elements: StoryElement[] = [];
  const addText = (
    value: string,
    bounds: { x: number; y: number; width: number; height: number },
    style: Partial<StoryElement> = {},
  ) => elements.push({
    id: crypto.randomUUID(),
    type: "text",
    ...bounds,
    zIndex: elements.length + 2,
    text: value,
    fontFamily: "Inter",
    fontSize: 24,
    fontWeight: "400",
    color: "#CBD5E1",
    align: "left",
    lineHeight: 1.25,
    padding: 1,
    ...style,
  });
  const addImage = (
    alt: string,
    bounds: { x: number; y: number; width: number; height: number },
  ) => elements.push({
    id: crypto.randomUUID(),
    type: "image",
    ...bounds,
    zIndex: 1,
    placeholder: true,
    src: "",
    alt,
    attribution: "",
    fit: "cover",
    imagePositionX: 50,
    imagePositionY: 50,
    borderRadius: 4,
  });
  const addShape = (
    x: number,
    y: number,
    width: number,
    height: number,
    fill: string,
    shape: NonNullable<StoryElement["shape"]> = "rectangle",
    opacity = 1,
  ) => elements.push({
    id: crypto.randomUUID(),
    type: "shape",
    x, y, width, height,
    zIndex: elements.length + 2,
    shape,
    fill,
    opacity,
    borderRadius: shape === "rectangle" ? 2 : 0,
  });

  addShape(76, 0, 30, 25, accent, "circle", 0.1);
  addText(editorial.badge, { x: 7, y: 6, width: 48, height: 5 }, {
    fontSize: 18, fontWeight: "700", color: accent, letterSpacing: 0.5,
  });
  addText(content.metric ?? editorial.metric, { x: 52, y: 6, width: 41, height: 5 }, {
    fontSize: 16, fontWeight: "600", color: "#CBD5E1", align: "right",
  });

  const heading = order === 0 && title ? title : content.heading;
  if (content.scene === "cover") {
    if (content.imageAlt) addImage(content.imageAlt, { x: 0, y: 0, width: 100, height: 42 });
    addText(heading, { x: 7, y: 47, width: 86, height: 20 }, {
      fontFamily: "Playfair Display", fontSize: 50, fontWeight: "700", color: "#F8FAFC", lineHeight: 1.08,
    });
    addText(content.body, { x: 8, y: 69, width: 84, height: 13 }, { fontSize: 25 });
  } else if (content.scene === "split") {
    addText(heading, { x: 7, y: 20, width: 47, height: 23 }, {
      fontFamily: "Playfair Display", fontSize: 40, fontWeight: "700", color: "#F8FAFC", lineHeight: 1.08,
    });
    addText(content.body, { x: 8, y: 46, width: 45, height: 21 }, { fontSize: 21 });
    if (content.imageAlt) addImage(content.imageAlt, { x: 58, y: 27, width: 35, height: 48 });
    addText(content.metric ?? editorial.metric, { x: 8, y: 74, width: 48, height: 7 }, {
      fontSize: 18, fontWeight: "600", color: accent,
    });
  } else if (content.scene === "comparison") {
    addText(heading, { x: 7, y: 18, width: 86, height: 16 }, {
      fontFamily: "Playfair Display", fontSize: 40, fontWeight: "700", color: "#F8FAFC",
    });
    addText(content.body, { x: 8, y: 36, width: 84, height: 11 }, { fontSize: 21 });
    const lines = content.detailLines ?? ["Option A · SAMPLE · verify", "Option B · SAMPLE · verify"];
    addShape(7, 52, 41, 28, "#1C2533");
    addShape(52, 52, 41, 28, "#1C2533");
    addText(lines[0] ?? "Option A · SAMPLE · verify", { x: 10, y: 59, width: 35, height: 14 }, {
      fontSize: 18, fontWeight: "600", color: "#F8FAFC",
    });
    addText(lines[1] ?? "Option B · SAMPLE · verify", { x: 55, y: 59, width: 35, height: 14 }, {
      fontSize: 18, fontWeight: "600", color: "#F8FAFC",
    });
    if (lines[2]) addText(lines[2], { x: 8, y: 84, width: 84, height: 7 }, { fontSize: 17, color: accent });
  } else if (content.scene === "statistic") {
    const metric = content.metric ?? editorial.metric;
    addText(metric, { x: 7, y: 20, width: 86, height: 25 }, {
      fontFamily: "Inter", fontSize: 48, fontWeight: "700", color: accent, lineHeight: 1,
    });
    addText(heading, { x: 8, y: 48, width: 84, height: 15 }, {
      fontFamily: "Playfair Display", fontSize: 40, fontWeight: "700", color: "#F8FAFC",
    });
    addText(content.body, { x: 8, y: 66, width: 84, height: 13 }, { fontSize: 23 });
    if (content.detailLines?.length) {
      addText(content.detailLines.join("\n"), { x: 8, y: 81, width: 84, height: 10 }, { fontSize: 17 });
    }
  } else if (content.scene === "steps") {
    addText(heading, { x: 7, y: 18, width: 86, height: 16 }, {
      fontFamily: "Playfair Display", fontSize: 40, fontWeight: "700", color: "#F8FAFC",
    });
    addText(content.body, { x: 8, y: 36, width: 84, height: 10 }, { fontSize: 21 });
    const lines = content.detailLines ?? ["01 · SAMPLE · verify", "02 · SAMPLE · verify", "03 · SAMPLE · verify"];
    lines.slice(0, 3).forEach((line, index) => {
      const y = 52 + index * 12;
      addShape(8, y + 1, 6, 6, accent, "circle", 0.9);
      addText(line, { x: 17, y, width: 75, height: 8 }, { fontSize: 20, fontWeight: "600", color: "#F8FAFC" });
    });
  } else if (content.scene === "timeline") {
    addText(heading, { x: 7, y: 18, width: 86, height: 16 }, {
      fontFamily: "Playfair Display", fontSize: 40, fontWeight: "700", color: "#F8FAFC",
    });
    addText(content.body, { x: 8, y: 36, width: 84, height: 10 }, { fontSize: 21 });
    addShape(11, 51, 1, 30, accent);
    const lines = content.detailLines ?? ["01 · SAMPLE · verify", "02 · SAMPLE · verify"];
    lines.slice(0, 3).forEach((line, index) => {
      const y = 50 + index * 11;
      addShape(9.5, y + 1, 4, 4, accent, "circle");
      addText(line, { x: 17, y, width: 75, height: 8 }, { fontSize: 18, color: "#F8FAFC" });
    });
  } else {
    addText(heading, { x: 7, y: 24, width: 86, height: 20 }, {
      fontFamily: "Playfair Display", fontSize: 46, fontWeight: "700", color: "#F8FAFC",
    });
    addText(content.body, { x: 8, y: 47, width: 84, height: 17 }, { fontSize: 23 });
    addText(content.metric ?? editorial.metric, { x: 8, y: 67, width: 84, height: 7 }, {
      fontSize: 18, fontWeight: "600", color: accent,
    });
    if (content.cta) {
      addShape(8, 78, 60, 9, "#FFFFFF");
      addText(content.cta, { x: 11, y: 79, width: 54, height: 6 }, {
        fontSize: 21, fontWeight: "700", color: "#0B0D12",
      });
    }
  }

  addText(editorial.sampleNotice, { x: 7, y: 94, width: 86, height: 4 }, {
    fontSize: 10, fontWeight: "600", color: "#CBD5E1",
  });
  return {
    id: crypto.randomUUID(),
    order,
    background: {
      type: "gradient",
      color: "#0B0D12",
      gradientStart: "#0B0D12",
      gradientEnd: "#131722",
      fit: "cover",
      positionX: 50,
      positionY: 50,
      alt: "",
      attribution: "",
    },
    duration: 8,
    accessibility: { label: "", description: "" },
    elements,
  };
}

export function createTemplateSlide(template: StoryTemplate, layoutId: StoryLayoutId, order = 0, title = ""): StorySlide {
  if (template.editorial) return createEditorialTemplateSlide(template, order, title);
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
