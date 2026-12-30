import type { StoryElement, StoryFontFamily, StorySlide } from "./webStories";

export const STORY_CANVAS_WIDTH = 1080;
export const STORY_CANVAS_HEIGHT = 1920;
export const STORY_DESIGN_WIDTH = 720;
export const STORY_DESIGN_HEIGHT = 1280;
export const STORY_CANVAS_SCALE = STORY_CANVAS_WIDTH / STORY_DESIGN_WIDTH;
export const STORY_CREDIT_FONT_SIZE = 10;

export function storyDesignUnitsToVh(value: number): number {
  return value / STORY_DESIGN_HEIGHT * 100;
}

export function fitStoryCanvasScale(viewportWidth: number, viewportHeight: number): number {
  if (!Number.isFinite(viewportWidth) || !Number.isFinite(viewportHeight) || viewportWidth <= 0 || viewportHeight <= 0) {
    return 0;
  }
  return Math.min(viewportWidth / STORY_CANVAS_WIDTH, viewportHeight / STORY_CANVAS_HEIGHT);
}

type StoryFontDefinition = {
  googleFamily?: string;
  fallback: string;
  weights: readonly number[];
  license: "SIL Open Font License 1.1" | "System font";
  licenseUrl?: string;
};

const OFL = "https://openfontlicense.org/";
function googleFont(googleFamily: string, fallback: string, weights: readonly number[] = [400, 500, 600, 700, 800]): StoryFontDefinition {
  return { googleFamily, fallback, weights, license: "SIL Open Font License 1.1", licenseUrl: OFL };
}

export const STORY_FONT_REGISTRY: Record<StoryFontFamily, StoryFontDefinition> = {
  Geist: googleFont("Geist", "Arial, sans-serif"),
  Inter: googleFont("Inter", "Arial, sans-serif"),
  Newsreader: googleFont("Newsreader", "Georgia, serif"),
  Manrope: googleFont("Manrope", "Arial, sans-serif"),
  "Bricolage Grotesque": googleFont("Bricolage+Grotesque", "Arial, sans-serif"),
  Roboto: googleFont("Roboto", "Arial, sans-serif"),
  "Playfair Display": googleFont("Playfair+Display", "Georgia, serif"),
  Montserrat: googleFont("Montserrat", "Arial, sans-serif"),
  "DM Sans": googleFont("DM+Sans", "Arial, sans-serif"),
  "Barlow Condensed": googleFont("Barlow+Condensed", "Impact, sans-serif"),
  Barlow: googleFont("Barlow", "Arial, sans-serif"),
  "Space Grotesk": googleFont("Space+Grotesk", "Arial, sans-serif"),
  "IBM Plex Mono": googleFont("IBM+Plex+Mono", "Consolas, monospace"),
  "Cormorant Garamond": googleFont("Cormorant+Garamond", "Georgia, serif"),
  "Bebas Neue": googleFont("Bebas+Neue", "Impact, sans-serif"),
  Oswald: googleFont("Oswald", "Impact, sans-serif"),
  Lora: googleFont("Lora", "Georgia, serif"),
  "Libre Baskerville": googleFont("Libre+Baskerville", "Georgia, serif"),
  "Bodoni Moda": googleFont("Bodoni+Moda", "Georgia, serif"),
  "Noto Sans": googleFont("Noto+Sans", "Arial, sans-serif"),
  "Noto Serif": googleFont("Noto+Serif", "Georgia, serif"),
  "Noto Sans Devanagari": googleFont("Noto+Sans+Devanagari", "Noto Sans, sans-serif", [400, 500, 600, 700]),
  "Noto Serif Devanagari": googleFont("Noto+Serif+Devanagari", "Noto Serif, serif", [400, 500, 600, 700]),
  "Noto Sans Tamil": googleFont("Noto+Sans+Tamil", "Noto Sans, sans-serif", [400, 500, 600, 700]),
  "Noto Sans Telugu": googleFont("Noto+Sans+Telugu", "Noto Sans, sans-serif", [400, 500, 600, 700]),
  "Noto Sans Kannada": googleFont("Noto+Sans+Kannada", "Noto Sans, sans-serif", [400, 500, 600, 700]),
  "Noto Sans Malayalam": googleFont("Noto+Sans+Malayalam", "Noto Sans, sans-serif", [400, 500, 600, 700]),
  "Noto Sans Bengali": googleFont("Noto+Sans+Bengali", "Noto Sans, sans-serif", [400, 500, 600, 700]),
  "Noto Sans Gujarati": googleFont("Noto+Sans+Gujarati", "Noto Sans, sans-serif", [400, 500, 600, 700]),
  "Noto Sans Gurmukhi": googleFont("Noto+Sans+Gurmukhi", "Noto Sans, sans-serif", [400, 500, 600, 700]),
  "Noto Sans Oriya": googleFont("Noto+Sans+Oriya", "Noto Sans, sans-serif", [400, 500, 600, 700]),
  Poppins: googleFont("Poppins", "Arial, sans-serif"),
  Arial: { fallback: "sans-serif", weights: [400, 700], license: "System font" },
  Georgia: { fallback: "serif", weights: [400, 700], license: "System font" },
  "sans-serif": { fallback: "sans-serif", weights: [400, 700], license: "System font" },
};

