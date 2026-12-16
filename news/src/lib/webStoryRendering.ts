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

const GOOGLE_FONT_FAMILIES: Partial<Record<StoryFontFamily, string>> = {
  Inter: "Inter",
  Newsreader: "Newsreader",
  Manrope: "Manrope",
  "Bricolage Grotesque": "Bricolage+Grotesque",
  Roboto: "Roboto",
  "Playfair Display": "Playfair+Display",
  Montserrat: "Montserrat",
  "Noto Sans": "Noto+Sans",
  Poppins: "Poppins",
};

const FONT_FALLBACKS: Record<StoryFontFamily, string> = {
  Inter: "Arial, sans-serif",
  Newsreader: "Georgia, serif",
  Manrope: "Arial, sans-serif",
  "Bricolage Grotesque": "Arial, sans-serif",
  Roboto: "Arial, sans-serif",
  "Playfair Display": "Georgia, serif",
  Montserrat: "Arial, sans-serif",
  "Noto Sans": "Arial, sans-serif",
  Poppins: "Arial, sans-serif",
  Arial: "sans-serif",
  Georgia: "serif",
  "sans-serif": "sans-serif",
};

export function storyFontStack(family: StoryFontFamily, primary = family): string {
  return `${primary}, ${FONT_FALLBACKS[family]}`;
}

export function storyGoogleFontsUrl(families: Iterable<StoryFontFamily>): string | undefined {
  const requested = new Set(families);
  const googleFamilies = Object.entries(GOOGLE_FONT_FAMILIES)
    .filter(([family]) => requested.has(family as StoryFontFamily))
    .map(([, family]) => `${family}:wght@400;500;600;700;800`);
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
    borderRadius: number;
    canvasBorderRadius: number;
    ampBorderRadiusVh: number;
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
          ampShadow: `0 ${2 / fontSize}em ${6 / fontSize}em rgba(0,0,0,.4)`,
          canvasShadow: `0 ${2 * STORY_CANVAS_SCALE}px ${6 * STORY_CANVAS_SCALE}px rgba(0,0,0,.4)`,
        };
      } else if (source.type === "image") {
        const borderRadius = source.borderRadius ?? 0;
        renderElement.image = {
          src: source.src ?? "",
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
        renderElement.shape = {
          type: source.shape ?? "rectangle",
          fill: source.fill ?? "#000000",
          borderRadius,
          canvasBorderRadius: borderRadius * STORY_CANVAS_SCALE,
          ampBorderRadiusVh: storyDesignUnitsToVh(borderRadius),
        };
      }

      return renderElement;
    });

  return { id: slide.id, background: slide.background, backdrop: slide.backdrop, elements };
}