const INDIAN_SCRIPT_FONT_FAMILIES: readonly [RegExp, StoryFontFamily][] = [
  [/\p{Script=Devanagari}/u, "Noto Sans Devanagari"],
  [/\p{Script=Tamil}/u, "Noto Sans Tamil"],
  [/\p{Script=Telugu}/u, "Noto Sans Telugu"],
  [/\p{Script=Kannada}/u, "Noto Sans Kannada"],
  [/\p{Script=Malayalam}/u, "Noto Sans Malayalam"],
  [/\p{Script=Bengali}/u, "Noto Sans Bengali"],
  [/\p{Script=Gujarati}/u, "Noto Sans Gujarati"],
  [/\p{Script=Gurmukhi}/u, "Noto Sans Gurmukhi"],
  [/\p{Script=Oriya}/u, "Noto Sans Oriya"],
];

export function storyFontFamiliesForText(value: string): StoryFontFamily[] {
  return INDIAN_SCRIPT_FONT_FAMILIES
    .filter(([script]) => script.test(value))
    .map(([, family]) => family);
}

export function storyFontStack(family: StoryFontFamily, primary = family): string {
  const definition = STORY_FONT_REGISTRY[family];
  return `${primary}, ${family.startsWith("Noto ") ? "" : '"Noto Sans Devanagari", "Noto Sans Tamil", "Noto Sans Telugu", "Noto Sans Kannada", "Noto Sans Malayalam", "Noto Sans Bengali", "Noto Sans Gujarati", "Noto Sans Gurmukhi", "Noto Sans Oriya", '}${definition.fallback}`;
}

export function storyGoogleFontsUrl(families: Iterable<StoryFontFamily>): string | undefined {
  const requested = new Set(families);
  const googleFamilies = Object.entries(STORY_FONT_REGISTRY)
    .filter(([family, definition]) => requested.has(family as StoryFontFamily) && definition.googleFamily)
    .map(([, definition]) =>
      `${definition.googleFamily}:wght@${definition.weights.join(";")}`,
    );
  return googleFamilies.length
    ? `https://fonts.googleapis.com/css2?${googleFamilies.map((family) => `family=${family}`).join("&")}&display=swap`
    : undefined;
}

export type StoryRenderElement = {
  source: StoryElement;
  bounds: { x: number; y: number; width: number; height: number };
  zIndex: number;
  opacity: number;
  rotation: number;
  text?: {
    value: string;
    fontFamily: StoryFontFamily;
    fontStack: string;
    fontSize: number;
    canvasFontSize: number;
    ampFontSizeVh: number;
    fontWeight: NonNullable<StoryElement["fontWeight"]>;
    lineHeight: number;
    letterSpacing: number;
    canvasLetterSpacing: number;
    ampLetterSpacingEm: number;
    padding: number;
    canvasPadding: number;
    ampPaddingEm: number;
    color: string;
    align: NonNullable<StoryElement["align"]>;
    backdropGradient?: NonNullable<StoryElement["backdropGradient"]>;
    ampShadow: string;
    canvasShadow: string;
  };
  image?: {
    src: string;
    placeholder: boolean;
    alt: string;
    attribution: string;
    fit: NonNullable<StoryElement["fit"]>;
    positionX: number;
    positionY: number;
    borderRadius: number;
    canvasBorderRadius: number;
    ampBorderRadiusVh: number;
  };
  shape?: {
    type: NonNullable<StoryElement["shape"]>;
    fill: string;
    fillOpacity: number;
    borderColor: string;
    borderWidth: number;
    canvasBorderWidth: number;
    ampBorderWidthVh: number;
    borderRadius: number;
    canvasBorderRadius: number;
    ampBorderRadiusVh: number;
    clipPath?: string;
  };
};

export type StoryRenderModel = {
  id: string;
  background: StorySlide["background"];
  backdrop?: StorySlide["backdrop"];
  elements: StoryRenderElement[];
};

export function resolveStoryRenderModel(slide: StorySlide): StoryRenderModel {
  const elements = [...slide.elements]
    .sort((a, b) => a.zIndex - b.zIndex)
    .map((source): StoryRenderElement => {
      const renderElement: StoryRenderElement = {
        source,
        bounds: { x: source.x, y: source.y, width: source.width, height: source.height },
        zIndex: source.zIndex,
        opacity: source.opacity ?? 1,
        rotation: source.rotation ?? 0,
      };

      if (source.type === "text") {
        const fontFamily = source.fontFamily ?? "Newsreader";
        const fontSize = source.fontSize ?? 30;
        const letterSpacing = source.letterSpacing ?? 0;
        const padding = source.padding ?? 3;
        renderElement.text = {
          value: source.text ?? "",
          fontFamily,
          fontStack: storyFontStack(fontFamily),
          fontSize,
          canvasFontSize: fontSize * STORY_CANVAS_SCALE,
          ampFontSizeVh: storyDesignUnitsToVh(fontSize),
          fontWeight: source.fontWeight ?? "600",
          lineHeight: source.lineHeight ?? 1.15,
          letterSpacing,
          canvasLetterSpacing: letterSpacing * STORY_CANVAS_SCALE,
          ampLetterSpacingEm: letterSpacing / fontSize,
          padding,
          canvasPadding: padding * STORY_CANVAS_SCALE,
          ampPaddingEm: padding / fontSize,
          color: source.color ?? "#ffffff",
          align: source.align ?? "left",
          backdropGradient: source.backdropGradient,
          ampShadow: "none",
          canvasShadow: "none",
        };
      } else if (source.type === "image") {
        const borderRadius = source.borderRadius ?? 0;
        renderElement.image = {
          src: source.src ?? "",
          placeholder: source.placeholder === true,
          alt: source.alt ?? "",
          attribution: source.attribution ?? "",
          fit: source.fit ?? "cover",
          positionX: source.imagePositionX ?? 50,
          positionY: source.imagePositionY ?? 50,
          borderRadius,
          canvasBorderRadius: borderRadius * STORY_CANVAS_SCALE,
          ampBorderRadiusVh: storyDesignUnitsToVh(borderRadius),
        };
      } else {
        const borderRadius = source.borderRadius ?? 8;
        const borderWidth = source.borderWidth ?? 0;
        const shapeType = source.shape ?? "rectangle";
        const clipPaths: Partial<Record<NonNullable<StoryElement["shape"]>, string>> = {
          triangle: "polygon(50% 0, 0 100%, 100% 100%)",
          diamond: "polygon(50% 0, 100% 50%, 50% 100%, 0 50%)",
          arrow: "polygon(0 25%, 65% 25%, 65% 0, 100% 50%, 65% 100%, 65% 75%, 0 75%)",
          star: "polygon(50% 0, 61% 35%, 98% 35%, 68% 57%, 79% 94%, 50% 72%, 21% 94%, 32% 57%, 2% 35%, 39% 35%)",
        };
        renderElement.shape = {
          type: shapeType,
          fill: source.fill ?? "#000000",
          fillOpacity: source.fillOpacity ?? 1,
          borderColor: source.borderColor ?? "#000000",
          borderWidth,
          canvasBorderWidth: borderWidth * STORY_CANVAS_SCALE,
          ampBorderWidthVh: storyDesignUnitsToVh(borderWidth),
          borderRadius,
          canvasBorderRadius: borderRadius * STORY_CANVAS_SCALE,
          ampBorderRadiusVh: storyDesignUnitsToVh(borderRadius),
          clipPath: clipPaths[shapeType],
        };
      }

      return renderElement;
    });

  return { id: slide.id, background: slide.background, backdrop: slide.backdrop, elements };
}
