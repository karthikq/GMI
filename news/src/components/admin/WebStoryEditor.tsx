"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import FeatureImagePicker, { type PickedImage } from "@/components/FeatureImagePicker";
import TemplateRenderer from "@/components/admin/web-stories/TemplateRenderer";
import StorySlideRenderer from "@/components/web-stories/StorySlideRenderer";
import WebStoryPlayer from "@/components/web-stories/WebStoryPlayer";
import type { Section } from "@/lib/api";
import {
  storySlug,
} from "@/lib/webStoryAmp";
import {
  fitStoryCanvasScale,
  resolveStoryRenderModel,
  storyGoogleFontsUrl,
  STORY_CANVAS_HEIGHT,
  STORY_CANVAS_SCALE,
  STORY_CANVAS_WIDTH,
  STORY_CREDIT_FONT_SIZE,
  STORY_FONT_REGISTRY,
  storyFontFamiliesForText,
} from "@/lib/webStoryRendering";
import type { StoryElement, StoryFontFamily, StorySlide, StoryStatus } from "@/lib/webStories";
import {
  applyTemplateLayout,
  applyTemplateTheme,
  createTemplateSlide,
  createTemplateSlides,
  createTemplateSnapshot,
  STORY_LAYOUTS,
  STORY_LAYOUT_OPTIONS,
  STORY_TEMPLATE_CATEGORIES,
  STORY_TEMPLATE_REGISTRY,
  type StoryLayoutId,
  type StoryTemplate,
} from "@/lib/webStoryTemplates";

type StoryDraft = {
  title: string;
  slug: string;
  description: string;
  deskId: string;
  deskSlug: string;
  subsectionId?: string;
  tags: string[];
  language: string;
  relatedArticleIds: string[];
  posters: { portrait: string; square: string; landscape: string };
  publisherLogo: string;
  slides: StorySlide[];
  templateSnapshot?: { id: string; version: number; configuration: Record<string, unknown> } | null;
  seo: { title: string; description: string };
  featured: boolean;
};

const STORY_SHAPE_TYPES = ["rectangle", "circle", "ellipse", "line", "triangle", "diamond", "arrow", "star"] as const;
const SAVED_SHAPES_STORAGE_KEY = "gmi:web-story-saved-shapes:v1";
const SAVED_SHAPES_CHANGE_EVENT = "gmi-web-story-saved-shapes-change";
const SAVED_SHAPES_STORAGE_ERROR = "\u0000storage-error";
const SAVED_TEXT_STYLES_STORAGE_KEY = "gmi:web-story-saved-text-styles:v1";
const SAVED_TEXT_STYLES_CHANGE_EVENT = "gmi-web-story-saved-text-styles-change";
type SavedShapePreset = {
  id: string;
  name: string;
  shape: NonNullable<StoryElement["shape"]>;
  fill: string;
  fillOpacity: number;
  borderColor: string;
  borderWidth: number;
  borderRadius: number;
  opacity: number;
  rotation: number;
  width: number;
  height: number;
};
type SavedTextStylePreset = {
  id: string;
  name: string;
  fontFamily: StoryFontFamily;
  fontSize: number;
  fontWeight: NonNullable<StoryElement["fontWeight"]>;
  lineHeight: number;
  letterSpacing: number;
  padding: number;
  color: string;
  align: NonNullable<StoryElement["align"]>;
  backdropGradient?: NonNullable<StoryElement["backdropGradient"]>;
  opacity: number;
  rotation: number;
};

function cleanSavedShapePreset(value: unknown): SavedShapePreset | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "string" || typeof raw.name !== "string" ||
      typeof raw.shape !== "string" || !STORY_SHAPE_TYPES.includes(raw.shape as SavedShapePreset["shape"]) ||
      typeof raw.fill !== "string" || !/^#[\da-f]{6}$/i.test(raw.fill) ||
      typeof raw.borderColor !== "string" || !/^#[\da-f]{6}$/i.test(raw.borderColor)) return null;
  const numberInRange = (input: unknown, min: number, max: number): input is number =>
    typeof input === "number" && Number.isFinite(input) && input >= min && input <= max;
  if (!numberInRange(raw.fillOpacity, 0, 1) || !numberInRange(raw.borderWidth, 0, 20) ||
      !numberInRange(raw.borderRadius, 0, 100) || !numberInRange(raw.opacity, 0, 1) ||
      !numberInRange(raw.rotation, -180, 180) || !numberInRange(raw.width, 2, 100) ||
      !numberInRange(raw.height, 2, 100)) return null;
  return {
    id: raw.id,
    name: raw.name.slice(0, 50),
    shape: raw.shape as SavedShapePreset["shape"],
    fill: raw.fill,
    fillOpacity: raw.fillOpacity,
    borderColor: raw.borderColor,
    borderWidth: raw.borderWidth,
    borderRadius: raw.borderRadius,
    opacity: raw.opacity,
    rotation: raw.rotation,
    width: raw.width,
    height: raw.height,
  };
}

function subscribeSavedShapePresets(callback: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === SAVED_SHAPES_STORAGE_KEY || event.key === null) callback();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(SAVED_SHAPES_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(SAVED_SHAPES_CHANGE_EVENT, callback);
  };
}

function getSavedShapePresetsSnapshot() {
  try {
    return window.localStorage.getItem(SAVED_SHAPES_STORAGE_KEY) ?? "[]";
  } catch {
    return SAVED_SHAPES_STORAGE_ERROR;
  }
}

function getServerSavedShapePresetsSnapshot() {
  return "[]";
}

function writeSavedShapePresets(presets: SavedShapePreset[]) {
  try {
    window.localStorage.setItem(SAVED_SHAPES_STORAGE_KEY, JSON.stringify(presets));
    window.dispatchEvent(new Event(SAVED_SHAPES_CHANGE_EVENT));
    return true;
  } catch {
    return false;
  }
}

function cleanSavedTextStylePreset(value: unknown): SavedTextStylePreset | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "string" || typeof raw.name !== "string" ||
      typeof raw.fontFamily !== "string" || !STORY_FONT_OPTIONS.includes(raw.fontFamily as StoryFontFamily) ||
      typeof raw.fontWeight !== "string" || !["400", "500", "600", "700", "800"].includes(raw.fontWeight) ||
      typeof raw.align !== "string" || !["left", "center", "right"].includes(raw.align) ||
      typeof raw.color !== "string" || !/^#[\da-f]{6}$/i.test(raw.color) ||
      (raw.backdropGradient !== undefined && raw.backdropGradient !== "top" && raw.backdropGradient !== "bottom")) return null;
  const numberInRange = (input: unknown, min: number, max: number): input is number =>
    typeof input === "number" && Number.isFinite(input) && input >= min && input <= max;
  if (!numberInRange(raw.fontSize, 12, 72) || !numberInRange(raw.lineHeight, 0.8, 2.5) ||
      !numberInRange(raw.letterSpacing, -5, 20) || !numberInRange(raw.padding, 0, 100) ||
      !numberInRange(raw.opacity, 0, 1) || !numberInRange(raw.rotation, -180, 180)) return null;
  return {
    id: raw.id,
    name: raw.name.slice(0, 50),
    fontFamily: raw.fontFamily as StoryFontFamily,
    fontSize: raw.fontSize,
    fontWeight: raw.fontWeight as SavedTextStylePreset["fontWeight"],
    lineHeight: raw.lineHeight,
    letterSpacing: raw.letterSpacing,
    padding: raw.padding,
    color: raw.color,
    align: raw.align as SavedTextStylePreset["align"],
    ...(raw.backdropGradient ? { backdropGradient: raw.backdropGradient } : {}),
    opacity: raw.opacity,
    rotation: raw.rotation,
  };
}

function subscribeSavedTextStyles(callback: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === SAVED_TEXT_STYLES_STORAGE_KEY || event.key === null) callback();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(SAVED_TEXT_STYLES_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(SAVED_TEXT_STYLES_CHANGE_EVENT, callback);
  };
}

function getSavedTextStylesSnapshot() {
  try {
    return window.localStorage.getItem(SAVED_TEXT_STYLES_STORAGE_KEY) ?? "[]";
  } catch {
    return SAVED_SHAPES_STORAGE_ERROR;
  }
}

function writeSavedTextStyles(presets: SavedTextStylePreset[]) {
  try {
    window.localStorage.setItem(SAVED_TEXT_STYLES_STORAGE_KEY, JSON.stringify(presets));
    window.dispatchEvent(new Event(SAVED_TEXT_STYLES_CHANGE_EVENT));
    return true;
  } catch {
    return false;
  }
}

const defaultSlide = (id = crypto.randomUUID()): StorySlide => ({
  id,
  order: 0,
  background: { type: "gradient", color: "#171717", gradientStart: "#171717", gradientEnd: "#C81035", fit: "cover", positionX: 50, positionY: 50, alt: "" },
  duration: 8,
  accessibility: { label: "", description: "" },
  elements: [],
});

function orderSlides(slides: StorySlide[]): StorySlide[] {
  return slides.map((slide, index) => slide.order === index ? slide : { ...slide, order: index });
}

function StudioCloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

const freshDraft = (deskSlug = ""): StoryDraft => ({
  title: "",
  slug: "",
  description: "",
  deskId: "",
  deskSlug,
  subsectionId: "",
  tags: [],
  language: "en",
  relatedArticleIds: [],
  posters: { portrait: "", square: "", landscape: "" },
  publisherLogo: "/logo.png",
  slides: [defaultSlide()],
  seo: { title: "", description: "" },
  featured: false,
});

const STORY_FONT_OPTIONS = Object.keys(STORY_FONT_REGISTRY) as StoryFontFamily[];

const TemplateCard = memo(function TemplateCard({
  template,
  favourite,
  onPreview,
  onToggleFavourite,
}: {
  template: StoryTemplate;
  favourite: boolean;
  onPreview: (template: StoryTemplate) => void;
  onToggleFavourite: (templateId: string) => void;
}) {
  const previewSlide = useMemo(
    () => createTemplateSlide(
      template,
      template.defaultSlideLayouts[0],
      0,
      template.editorial ? "" : "A story headline",
    ),
    [template],
  );
  return (
    <article className="story-template-card" style={{ borderTopColor: template.editorial?.accent ?? template.palette.accent }}>
      <button type="button" className="story-template-preview" onClick={() => onPreview(template)}
        aria-label={`Preview ${template.name}`}>
        <TemplateRenderer slide={previewSlide} />
      </button>
      <div className="story-template-card-copy">
        <strong>{template.name}</strong>
        <small>{template.category} · {template.defaultSlideLayouts.length} slides</small>
        <button type="button" className="story-template-favourite" aria-pressed={favourite}
          aria-label={`${favourite ? "Remove" : "Add"} ${template.name} ${favourite ? "from" : "to"} favourites`}
          onClick={() => onToggleFavourite(template.id)}>{favourite ? "★" : "☆"}</button>
      </div>
      <p>{template.description}</p>
      <button type="button" className="studio-wide-button secondary" onClick={() => onPreview(template)}>Preview template</button>
    </article>
  );
});

const StoryboardSlideCard = memo(function StoryboardSlideCard({
  slide,
  index,
  slideCount,
  selected,
  onSelect,
  onDuplicate,
  onDelete,
  onMoveLeft,
  onMoveRight,
  onReorder,
  onCopy,
  onPaste,
  onOpenSettings,
}: {
  slide: StorySlide;
  index: number;
  slideCount: number;
  selected: boolean;
  onSelect: (slideId: string) => void;
  onDuplicate: (slideId: string) => void;
  onDelete: (slideId: string) => void;
  onMoveLeft: (slideId: string) => void;
  onMoveRight: (slideId: string) => void;
  onReorder: (fromId: string, toId: string) => void;
  onCopy: (slideId: string) => void;
  onPaste: (slideId: string) => void;
  onOpenSettings: (slideId: string) => void;
}) {
  const title = slide.elements.find((element) => element.type === "text")?.text?.replace(/\s+/g, " ").trim()
    || `Slide ${index + 1}`;
  const runAction = (event: React.MouseEvent<HTMLButtonElement>, action: () => void) => {
    event.currentTarget.closest("details")?.removeAttribute("open");
    action();
  };

  return (
    <div className={`studio-timeline-card${index === slideCount - 1 && index > 0 ? " menu-align-end" : ""}`}>
      <button
        type="button"
        draggable
        className={`studio-timeline-slide${selected ? " active" : ""}`}
        aria-label={`Select slide ${index + 1}: ${title}`}
        aria-pressed={selected}
        onClick={() => onSelect(slide.id)}
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/plain", slide.id);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
        }}
        onDrop={(event) => {
          event.preventDefault();
          const draggedSlideId = event.dataTransfer.getData("text/plain");
          if (draggedSlideId) onReorder(draggedSlideId, slide.id);
        }}
      >
        <TemplateRenderer slide={slide} />
        <span className="studio-slide-number">{index + 1}</span>
        <span className="studio-slide-duration">{slide.duration}s</span>
        <small title={title}>{title}</small>
      </button>
      <details
        className="studio-slide-actions"
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.removeAttribute("open");
          event.currentTarget.querySelector("summary")?.focus();
        }}
      >
        <summary aria-label={`Actions for slide ${index + 1}`} title="Slide actions">⋯</summary>
        <button
          type="button"
          className="studio-slide-actions-backdrop"
          aria-label="Close slide actions"
          onClick={(event) => event.currentTarget.closest("details")?.removeAttribute("open")}
        />
        <div className="studio-slide-actions-menu">
          <button type="button" onClick={(event) => runAction(event, () => onOpenSettings(slide.id))}>Slide settings</button>
          <button type="button" onClick={(event) => runAction(event, () => onDuplicate(slide.id))}>Duplicate</button>
          <button type="button" onClick={(event) => runAction(event, () => onCopy(slide.id))}>Copy slide</button>
          <button type="button" onClick={(event) => runAction(event, () => onPaste(slide.id))}>Paste slide</button>
          <button type="button" disabled={index === 0} onClick={(event) => runAction(event, () => onMoveLeft(slide.id))}>Move up</button>
          <button type="button" disabled={index === slideCount - 1} onClick={(event) => runAction(event, () => onMoveRight(slide.id))}>Move down</button>
          <button type="button" className="danger" disabled={slideCount <= 1}
            onClick={(event) => runAction(event, () => onDelete(slide.id))}>Delete</button>
        </div>
      </details>
    </div>
  );
});

function checkImageAsset(
  url: string,
  label: string,
  minimumDimensions?: { width: number; height: number },
): Promise<string | null> {
  if (!url) return Promise.resolve(`${label} image is required.`);
  return new Promise((resolve) => {
    const image = new Image();
    const timeout = window.setTimeout(() => resolve(`${label} image could not be checked in time.`), 10_000);
    image.onload = () => {
      window.clearTimeout(timeout);
      resolve(!minimumDimensions ||
        (image.naturalWidth >= minimumDimensions.width && image.naturalHeight >= minimumDimensions.height)
        ? null
        : `${label} must be at least ${minimumDimensions.width}×${minimumDimensions.height}px (found ${image.naturalWidth}×${image.naturalHeight}px).`);
    };
    image.onerror = () => {
      window.clearTimeout(timeout);
      resolve(`${label} image could not be loaded.`);
    };
    image.src = url;
  });
}

function toDraft(value: Record<string, unknown> | null | undefined, desks: Section[], initialDeskSlug = ""): StoryDraft {
  if (!value) return freshDraft(initialDeskSlug);
  const deskSlug = String(value.deskSlug ?? "");
  return {
    title: String(value.title ?? ""),
    slug: String(value.slug ?? ""),
    description: String(value.description ?? ""),
    deskId: String(value.deskId ?? "") || desks.find((desk) => desk.slug === deskSlug)?.id || "",
    deskSlug,
    subsectionId: typeof value.subsectionId === "string" ? value.subsectionId : "",
    tags: Array.isArray(value.tags) ? value.tags.filter((tag): tag is string => typeof tag === "string") : [],
    language: String(value.language ?? "en"),
    relatedArticleIds: Array.isArray(value.relatedArticleIds) ? value.relatedArticleIds.filter((id): id is string => typeof id === "string") : [],
    posters: (value.posters as StoryDraft["posters"]) ?? { portrait: "", square: "", landscape: "" },
    publisherLogo: String(value.publisherLogo ?? "/logo.png"),
    slides: Array.isArray(value.slides) ? value.slides as StorySlide[] : [defaultSlide()],
    ...(value.templateSnapshot && typeof value.templateSnapshot === "object"
      ? { templateSnapshot: value.templateSnapshot as StoryDraft["templateSnapshot"] } : {}),
    seo: (value.seo as StoryDraft["seo"]) ?? { title: "", description: "" },
    featured: value.featured === true,
  };
}

export default function WebStoryEditor({
  initial,
  storyId,
  desks,
  role,
  articleSlug,
  discoveryId,
  returnTo,
  initialDeskSlug,
}: {
  initial?: Record<string, unknown> | null;
  storyId?: string;
  desks: Section[];
  role: string;
  articleSlug?: string;
  discoveryId?: string;
  returnTo?: string;
  initialDeskSlug?: string;
}) {
  const router = useRouter();
  const studioRef = useRef<HTMLDivElement>(null);
  const canvasViewportRef = useRef<HTMLDivElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const suppressStoryboardClickRef = useRef(false);
  const copiedSlideRef = useRef<StorySlide | null>(null);
  const settingsTabsRef = useRef<HTMLDivElement>(null);
  const inspectorContentRef = useRef<HTMLDivElement>(null);
  const settingsTabsDragRef = useRef<{ pointerId: number; startX: number; startScrollLeft: number; moved: boolean } | null>(null);
  const suppressSettingsTabClickRef = useRef(false);
  const [story, setStory] = useState<StoryDraft>(() => toDraft(initial, desks, initialDeskSlug));
  const storyRef = useRef(story);
  const recordIdRef = useRef(storyId ?? "");
  const didUpdateRouteRef = useRef(Boolean(storyId));
  const editRevisionRef = useRef(0);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const activeSaveCountRef = useRef(0);
  const initialModifiedAt = initial?.modifiedAt instanceof Date
    ? initial.modifiedAt.getTime()
    : typeof initial?.modifiedAt === "string" ? Date.parse(initial.modifiedAt) : Number.NaN;
  const savedRevisionRef = useRef<number | null>(Number.isFinite(initialModifiedAt) ? initialModifiedAt : null);
  const [storyStatus, setStoryStatus] = useState<StoryStatus>(
    initial?.status === "pending" || initial?.status === "rejected" || initial?.status === "approved" ||
      initial?.status === "published" || initial?.status === "unpublished"
      ? initial.status
      : "draft",
  );
  const [recordId, setRecordId] = useState(storyId ?? "");
  const [slideIndex, setSlideIndex] = useState(0);
  const [selectedElementId, setSelectedElementId] = useState("");
  const [templateId, setTemplateId] = useState(() => {
    const snapshot = initial?.templateSnapshot;
    return snapshot && typeof snapshot === "object" && "id" in snapshot && typeof snapshot.id === "string"
      ? snapshot.id : "the-editorial";
  });
  const [templateSearch, setTemplateSearch] = useState("");
  const [templateCategory, setTemplateCategory] = useState<string>("All");
  const [templateShelf, setTemplateShelf] = useState<"all" | "recent" | "favourites">("all");
  const [templateFavorites, setTemplateFavorites] = useState<string[]>([]);
  const [recentTemplates, setRecentTemplates] = useState<string[]>([]);
  const savedShapeSnapshot = useSyncExternalStore(
    subscribeSavedShapePresets,
    getSavedShapePresetsSnapshot,
    getServerSavedShapePresetsSnapshot,
  );
  const savedShapeState = useMemo(() => {
    if (savedShapeSnapshot === SAVED_SHAPES_STORAGE_ERROR) {
      return { presets: [] as SavedShapePreset[], error: "Saved shapes could not be read from browser storage." };
    }
    try {
      const parsed: unknown = JSON.parse(savedShapeSnapshot);
      if (!Array.isArray(parsed)) {
        return { presets: [] as SavedShapePreset[], error: "Saved shapes have an invalid storage format." };
      }
      const presets = parsed.map(cleanSavedShapePreset).filter((preset): preset is SavedShapePreset => preset !== null);
      return {
        presets,
        error: presets.length === parsed.length ? "" : "Some saved shapes were invalid and have been ignored.",
      };
    } catch {
      return { presets: [] as SavedShapePreset[], error: "Saved shapes have invalid stored data." };
    }
  }, [savedShapeSnapshot]);
  const savedShapePresets = savedShapeState.presets;
  const savedTextStylesSnapshot = useSyncExternalStore(
    subscribeSavedTextStyles,
    getSavedTextStylesSnapshot,
    getServerSavedShapePresetsSnapshot,
  );
  const savedTextStylesState = useMemo(() => {
    if (savedTextStylesSnapshot === SAVED_SHAPES_STORAGE_ERROR) {
      return { presets: [] as SavedTextStylePreset[], error: "Saved text styles could not be read from browser storage." };
    }
    try {
      const parsed: unknown = JSON.parse(savedTextStylesSnapshot);
      if (!Array.isArray(parsed)) {
        return { presets: [] as SavedTextStylePreset[], error: "Saved text styles have an invalid storage format." };
      }
      const presets = parsed.map(cleanSavedTextStylePreset).filter((preset): preset is SavedTextStylePreset => preset !== null);
      return {
        presets,
        error: presets.length === parsed.length ? "" : "Some saved text styles were invalid and have been ignored.",
      };
    } catch {
      return { presets: [] as SavedTextStylePreset[], error: "Saved text styles have invalid stored data." };
    }
  }, [savedTextStylesSnapshot]);
  const savedTextStyles = savedTextStylesState.presets;
  const [templatePreview, setTemplatePreview] = useState<StoryTemplate | null>(null);
  const [templatePreviewIndex, setTemplatePreviewIndex] = useState(0);
  const [themeConfirmation, setThemeConfirmation] = useState<{
    template: StoryTemplate;
    scope: "slide" | "story";
  } | null>(null);
  const [selectedLayout, setSelectedLayout] = useState<StoryLayoutId>("cover");
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<"info" | "error">("info");
  const [showMetadataErrors, setShowMetadataErrors] = useState(false);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [ampValidationStatus, setAmpValidationStatus] = useState<"not-run" | "valid" | "invalid">("not-run");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [showProperties, setShowProperties] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<"content" | "media" | "style" | "layers" | "animation">("content");
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showExportDialog, setShowExportDialog] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [devicePreview, setDevicePreview] = useState(false);
  const [timelineExpanded, setTimelineExpanded] = useState(true);
  const [settingsTabsDragging, setSettingsTabsDragging] = useState(false);
  const [settingsTabsCanScrollLeft, setSettingsTabsCanScrollLeft] = useState(false);
  const [settingsTabsCanScrollRight, setSettingsTabsCanScrollRight] = useState(false);
  const [debugMode, setDebugMode] = useState(false);
  const [loadedStoryFontStylesheet, setLoadedStoryFontStylesheet] = useState("");
  const [activeTool, setActiveTool] = useState<"templates" | "text" | "media" | "shapes" | "backgrounds" | "layers" | "animations" | "settings" | null>(null);
  const [settingsTab, setSettingsTab] = useState<"general" | "editorial" | "posters" | "seo" | "publishing">("general");
  const [zoom, setZoom] = useState<number | "fit">("fit");
  const [canvasViewportSize, setCanvasViewportSize] = useState({ width: 0, height: 0 });
  const [showPublishing, setShowPublishing] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [assetChecksPending, setAssetChecksPending] = useState(false);
  const [assetCheckErrors, setAssetCheckErrors] = useState<string[]>([]);
  const [overflowingTextIds, setOverflowingTextIds] = useState<string[]>([]);
  const [fullscreen, setFullscreen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<"background" | "portrait" | "square" | "landscape" | "publisher-logo" | "element" | "replace-element">("background");
  const [lastFreeImageSearchQuery, setLastFreeImageSearchQuery] = useState("");
  const reportMessage = useCallback((text: string, type: "info" | "error" = "info") => {
    setMessage(text);
    setMessageType(type);
  }, []);
  const selectInspectorTab = useCallback((tab: "content" | "media" | "style" | "layers" | "animation") => {
    setInspectorTab(tab);
    window.requestAnimationFrame(() => {
      const content = inspectorContentRef.current;
      if (content) content.scrollTo({ top: 0, behavior: "smooth" });
    });
  }, []);
  const history = useRef<StoryDraft[]>([]);
  const future = useRef<StoryDraft[]>([]);
  const [historyDepth, setHistoryDepth] = useState(0);
  const [futureDepth, setFutureDepth] = useState(0);
  const drag = useRef<{
    id: string;
    pointer: number;
    x: number;
    y: number;
    originX: number;
    originY: number;
    width: number;
    height: number;
    overflowX: number;
    overflowY: number;
    mode: "move" | "resize" | "pan-image";
  } | null>(null);
  const generated = useRef(false);
  const slugEdited = useRef(Boolean(storyId));
  const currentSlide = story.slides[slideIndex] ?? story.slides[0];
  const selectedTemplate = STORY_TEMPLATE_REGISTRY.find((item) => item.id === templateId) ?? STORY_TEMPLATE_REGISTRY[0];
  const renderModel = resolveStoryRenderModel(currentSlide);
  const selectedElement = currentSlide?.elements.find((item) => item.id === selectedElementId);
  const fitScale = fitStoryCanvasScale(canvasViewportSize.width, canvasViewportSize.height);
  const canvasScale = zoom === "fit" ? fitScale : zoom / 100;
  const canvasWidth = STORY_CANVAS_WIDTH * canvasScale;
  const canvasHeight = STORY_CANVAS_HEIGHT * canvasScale;
  const canvasOverflows = zoom !== "fit" && canvasScale > fitScale;
  const resolvedDeskId = story.deskId || desks.find((desk) => desk.slug === story.deskSlug)?.id || "";
  const visibleTemplates = useMemo(() => STORY_TEMPLATE_REGISTRY.filter((template) => {
    const query = templateSearch.trim().toLocaleLowerCase();
    return (!query || `${template.name} ${template.description} ${template.category}`.toLocaleLowerCase().includes(query)) &&
      (templateCategory === "All" || template.category === templateCategory) &&
      (templateShelf === "all" ||
        (templateShelf === "recent" ? recentTemplates.includes(template.id) : templateFavorites.includes(template.id)));
  }), [recentTemplates, templateCategory, templateFavorites, templateSearch, templateShelf]);
  const templatePreviewSlide = useMemo(() => templatePreview
    ? createTemplateSlide(
        templatePreview,
        templatePreview.defaultSlideLayouts[templatePreviewIndex] ?? templatePreview.defaultSlideLayouts[0],
        templatePreviewIndex,
        templatePreview.editorial ? "" : "A story headline",
      )
    : null, [templatePreview, templatePreviewIndex]);
  const storyFonts = Array.from(new Set<StoryFontFamily>([
    ...story.slides.flatMap((slide) => slide.elements
      .filter((element) => element.type === "text")
      .flatMap((element) => [
        element.fontFamily ?? "Newsreader",
        ...storyFontFamiliesForText(element.text ?? ""),
      ])),
    ...(activeTool === "templates" ? visibleTemplates.flatMap((template) => [template.headingFont, template.bodyFont]) : []),
  ]));
  const storyFontStylesheet = storyGoogleFontsUrl(storyFonts);
  const storyFontsReady = !storyFontStylesheet || loadedStoryFontStylesheet === storyFontStylesheet;

  useEffect(() => {
    if (process.env.NODE_ENV === "production" || new URLSearchParams(window.location.search).get("debug") !== "1") return;
    const frame = window.requestAnimationFrame(() => setDebugMode(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useLayoutEffect(() => {
    storyRef.current = story;
  }, [story]);

  useEffect(() => {
    if (!storyFontStylesheet) return;
    let active = true;
    let link = document.head.querySelector<HTMLLinkElement>('link[data-web-story-fonts="true"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "stylesheet";
      link.dataset.webStoryFonts = "true";
      document.head.append(link);
    }
    const markReady = () => {
      if (link?.href !== storyFontStylesheet) return;
      void document.fonts.ready.then(() => {
        if (active && link?.href === storyFontStylesheet) setLoadedStoryFontStylesheet(storyFontStylesheet);
      });
    };
    const markFallbackReady = () => {
      if (active && link?.href === storyFontStylesheet) setLoadedStoryFontStylesheet(storyFontStylesheet);
    };
    link.addEventListener("load", markReady);
    link.addEventListener("error", markFallbackReady);
    if (link.href === storyFontStylesheet && link.sheet) markReady();
    else link.href = storyFontStylesheet;
    return () => {
      active = false;
      link?.removeEventListener("load", markReady);
      link?.removeEventListener("error", markFallbackReady);
    };
  }, [storyFontStylesheet]);

  useEffect(() => () => {
    document.head.querySelector('link[data-web-story-fonts="true"]')?.remove();
  }, []);

  useEffect(() => {
    const viewport = canvasViewportRef.current;
    if (!viewport) return;
    const measure = () => {
      const { width, height } = viewport.getBoundingClientRect();
      const styles = window.getComputedStyle(viewport);
      setCanvasViewportSize({
        width: Math.max(0, width - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight)),
        height: Math.max(0, height - parseFloat(styles.paddingTop) - parseFloat(styles.paddingBottom)),
      });
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      setCanvasViewportSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    timelineRef.current?.querySelector<HTMLElement>(".studio-timeline-slide.active")
      ?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }, [slideIndex]);

  const updateSettingsTabsScroll = useCallback(() => {
    const tabs = settingsTabsRef.current;
    if (!tabs) return;
    setSettingsTabsCanScrollLeft(tabs.scrollLeft > 1);
    setSettingsTabsCanScrollRight(tabs.scrollWidth - tabs.clientWidth - tabs.scrollLeft > 1);
  }, []);

  useEffect(() => {
    if (activeTool !== "settings") return;
    const tabs = settingsTabsRef.current;
    if (!tabs) return;
    updateSettingsTabsScroll();
    tabs.addEventListener("scroll", updateSettingsTabsScroll, { passive: true });
    window.addEventListener("resize", updateSettingsTabsScroll);
    const observer = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(updateSettingsTabsScroll);
    observer?.observe(tabs);
    return () => {
      tabs.removeEventListener("scroll", updateSettingsTabsScroll);
      window.removeEventListener("resize", updateSettingsTabsScroll);
      observer?.disconnect();
    };
  }, [activeTool, updateSettingsTabsScroll]);

  const updateStory = useCallback((mutate: (current: StoryDraft) => StoryDraft, remember = true) => {
    editRevisionRef.current += 1;
    const current = storyRef.current;
    if (remember) {
      history.current.push(current);
      if (history.current.length > 40) history.current.shift();
      future.current = [];
      setHistoryDepth(history.current.length);
      setFutureDepth(0);
    }
    const next = mutate(current);
    storyRef.current = next;
    setStory(next);
    setDirty(true);
  }, []);
  const updateTitle = (title: string) => updateStory((current) => ({
    ...current,
    title,
    ...(!recordId && !slugEdited.current ? { slug: storySlug(title) } : {}),
  }));
  const updateSlug = (slug: string) => {
    slugEdited.current = true;
    updateStory((current) => ({ ...current, slug: storySlug(slug) }));
  };

  const replaceSlide = (mutate: (slide: StorySlide) => StorySlide, remember = true) => {
    updateStory((current) => ({
      ...current,
      slides: current.slides.map((slide, index) => index === slideIndex ? mutate(slide) : slide),
    }), remember);
  };
  const updateElement = (id: string, changes: Partial<StoryElement>, remember = true) => {
    replaceSlide((slide) => ({
      ...slide,
      elements: slide.elements.map((element) => element.id === id ? { ...element, ...changes } : element),
    }), remember);
  };

  const markTemplateUsed = (template: StoryTemplate) => {
    setTemplateId(template.id);
    setRecentTemplates((current) => [template.id, ...current.filter((id) => id !== template.id)].slice(0, 12));
  };
  const toggleTemplateFavourite = (id: string) => setTemplateFavorites((current) =>
    current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
  );
  const applyTheme = (template: StoryTemplate, scope: "slide" | "story") => {
    setThemeConfirmation({ template, scope });
  };
  const confirmApplyTheme = () => {
    if (!themeConfirmation) return;
    const { template, scope } = themeConfirmation;
    markTemplateUsed(template);
    updateStory((current) => ({
      ...current,
      slides: scope === "slide"
        ? current.slides.map((slide, index) => index === slideIndex
          ? applyTemplateTheme([slide], template)[0]
          : slide)
        : applyTemplateTheme(current.slides, template),
      templateSnapshot: createTemplateSnapshot(template),
    }));
    setThemeConfirmation(null);
    reportMessage(`${template.name} applied. Existing story content and editorial status were preserved.`);
  };
  const applyLayout = (template: StoryTemplate, layoutId: StoryLayoutId) => {
    const layout = STORY_LAYOUTS.find((item) => item.id === layoutId);
    if (!layout) return;
    const counts = currentSlide.elements.reduce<Record<string, number>>((result, element) => {
      result[element.type] = (result[element.type] ?? 0) + 1;
      return result;
    }, {});
    const slots = layout.placeholders.reduce<Record<string, number>>((result, placeholder) => {
      result[placeholder.type] = (result[placeholder.type] ?? 0) + 1;
      return result;
    }, {});
    const unmatched = Object.entries(counts).reduce((total, [type, count]) => total + Math.max(0, count - (slots[type] ?? 0)), 0);
    if (unmatched && !window.confirm(`${unmatched} existing element${unmatched === 1 ? "" : "s"} won't have a matching placeholder. They will remain at their current positions and won't be deleted. Apply this layout?`)) return;
    markTemplateUsed(template);
    updateStory((current) => ({
      ...current,
      slides: current.slides.map((slide, index) => index === slideIndex
        ? applyTemplateLayout(slide, template, layoutId)
        : slide),
      templateSnapshot: createTemplateSnapshot(template),
    }));
    setSelectedElementId("");
    reportMessage(`${layout.name} layout applied. Existing unmatched elements remain editable.`);
  };
  const createStoryFromTemplate = (template: StoryTemplate) => {
    const hasExistingContent = storyRef.current.slides.some((slide) =>
      slide.elements.some((element) => element.type === "image" || (element.type === "text" && element.text?.trim())),
    );
    if (hasExistingContent && !window.confirm("Replace the current story slides with this template? Existing media and text on replaced slides will be removed.")) return;
    markTemplateUsed(template);
    updateStory((current) => ({
      ...current,
      slides: orderSlides(createTemplateSlides(template, current.title)),
      templateSnapshot: createTemplateSnapshot(template),
    }));
    setSlideIndex(0);
    setSelectedElementId("");
    setTemplatePreview(null);
    reportMessage(`${template.name} story created with editable slides.`);
  };
  const createBlankStory = () => {
    if (storyRef.current.slides.some((slide) => slide.elements.length > 0) &&
        !window.confirm("Start with a blank slide? Existing elements will be removed.")) return;
    updateStory((current) => ({ ...current, slides: [defaultSlide()], templateSnapshot: null }));
    setSlideIndex(0);
    setSelectedElementId("");
    setTemplatePreview(null);
    reportMessage("Blank slide ready. Add text or media to begin.");
  };

  const save = useCallback(async (silent = false) => {
    const snapshot = storyRef.current;
    const snapshotDeskId = snapshot.deskId ||
      desks.find((desk) => desk.slug === snapshot.deskSlug)?.id || "";
    const editRevision = editRevisionRef.current;
    if (!snapshot.title.trim()) {
      setShowMetadataErrors(true);
      setActiveTool("settings");
      setSettingsTab("general");
      reportMessage("Add a story title in Story settings before saving.", "error");
      return false;
    }
    if (!snapshot.deskSlug || !snapshotDeskId) {
      setShowMetadataErrors(true);
      setActiveTool("settings");
      setSettingsTab("editorial");
      reportMessage("Choose the editorial desk in Story settings > Editorial before saving.", "error");
      return false;
    }
    const saveSnapshot = snapshotDeskId === snapshot.deskId
      ? snapshot
      : { ...snapshot, deskId: snapshotDeskId };
    setShowMetadataErrors(false);
    activeSaveCountRef.current += 1;
    setBusy(true);
    const request = saveQueueRef.current.then(async () => {
      try {
        const id = recordIdRef.current;
        const payload = {
          ...saveSnapshot,
          slug: saveSnapshot.slug || storySlug(saveSnapshot.title),
          seo: {
            title: saveSnapshot.seo.title || saveSnapshot.title,
            description: saveSnapshot.seo.description || saveSnapshot.description,
          },
        };
        const response = await fetch(id ? `/api/web-stories/${id}` : "/api/web-stories", {
          method: id ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        });
        const result = await response.json();
        if (!response.ok) {
          reportMessage(result.error || "Story could not be saved.", "error");
          return false;
        }
        const savedId = String(result.story?._id ?? id);
        const savedAt = new Date(result.story?.modifiedAt).getTime();
        if (!savedId || !Number.isFinite(savedAt)) {
          reportMessage("The save response did not include a story ID and revision. Reload before previewing.", "error");
          return false;
        }
        recordIdRef.current = savedId;
        savedRevisionRef.current = savedAt;
        if (result.story?.status) setStoryStatus(result.story.status as StoryStatus);
        if (savedId !== id) {
          setRecordId(savedId);
        }
        if (!didUpdateRouteRef.current && editRevision === editRevisionRef.current) {
          didUpdateRouteRef.current = true;
          const returnQuery = returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : "";
          router.replace(`/admin/web-stories/${savedId}${returnQuery}`);
        }
        if (editRevision === editRevisionRef.current) setDirty(false);
        if (!silent) reportMessage(editRevision === editRevisionRef.current
          ? result.story?.status === "pending"
            ? "Changes saved. This story is awaiting editorial review."
            : result.story?.status === "published"
              ? "Changes saved to the published story."
              : "Saved as a private draft."
          : "Earlier changes saved. Newer edits still need saving.");
        return true;
      } catch {
        reportMessage("The story could not be saved. Check your connection and try again.", "error");
        return false;
      }
    });
    saveQueueRef.current = request.then(() => undefined, () => undefined);
    try {
      return await request;
    } finally {
      activeSaveCountRef.current -= 1;
      setBusy(activeSaveCountRef.current > 0);
    }
  }, [desks, reportMessage, router, returnTo]);

  const previewStory = () => setPreviewOpen(true);

  const duplicateStory = async () => {
    if (!recordId) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/web-stories/${recordId}/actions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "duplicate" }),
      });
      const result = await response.json();
      if (!response.ok || !result.story?._id) throw new Error(result.error || "Could not duplicate the story.");
      router.push(`/admin/web-stories/${String(result.story._id)}`);
    } catch (error) {
      reportMessage(error instanceof Error ? error.message : "Could not duplicate the story.", "error");
    } finally {
      setBusy(false);
      setShowMoreMenu(false);
    }
  };

  const exportStoryJson = () => JSON.stringify({
    title: story.title,
    slug: story.slug,
    description: story.description,
    deskId: story.deskId,
    deskSlug: story.deskSlug,
    subsectionId: story.subsectionId,
    tags: story.tags,
    language: story.language,
    relatedArticleIds: story.relatedArticleIds,
    posters: story.posters,
    publisherLogo: story.publisherLogo,
    slides: story.slides,
    templateSnapshot: story.templateSnapshot,
    seo: story.seo,
    featured: story.featured,
  }, null, 2);

  const copyExportJson = async () => {
    try {
      await navigator.clipboard.writeText(exportStoryJson());
      reportMessage("Story JSON copied.");
    } catch {
      reportMessage("Clipboard access was not available.", "error");
    }
  };

  const downloadExportJson = () => {
    const blob = new Blob([exportStoryJson()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${story.slug || "web-story"}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    if (!recordId || !dirty) return;
    const timeout = window.setTimeout(() => void save(true), 1200);
    return () => window.clearTimeout(timeout);
  }, [dirty, recordId, save, story]);

  useEffect(() => {
    if ((!articleSlug && !discoveryId) || generated.current) return;
    generated.current = true;
    void (async () => {
      reportMessage("Preparing a source-grounded story outline…");
      try {
        const response = await fetch("/api/web-stories/generate", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(articleSlug ? { articleSlug } : { discoveryId }),
        });
        const result = await response.json();
        if (!response.ok) {
          reportMessage(result.error || "Story generation is unavailable. You can still create a story manually.", "error");
          return;
        }
        const slides: StorySlide[] = result.slides.map((item: { title: string; text: string }, index: number) => ({
          ...defaultSlide(),
          order: index,
          ...(result.sourceSlug ? { relatedArticle: result.sourceSlug } : {}),
          elements: [
            {
              id: crypto.randomUUID(), type: "text", x: 8, y: 12, width: 84, height: 22, zIndex: 1,
              text: item.title, fontFamily: "Newsreader", fontSize: index === 0 ? 64 : 52,
              fontWeight: "700", color: "#ffffff", align: "left", animation: "fade-in",
            },
            {
              id: crypto.randomUUID(), type: "text", x: 8, y: 48, width: 84, height: 36, zIndex: 2,
              text: item.text, fontFamily: "Geist", fontSize: 44, fontWeight: "400",
              color: "#ffffff", align: "left",
            },
          ],
        }));
        const image = typeof result.sourceImage === "string" ? result.sourceImage : "";
        slugEdited.current = false;
        editRevisionRef.current += 1;
        setStory({
          ...freshDraft(),
          title: result.title,
          slug: result.slug,
          description: result.description,
          deskId: String(result.deskId ?? "") ||
            desks.find((desk) => desk.slug === String(result.deskSlug ?? ""))?.id || "",
          deskSlug: result.deskSlug,
          subsectionId: result.subsectionId ?? "",
          relatedArticleIds: result.sourceSlug ? [result.sourceSlug] : [],
          posters: { portrait: "", square: "", landscape: "" },
          slides: slides.length ? slides.map((slide: StorySlide, index: number) => index === 0 && image
            ? {
                ...slide,
                background: {
                  type: "image",
                  src: image,
                  alt: result.sourceImageAlt || result.title,
                  attribution: result.sourceImageAttribution || "",
                },
              }
            : slide) : [defaultSlide()],
        });
        setTemplateId("the-explainer");
        setDirty(true);
        reportMessage(result.notice || "Source-grounded draft prepared. Review every slide before submission.");
      } catch {
        reportMessage("Story generation is unavailable. You can still create a story manually.", "error");
      }
    })();
  }, [articleSlug, discoveryId, desks, reportMessage]);

  const undo = () => {
    const previous = history.current.pop();
    if (!previous) return;
    future.current.push(story);
    setHistoryDepth(history.current.length);
    setFutureDepth(future.current.length);
    editRevisionRef.current += 1;
    storyRef.current = previous;
    setStory(previous);
    setDirty(true);
  };
  const redo = () => {
    const next = future.current.pop();
    if (!next) return;
    history.current.push(story);
    setHistoryDepth(history.current.length);
    setFutureDepth(future.current.length);
    editRevisionRef.current += 1;
    storyRef.current = next;
    setStory(next);
    setDirty(true);
  };
  const selectElement = (elementId: string) => {
    setSelectedElementId(elementId);
    setShowProperties(true);
  };
  const selectCanvasElement = (elementId: string) => {
    setSelectedElementId(elementId);
    if (!window.matchMedia("(max-width: 767px)").matches) setShowProperties(true);
  };
  const openTextEditor = () => {
    const textElement = selectedElement?.type === "text"
      ? selectedElement
      : currentSlide.elements.find((element) => element.type === "text");
    setActiveTool(null);
    setInspectorTab("content");
    if (textElement) selectElement(textElement.id);
    else addElement("text");
    setShowProperties(true);
  };
  const addElement = (type: StoryElement["type"], textStyle?: SavedTextStylePreset) => {
    const element: StoryElement = {
      id: crypto.randomUUID(), type, x: 8, y: 30, width: 84, height: 18, zIndex: currentSlide.elements.length + 1,
      ...(type === "text" ? {
        text: "Add your text",
        fontFamily: textStyle?.fontFamily ?? "Geist",
        fontSize: textStyle?.fontSize ?? 44,
        fontWeight: textStyle?.fontWeight ?? "400",
        lineHeight: textStyle?.lineHeight ?? 1.15,
        letterSpacing: textStyle?.letterSpacing ?? 0,
        padding: textStyle?.padding ?? 3,
        color: textStyle?.color ?? "#ffffff",
        align: textStyle?.align ?? "left",
        ...(textStyle?.backdropGradient ? { backdropGradient: textStyle.backdropGradient } : {}),
        opacity: textStyle?.opacity ?? 1,
        rotation: textStyle?.rotation ?? 0,
      } : {}),
      ...(type === "image" ? { src: "", alt: "", attribution: "" } : {}),
      ...(type === "shape" ? {
        shape: "rectangle" as const,
        fill: "#b5122b",
        fillOpacity: 1,
        borderColor: "#000000",
        borderWidth: 0,
      } : {}),
    };
    if (type !== "image") {
      replaceSlide((slide) => ({ ...slide, elements: [...slide.elements, element] }));
      selectElement(element.id);
    } else {
      setPickerTarget("element");
      setPickerOpen(true);
    }
  };
  const saveShapePreset = (element: StoryElement) => {
    if (element.type !== "shape") return;
    const shape = element.shape ?? "rectangle";
    const count = savedShapePresets.filter((preset) => preset.shape === shape).length;
    const preset: SavedShapePreset = {
      id: crypto.randomUUID(),
      name: `${shape.charAt(0).toUpperCase()}${shape.slice(1)} ${count + 1}`,
      shape,
      fill: element.fill ?? "#b5122b",
      fillOpacity: element.fillOpacity ?? 1,
      borderColor: element.borderColor ?? "#000000",
      borderWidth: element.borderWidth ?? 0,
      borderRadius: element.borderRadius ?? 8,
      opacity: element.opacity ?? 1,
      rotation: element.rotation ?? 0,
      width: element.width,
      height: element.height,
    };
    if (!writeSavedShapePresets([...savedShapePresets, preset])) {
      reportMessage("This shape could not be saved to browser storage.", "error");
      return;
    }
    reportMessage(`${preset.name} saved for reuse.`);
  };
  const removeSavedShapePreset = (presetId: string) => {
    if (!writeSavedShapePresets(savedShapePresets.filter((preset) => preset.id !== presetId))) {
      reportMessage("This saved shape could not be removed from browser storage.", "error");
    }
  };
  const addSavedShapePreset = (preset: SavedShapePreset) => {
    const element: StoryElement = {
      id: crypto.randomUUID(),
      type: "shape",
      shape: preset.shape,
      fill: preset.fill,
      fillOpacity: preset.fillOpacity,
      borderColor: preset.borderColor,
      borderWidth: preset.borderWidth,
      borderRadius: preset.borderRadius,
      opacity: preset.opacity,
      rotation: preset.rotation,
      x: (100 - preset.width) / 2,
      y: (100 - preset.height) / 2,
      width: preset.width,
      height: preset.height,
      zIndex: currentSlide.elements.length + 1,
    };
    replaceSlide((slide) => ({ ...slide, elements: [...slide.elements, element] }));
    setInspectorTab("style");
    selectElement(element.id);
  };
  const saveTextStylePreset = (element: StoryElement) => {
    if (element.type !== "text") return;
    const preset: SavedTextStylePreset = {
      id: crypto.randomUUID(),
      name: `Text style ${savedTextStyles.length + 1}`,
      fontFamily: element.fontFamily ?? "Newsreader",
      fontSize: element.fontSize ?? 28,
      fontWeight: element.fontWeight ?? "600",
      lineHeight: element.lineHeight ?? 1.15,
      letterSpacing: element.letterSpacing ?? 0,
      padding: element.padding ?? 3,
      color: element.color ?? "#ffffff",
      align: element.align ?? "left",
      ...(element.backdropGradient ? { backdropGradient: element.backdropGradient } : {}),
      opacity: element.opacity ?? 1,
      rotation: element.rotation ?? 0,
    };
    if (!writeSavedTextStyles([...savedTextStyles, preset])) {
      reportMessage("This text style could not be saved to browser storage.", "error");
      return;
    }
    reportMessage(`${preset.name} saved for reuse.`);
  };
  const applySavedTextStylePreset = (preset: SavedTextStylePreset) => {
    if (selectedElement?.type === "text") {
      updateElement(selectedElement.id, {
        fontFamily: preset.fontFamily,
        fontSize: preset.fontSize,
        fontWeight: preset.fontWeight,
        lineHeight: preset.lineHeight,
        letterSpacing: preset.letterSpacing,
        padding: preset.padding,
        color: preset.color,
        align: preset.align,
        backdropGradient: preset.backdropGradient,
        opacity: preset.opacity,
        rotation: preset.rotation,
      });
      setInspectorTab("style");
      setShowProperties(true);
      return;
    }
    addElement("text", preset);
    setInspectorTab("style");
  };
  const removeSavedTextStylePreset = (presetId: string) => {
    if (!writeSavedTextStyles(savedTextStyles.filter((preset) => preset.id !== presetId))) {
      reportMessage("This saved text style could not be removed from browser storage.", "error");
    }
  };
  const addSlide = useCallback(() => {
    const newSlide = defaultSlide();
    const newIndex = storyRef.current.slides.length;
    updateStory((current) => {
      return { ...current, slides: orderSlides([...current.slides, newSlide]) };
    });
    setSlideIndex(newIndex);
    setSelectedElementId("");
  }, [updateStory]);
  const duplicateSlideAt = useCallback((slideId: string) => {
    const source = storyRef.current.slides.find((slide) => slide.id === slideId);
    const sourceIndex = storyRef.current.slides.findIndex((slide) => slide.id === slideId);
    if (!source || sourceIndex < 0) return;
    const duplicate = {
      ...source,
      id: crypto.randomUUID(),
      elements: source.elements.map((element) => ({ ...element, id: crypto.randomUUID() })),
    };
    updateStory((current) => {
      const slides = [...current.slides];
      const currentIndex = slides.findIndex((slide) => slide.id === slideId);
      if (currentIndex < 0) return current;
      slides.splice(currentIndex + 1, 0, duplicate);
      return { ...current, slides: orderSlides(slides) };
    });
    setSlideIndex(sourceIndex + 1);
    setSelectedElementId("");
  }, [updateStory]);
  const deleteSlideAt = useCallback((slideId: string) => {
    const slides = storyRef.current.slides;
    if (slides.length <= 1) return;
    const deleteIndex = slides.findIndex((slide) => slide.id === slideId);
    if (deleteIndex < 0) return;
    const selectedSlideId = slides[slideIndex]?.id;
    const nextSelectedId = selectedSlideId === slideId
      ? slides[deleteIndex === 0 ? 1 : deleteIndex - 1]?.id
      : selectedSlideId;
    const remaining = slides.filter((slide) => slide.id !== slideId);
    updateStory((current) => {
      return { ...current, slides: orderSlides(current.slides.filter((slide) => slide.id !== slideId)) };
    });
    setSlideIndex(Math.max(0, remaining.findIndex((slide) => slide.id === nextSelectedId)));
    if (selectedSlideId === slideId) setSelectedElementId("");
  }, [slideIndex, updateStory]);
  const reorderSlides = useCallback((fromId: string, toId: string) => {
    const slides = storyRef.current.slides;
    const from = slides.findIndex((slide) => slide.id === fromId);
    const to = slides.findIndex((slide) => slide.id === toId);
    if (from < 0 || to < 0 || from === to) return;
    const selectedSlideId = slides[slideIndex]?.id;
    const reordered = [...slides];
    const [moved] = reordered.splice(from, 1);
    reordered.splice(to, 0, moved);
    updateStory((current) => {
      return { ...current, slides: orderSlides(reordered) };
    });
    const selectedIndex = reordered.findIndex((slide) => slide.id === selectedSlideId);
    if (selectedIndex >= 0) setSlideIndex(selectedIndex);
  }, [slideIndex, updateStory]);
  const moveSlideLeft = useCallback((slideId: string) => {
    const slides = storyRef.current.slides;
    const index = slides.findIndex((slide) => slide.id === slideId);
    if (index > 0) reorderSlides(slideId, slides[index - 1].id);
  }, [reorderSlides]);
  const moveSlideRight = useCallback((slideId: string) => {
    const slides = storyRef.current.slides;
    const index = slides.findIndex((slide) => slide.id === slideId);
    if (index >= 0 && index < slides.length - 1) reorderSlides(slideId, slides[index + 1].id);
  }, [reorderSlides]);
  const reorderDraggedSlides = useCallback((fromId: string, toId: string) => {
    if (fromId === toId) return;
    suppressStoryboardClickRef.current = true;
    window.setTimeout(() => { suppressStoryboardClickRef.current = false; }, 0);
    reorderSlides(fromId, toId);
  }, [reorderSlides]);
  const duplicateSlide = () => {
    const slideId = storyRef.current.slides[slideIndex]?.id;
    if (slideId) duplicateSlideAt(slideId);
  };
  const deleteSlide = () => {
    const slideId = storyRef.current.slides[slideIndex]?.id;
    if (slideId) deleteSlideAt(slideId);
  };
  const copySlide = useCallback((slideId: string) => {
    const slide = storyRef.current.slides.find((item) => item.id === slideId);
    if (!slide) return;
    copiedSlideRef.current = structuredClone(slide);
    reportMessage(`Slide ${storyRef.current.slides.findIndex((item) => item.id === slideId) + 1} copied.`);
  }, [reportMessage]);
  const pasteSlide = useCallback((slideId: string) => {
    if (!copiedSlideRef.current) {
      reportMessage("Copy a slide before pasting.", "error");
      return;
    }
    const source = copiedSlideRef.current;
    const pasted: StorySlide = {
      ...structuredClone(source),
      id: crypto.randomUUID(),
      elements: source.elements.map((element) => ({ ...element, id: crypto.randomUUID() })),
    };
    updateStory((current) => {
      const index = current.slides.findIndex((slide) => slide.id === slideId);
      if (index < 0) return current;
      const slides = [...current.slides];
      slides.splice(index + 1, 0, pasted);
      return { ...current, slides: orderSlides(slides) };
    });
    const targetIndex = storyRef.current.slides.findIndex((slide) => slide.id === slideId);
    setSlideIndex(Math.max(0, targetIndex + 1));
  }, [reportMessage, updateStory]);
  const selectStoryboardSlide = useCallback((slideId: string) => {
    if (suppressStoryboardClickRef.current) return;
    const index = storyRef.current.slides.findIndex((slide) => slide.id === slideId);
    if (index < 0) return;
    setSlideIndex(index);
    setSelectedElementId("");
  }, []);
  const navigateSlide = (direction: -1 | 1) => {
    const nextIndex = Math.max(0, Math.min(story.slides.length - 1, slideIndex + direction));
    if (nextIndex === slideIndex) return;
    setSlideIndex(nextIndex);
    setSelectedElementId("");
  };
  const openSlideSettings = useCallback((slideId: string) => {
    setActiveTool(null);
    selectStoryboardSlide(slideId);
    setInspectorTab("content");
    setShowProperties(true);
  }, [selectStoryboardSlide]);

  const submitForApproval = async () => {
    if (!(await save(true)) || !recordId) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/web-stories/${recordId}/actions`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "submit" }),
      });
      const result = await response.json();
      if (!response.ok) { reportMessage(result.error || "Submission failed.", "error"); return; }
      setStoryStatus("pending");
      reportMessage("Submitted for editorial approval.");
    } catch {
      reportMessage("Submission failed. Check your connection and try again.", "error");
    } finally {
      setBusy(false);
    }
  };

  const publishStory = async () => {
    if (!(await save(true)) || !recordId) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/web-stories/${recordId}/actions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "publish" }),
      });
      const result = await response.json();
      if (!response.ok) {
        reportMessage(result.error || "Publishing failed.", "error");
        setValidationErrors(result.validation?.errors ?? []);
        return;
      }
      setStoryStatus("published");
      reportMessage("Web Story published.");
      setShowPublishing(false);
      router.push(`/web-stories/${encodeURIComponent(result.story?.slug ?? story.slug)}/view`);
    } catch {
      reportMessage("Publishing failed. Check your connection and try again.", "error");
    } finally {
      setBusy(false);
    }
  };

  const validate = async () => {
    if (!(await save(true)) || !recordId) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/web-stories/${recordId}/validate`, { method: "POST" });
      const result = await response.json();
      setValidationErrors(result.validation?.errors ?? [result.error || "AMP validation failed."]);
      setAmpValidationStatus(result.validation?.status ?? "invalid");
      const valid = result.validation?.status === "valid";
      reportMessage(valid ? "AMP validation passed." : "Fix AMP validation errors before publishing.", valid ? "info" : "error");
    } catch {
      setValidationErrors(["AMP validation could not run. Check your connection and try again."]);
      setAmpValidationStatus("invalid");
      reportMessage("AMP validation could not run. Check your connection and try again.", "error");
    } finally { setBusy(false); }
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    const canvas = event.currentTarget.querySelector<HTMLElement>(".story-canvas-preview");
    const rect = canvas?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const actualScaleX = rect.width / STORY_CANVAS_WIDTH;
    const actualScaleY = rect.height / STORY_CANVAS_HEIGHT;
    const pointerDeltaX = event.clientX - active.x;
    const pointerDeltaY = event.clientY - active.y;
    const deltaX = pointerDeltaX / actualScaleX / STORY_CANVAS_WIDTH * 100;
    const deltaY = pointerDeltaY / actualScaleY / STORY_CANVAS_HEIGHT * 100;
    const activeElement = currentSlide.elements.find((element) => element.id === active.id);
    if (active.mode === "pan-image") {
      updateElement(active.id, {
        imagePositionX: active.overflowX > 0
          ? Math.max(0, Math.min(100, active.originX - pointerDeltaX / active.overflowX * 100))
          : active.originX,
        imagePositionY: active.overflowY > 0
          ? Math.max(0, Math.min(100, active.originY - pointerDeltaY / active.overflowY * 100))
          : active.originY,
      }, false);
    } else if (active.mode === "move") {
      let x = Math.max(0, Math.min(100 - active.width, active.originX + deltaX));
      let y = Math.max(0, Math.min(100 - active.height, active.originY + deltaY));
      if (Math.abs(x + active.width / 2 - 50) < 1.5) x = 50 - active.width / 2;
      if (Math.abs(y + active.height / 2 - 50) < 1.5) y = 50 - active.height / 2;
      updateElement(active.id, {
        x,
        y,
      }, false);
    } else {
      updateElement(active.id, {
        width: Math.max(2, Math.min(100 - (activeElement?.x ?? 0), active.width + deltaX)),
        height: Math.max(2, Math.min(100 - (activeElement?.y ?? 0), active.height + deltaY)),
      }, false);
    }
  };

  const chooseImage = (image: PickedImage) => {
    if (pickerTarget === "background") {
      replaceSlide((slide) => ({ ...slide, background: { type: "image", src: image.url, alt: image.alt, attribution: image.credit } }));
    } else if (pickerTarget === "element") {
      const element: StoryElement = {
        id: crypto.randomUUID(), type: "image", x: 8, y: 30, width: 84, height: 24,
        zIndex: currentSlide.elements.length + 1, src: image.url, alt: image.alt, attribution: image.credit,
        imagePositionX: 50, imagePositionY: 50,
      };
      replaceSlide((slide) => ({ ...slide, elements: [...slide.elements, element] }));
      selectElement(element.id);
    } else if (pickerTarget === "replace-element") {
      updateElement(selectedElementId, { src: image.url, placeholder: false, alt: image.alt, attribution: image.credit });
    } else if (pickerTarget === "publisher-logo") {
      updateStory((current) => ({ ...current, publisherLogo: image.url }));
    } else {
      updateStory((current) => ({ ...current, posters: { ...current.posters, [pickerTarget]: image.url } }));
    }
    setPickerOpen(false);
  };

  const duplicateElement = (element: StoryElement) => {
    const duplicate = { ...element, id: crypto.randomUUID(), x: Math.min(90, element.x + 3), y: Math.min(90, element.y + 3), zIndex: currentSlide.elements.length + 1 };
    replaceSlide((slide) => ({ ...slide, elements: [...slide.elements, duplicate] }));
    selectElement(duplicate.id);
  };
  const moveLayer = (element: StoryElement, direction: -1 | 1) => {
    const layers = currentSlide.elements.slice().sort((a, b) => a.zIndex - b.zIndex);
    const index = layers.findIndex((item) => item.id === element.id);
    const target = index + direction;
    if (target < 0 || target >= layers.length) return;
    [layers[index], layers[target]] = [layers[target], layers[index]];
    replaceSlide((slide) => ({
      ...slide,
      elements: slide.elements.map((item) => ({ ...item, zIndex: layers.findIndex((layer) => layer.id === item.id) + 1 })),
    }));
  };
  const toggleTool = (tool: NonNullable<typeof activeTool>) => {
    setActiveTool((current) => current === tool ? null : tool);
    if (tool === "settings") setSettingsTab("general");
    if (tool === "text") selectInspectorTab("content");
    if (tool === "media" || tool === "backgrounds") selectInspectorTab("media");
    if (tool === "shapes") selectInspectorTab("style");
    if (tool === "layers") selectInspectorTab("layers");
    if (tool === "animations") selectInspectorTab("animation");
  };
  const onSettingsTabsPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    const scroller = event.currentTarget;
    const scrollbarHeight = scroller.offsetHeight - scroller.clientHeight;
    if (scrollbarHeight > 0 && event.clientY >= scroller.getBoundingClientRect().bottom - scrollbarHeight) return;
    settingsTabsDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startScrollLeft: event.currentTarget.scrollLeft,
      moved: false,
    };
  };
  const onSettingsTabsPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = settingsTabsDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const delta = event.clientX - drag.startX;
    if (!drag.moved && Math.abs(delta) > 4) {
      drag.moved = true;
      setSettingsTabsDragging(true);
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (drag.moved) {
      event.currentTarget.scrollLeft = drag.startScrollLeft - delta;
      event.preventDefault();
    }
  };
  const onSettingsTabsPointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = settingsTabsDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.moved) {
      suppressSettingsTabClickRef.current = true;
      window.setTimeout(() => { suppressSettingsTabClickRef.current = false; }, 0);
    }
    settingsTabsDragRef.current = null;
    setSettingsTabsDragging(false);
  };
  const onSettingsTabsClickCapture = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!suppressSettingsTabClickRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    suppressSettingsTabClickRef.current = false;
  };
  const openPublisher = async () => {
    if (!recordId) return;
    setShowPublishing(true);
    setActiveTool("settings");
    setSettingsTab("publishing");
    setAssetChecksPending(true);
    setAssetCheckErrors([]);
    setValidationErrors([]);
    setAmpValidationStatus("not-run");
    const imageChecks = Promise.all([
      checkImageAsset(story.posters.portrait, "Portrait poster"),
      checkImageAsset(story.posters.square, "Square poster"),
      checkImageAsset(story.posters.landscape, "Landscape poster"),
      checkImageAsset(story.publisherLogo, "Publisher logo"),
    ]);
    if (!(await save(true))) {
      setValidationErrors(["Complete the required story metadata and save before running AMP validation."]);
      setAmpValidationStatus("invalid");
      setAssetCheckErrors((await imageChecks).filter((error): error is string => Boolean(error)));
      setAssetChecksPending(false);
      reportMessage("Complete the required story metadata before publishing.", "error");
      return;
    }
    try {
      const response = await fetch(`/api/web-stories/${recordId}/validate`, { method: "POST" });
      const result = await response.json();
      if (!response.ok) {
        setValidationErrors([result.error || "AMP validation could not run."]);
        setAmpValidationStatus("invalid");
        reportMessage(result.error || "AMP validation could not run.", "error");
      } else {
        setValidationErrors(result.validation?.errors ?? []);
        setAmpValidationStatus(result.validation?.status ?? "invalid");
        if (result.validation?.status !== "valid") reportMessage("Fix the validation issues before publishing.", "error");
      }
    } catch {
      setValidationErrors(["AMP validation could not run. Check your connection and try again."]);
      setAmpValidationStatus("invalid");
      reportMessage("AMP validation could not run. Check your connection and try again.", "error");
    } finally {
      setAssetCheckErrors((await imageChecks).filter((error): error is string => Boolean(error)));
      setAssetChecksPending(false);
    }
  };
  const toggleFullscreen = async () => {
    if (!document.fullscreenElement) {
      await studioRef.current?.requestFullscreen();
      setFullscreen(true);
    } else {
      await document.exitFullscreen();
      setFullscreen(false);
    }
  };

  useEffect(() => {
    const onFullscreenChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const preventLoss = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", preventLoss);
    return () => window.removeEventListener("beforeunload", preventLoss);
  }, [dirty]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "");
      if (event.key === "Escape") {
        if (showMoreMenu) setShowMoreMenu(false);
        if (showProperties) setShowProperties(false);
        if (activeTool) setActiveTool(null);
        studioRef.current?.querySelectorAll<HTMLDetailsElement>(".studio-slide-actions[open]")
          .forEach((details) => details.removeAttribute("open"));
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void save();
      } else if (!typing && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (!typing && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redo();
      } else if (!typing && (event.key === "Delete" || event.key === "Backspace") && selectedElement) {
        replaceSlide((slide) => ({ ...slide, elements: slide.elements.filter((element) => element.id !== selectedElement.id) }));
        setSelectedElementId("");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const saveLabel = busy ? "Saving…" : dirty ? "Unsaved changes" : recordId ? "All changes saved" : "Not saved yet";
  const storyDuration = story.slides.reduce((total, slide) => total + slide.duration, 0);
  const metadataReady = story.title.trim().length >= 5 && Boolean(story.description.trim()) && Boolean(resolvedDeskId);
  const imagesAccessible = story.slides.every((slide) =>
    (slide.background.type !== "image" || Boolean(slide.background.alt?.trim())) &&
    slide.elements.every((element) => element.type !== "image" || Boolean(element.src && element.alt?.trim())),
  );
  const imageCreditsReviewed = story.slides.every((slide) => {
    const images = [
      ...(slide.background.type === "image" && slide.background.src
        ? [{ src: slide.background.src, attribution: slide.background.attribution }]
        : []),
      ...slide.elements.filter((element) => element.type === "image" && element.src),
    ];
    return images.every((image) =>
      Boolean(image.attribution?.trim()) || image.src?.startsWith("/") || image.src?.includes("res.cloudinary.com"),
    );
  });
  const reviewRequired = role !== "admin" && ["draft", "rejected"].includes(storyStatus);
  const mayPublish = role === "admin" || (role === "editor" && ["approved", "unpublished"].includes(storyStatus));
  const assetsReady = !assetChecksPending && assetCheckErrors.length === 0;
  const publishReady = metadataReady && assetsReady && imagesAccessible && ampValidationStatus === "valid" && mayPublish;

  return (
    <div className={`story-editor story-studio${timelineExpanded ? "" : " timeline-collapsed"}${focusMode ? " focus-mode" : ""}${devicePreview ? " device-preview" : ""}`} ref={studioRef}>
      <header className="studio-topbar">
        <div className="studio-header-main">
          <Link href={returnTo ?? "/admin/web-stories"} className="studio-back" title={returnTo ? "Back to source" : "Back to Web Stories"}>
            ← <span>{returnTo ? "Source" : "Stories"}</span>
          </Link>
          <div className="studio-title-block">
            <label className="story-editor-title"><span className="sr-only">Story title</span>
              <input value={story.title} placeholder="Untitled Web Story" onChange={(event) => updateTitle(event.target.value)} />
            </label>
            <div className="studio-status-line">
              <span className={`studio-status status-${storyStatus}`}>{storyStatus}</span>
              <span
                className={`studio-save-state${dirty ? " is-dirty" : ""}`}
                data-mobile-state={busy ? "Saving…" : dirty || !recordId ? "Not saved yet" : "Saved"}
                role="status"
              >
                <span className="studio-editor-save-dot" aria-hidden="true" />
                <span className="studio-save-desktop-label">{saveLabel}</span>
                <span className="studio-save-mobile-label">{busy ? "Saving…" : dirty || !recordId ? "Not saved yet" : "Saved"}</span>
              </span>
            </div>
          </div>
        </div>
        <div className="studio-top-actions">
          <div className="studio-history-controls" role="group" aria-label="History">
            <button type="button" className="studio-icon-button" title="Undo (Ctrl+Z)" aria-label="Undo" onClick={undo} disabled={!historyDepth}>↶</button>
            <button type="button" className="studio-icon-button" title="Redo (Ctrl+Y)" aria-label="Redo" onClick={redo} disabled={!futureDepth}>↷</button>
          </div>
          <button type="button" className="studio-action studio-preview-action" aria-label="Preview"
            onClick={previewStory} disabled={busy || !storyFontsReady}
            title={!storyFontsReady ? "Waiting for the story fonts to load" : "Preview"}>
            <svg className="studio-mobile-action-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" fill="none" stroke="currentColor" strokeWidth="1.8" />
              <circle cx="12" cy="12" r="2.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
            </svg>
            <span className="studio-top-action-label">Preview</span>
          </button>
          <button type="button" className="studio-action studio-settings-action" aria-label="Story settings" title="Story settings"
            onClick={() => toggleTool("settings")}>
            <svg className="studio-mobile-action-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 8.4a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2Z" fill="none" stroke="currentColor" strokeWidth="1.8" />
              <path d="m19.4 13.5 1.2.9-1.2 2.1-1.4-.5a7.9 7.9 0 0 1-1.5.9l-.2 1.5h-2.5l-.3-1.5a7.9 7.9 0 0 1-1.7 0l-.8 1.3-2.2-1.2.5-1.4a7.9 7.9 0 0 1-.9-1.5l-1.5-.2v-2.5l1.5-.3a7.9 7.9 0 0 1 .7-1.6l-.8-1.3 1.8-1.7 1.2.9a7.9 7.9 0 0 1 1.7-.4l.5-1.4 2.5.4.1 1.5a7.9 7.9 0 0 1 1.5 1l1.4-.5 1.2 2.2-1.1 1a7.9 7.9 0 0 1 .3 1.6Z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
            </svg>
            <span className="studio-top-action-label">Story settings</span>
          </button>
          <button type="button" className="studio-action studio-save-action" onClick={() => void save()} disabled={busy}>
            <span className="studio-save-desktop-label">Save draft</span>
            <span className="studio-save-mobile-label">Save</span>
          </button>
          {role !== "admin" && ["draft", "rejected"].includes(storyStatus) && <button type="button" className="studio-action primary studio-staff-header-action" onClick={() => void submitForApproval()} disabled={busy || !recordId}>Submit for review</button>}
          {((role === "admin" && ["draft", "rejected"].includes(storyStatus)) ||
            (["admin", "editor"].includes(role) && ["approved", "unpublished"].includes(storyStatus))) &&
            <button type="button" className="studio-action primary studio-staff-header-action" onClick={() => void openPublisher()} disabled={busy || !recordId}>Publish</button>}
          {storyStatus === "pending" && <span className="studio-pending">Awaiting approval</span>}
          <div className="studio-more-menu">
            <button type="button" className="studio-icon-button" aria-label="More actions" aria-expanded={showMoreMenu}
              onClick={() => setShowMoreMenu((open) => !open)}>⋯</button>
            {showMoreMenu && <div className="studio-more-menu-items" role="menu">
              <button type="button" role="menuitem" onClick={() => { setShowExportDialog(true); setShowMoreMenu(false); }}>Export story JSON</button>
              <button type="button" role="menuitem" onClick={() => void duplicateStory()} disabled={!recordId}>Duplicate story</button>
              <button type="button" role="menuitem" onClick={() => void validate()} disabled={!recordId}>AMP validation</button>
              {role !== "admin" && ["draft", "rejected"].includes(storyStatus) && (
                <button type="button" role="menuitem" className="studio-mobile-more-item" onClick={() => void submitForApproval()} disabled={busy || !recordId}>Submit for review</button>
              )}
              {((role === "admin" && ["draft", "rejected"].includes(storyStatus)) ||
                (["admin", "editor"].includes(role) && ["approved", "unpublished"].includes(storyStatus))) && (
                <button type="button" role="menuitem" className="studio-mobile-more-item" onClick={() => void openPublisher()} disabled={busy || !recordId}>Publish</button>
              )}
              <button type="button" role="menuitem" onClick={() => { setFocusMode((value) => !value); setShowMoreMenu(false); }}>
                {focusMode ? "Exit focus mode" : "Focus mode"}
              </button>
              <button type="button" role="menuitem" onClick={() => setDevicePreview((value) => !value)}>
                {devicePreview ? "Clean canvas" : "Mobile device preview"}
              </button>
            </div>}
          </div>
        </div>
      </header>
      {message && <p className={`studio-live-message${messageType === "error" ? " is-error" : ""}`}
        role={messageType === "error" ? "alert" : "status"}>{message}</p>}
      <div className={`story-editor-workspace studio-workspace${activeTool ? " has-tool-panel" : ""}`}>
        <nav className="studio-tool-rail custom-scrollbar" aria-label="Story tools">
          {([
            ["templates", "▦", "Templates"],
            ["text", "T", "Text"],
            ["media", "▧", "Media"],
            ["shapes", "◇", "Shapes"],
            ["backgrounds", "◐", "Backgrounds"],
            ["layers", "☷", "Layers"],
            ["animations", "✦", "Animations"],
            ["settings", "⚙", "Settings"],
          ] as const).map(([tool, icon, label]) => (
            <button type="button" key={tool} className={`studio-tool${activeTool === tool ? " active" : ""}`}
              title={label} aria-label={label} aria-pressed={activeTool === tool} onClick={() => toggleTool(tool)}>
              <span aria-hidden="true">{icon}</span>
              <small>{tool === "animations" ? <><span className="studio-tool-desktop-label">Animations</span><span className="studio-tool-mobile-label">Animate</span></> : label}</small>
            </button>
          ))}
          <button
            type="button"
            className="studio-tool studio-mobile-edit-text-tool"
            title="Edit text"
            aria-label="Edit text"
            onClick={openTextEditor}
          >
            <span aria-hidden="true">✎</span>
            <small>Edit text</small>
          </button>
        </nav>
          {activeTool && (
            <button type="button" className="studio-tool-sheet-backdrop" aria-label="Close tool panel" onClick={() => setActiveTool(null)} />
          )}
        {activeTool && <aside className="studio-tool-panel" aria-label={`${activeTool} panel`}>
          <div className="studio-panel-heading">
            <h2>{activeTool === "settings" ? "Story settings" : activeTool[0].toUpperCase() + activeTool.slice(1)}</h2>
            <button type="button" className="studio-close" onClick={() => setActiveTool(null)} aria-label="Close panel"><StudioCloseIcon /></button>
          </div>
          {activeTool === "templates" && <div className="studio-panel-content story-template-library custom-scrollbar">
            <label>Search templates<input type="search" value={templateSearch} placeholder="Search name or category"
              onChange={(event) => setTemplateSearch(event.target.value)} /></label>
            <div className="story-template-shelves" aria-label="Template collections">
              {(["all", "recent", "favourites"] as const).map((shelf) => (
                <button type="button" key={shelf} className={templateShelf === shelf ? "active" : ""}
                  aria-pressed={templateShelf === shelf} onClick={() => setTemplateShelf(shelf)}>
                  {shelf === "all" ? "All templates" : shelf === "recent" ? "Recently used" : "Favourites"}
                </button>
              ))}
            </div>
            <label>Category<select value={templateCategory} onChange={(event) => setTemplateCategory(event.target.value)}>
              {STORY_TEMPLATE_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                  {category !== "All" && ` (${STORY_TEMPLATE_REGISTRY.filter((template) => template.category === category).length})`}
                  {category === "All" && ` (${STORY_TEMPLATE_REGISTRY.length})`}
                </option>
              ))}
            </select></label>
            <p className="studio-help" role="status">
              Showing {visibleTemplates.length} of {STORY_TEMPLATE_REGISTRY.length} templates.
            </p>
            <button type="button" className="studio-wide-button secondary" onClick={createBlankStory}>Blank template</button>
            <label>Slide layout<select value={selectedLayout} onChange={(event) => setSelectedLayout(event.target.value as StoryLayoutId)}>
              {STORY_LAYOUT_OPTIONS.map((layout) => <option key={layout.id} value={layout.id}>{layout.name}</option>)}
            </select></label>
            <button type="button" className="studio-wide-button" onClick={() => applyLayout(selectedTemplate, selectedLayout)}>
              Apply layout to current slide
            </button>
            <div className="story-template-grid">
              {visibleTemplates.map((item) => <TemplateCard key={item.id} template={item}
                favourite={templateFavorites.includes(item.id)} onPreview={(selected) => {
                  setTemplateId(selected.id);
                  setSelectedLayout(selected.defaultSlideLayouts[0]);
                  setTemplatePreviewIndex(0);
                  setTemplatePreview(selected);
                }} onToggleFavourite={toggleTemplateFavourite} />)}
              {!visibleTemplates.length && <p className="studio-help">No templates match this search or collection.</p>}
            </div>
          </div>}
          {activeTool === "text" && <div className="studio-panel-content custom-scrollbar">
            <p className="studio-help">Add text or apply one of your saved text styles.</p>
            {savedTextStylesState.error && <p className="studio-shape-storage-error" role="alert">{savedTextStylesState.error}</p>}
            <button type="button" className="studio-add-card" onClick={() => addElement("text")}><strong>T</strong><span>Add text box</span></button>
            {savedTextStyles.length > 0 && <div className="studio-saved-shape-list" aria-label="Saved text styles">
              <h3>Saved text styles</h3>
              {savedTextStyles.map((preset) => (
                <div className="studio-saved-shape-row" key={preset.id}>
                  <button type="button" className="studio-add-card" onClick={() => applySavedTextStylePreset(preset)}>
                    <strong aria-hidden="true">T</strong><span>{preset.name}</span>
                  </button>
                  <button
                    type="button"
                    className="studio-saved-shape-remove"
                    aria-label={`Remove ${preset.name}`}
                    title={`Remove ${preset.name}`}
                    onClick={() => removeSavedTextStylePreset(preset.id)}
                  >×</button>
                </div>
              ))}
            </div>}
          </div>}
          {activeTool === "media" && <div className="studio-panel-content custom-scrollbar">
            <p className="studio-help">Search free image libraries, browse your media library, or upload an image.</p>
            <button type="button" className="studio-wide-button" onClick={() => addElement("image")}>Choose media</button>
            <button type="button" className="studio-wide-button secondary" onClick={() => { setPickerTarget("background"); setPickerOpen(true); }}>Set as background</button>
          </div>}
          {activeTool === "shapes" && <div className="studio-panel-content custom-scrollbar">
            <p className="studio-help">Add a shape or reuse one of your saved designs.</p>
            {savedShapeState.error && <p className="studio-shape-storage-error" role="alert">{savedShapeState.error}</p>}
            <button type="button" className="studio-add-card" onClick={() => addElement("shape")}><strong>◇</strong><span>Add shape</span></button>
            {savedShapePresets.length > 0 && <div className="studio-saved-shape-list" aria-label="Saved shapes">
              <h3>Saved shapes</h3>
              {savedShapePresets.map((preset) => (
                <div className="studio-saved-shape-row" key={preset.id}>
                  <button type="button" className="studio-add-card" onClick={() => addSavedShapePreset(preset)}>
                    <strong aria-hidden="true">◇</strong><span>{preset.name}</span>
                  </button>
                  <button
                    type="button"
                    className="studio-saved-shape-remove"
                    aria-label={`Remove ${preset.name}`}
                    title={`Remove ${preset.name}`}
                    onClick={() => removeSavedShapePreset(preset.id)}
                  >×</button>
                </div>
              ))}
            </div>}
          </div>}
          {activeTool === "backgrounds" && <div className="studio-panel-content custom-scrollbar">
            <label>Background type<select value={currentSlide.background.type} onChange={(event) => replaceSlide((slide) => ({
              ...slide, background: { ...slide.background, type: event.target.value as StorySlide["background"]["type"] },
            }))}><option value="gradient">Gradient</option><option value="color">Solid color</option><option value="image">Image</option><option value="video">Video</option></select></label>
            {currentSlide.background.type === "gradient" && <>
              <label>Gradient start<input type="color" value={currentSlide.background.gradientStart ?? "#171717"} onChange={(event) => replaceSlide((slide) => ({ ...slide, background: { ...slide.background, gradientStart: event.target.value } }))} /></label>
              <label>Gradient end<input type="color" value={currentSlide.background.gradientEnd ?? "#b5122b"} onChange={(event) => replaceSlide((slide) => ({ ...slide, background: { ...slide.background, gradientEnd: event.target.value } }))} /></label>
            </>}
            {currentSlide.background.type === "color" && <label>Background color<input type="color" value={currentSlide.background.color ?? "#171717"} onChange={(event) => replaceSlide((slide) => ({ ...slide, background: { ...slide.background, color: event.target.value } }))} /></label>}
            {currentSlide.background.type === "image" && <>
              {currentSlide.background.src && <div className="studio-image-preview"><img src={currentSlide.background.src} alt={currentSlide.background.alt ?? ""} /></div>}
              <button type="button" className="studio-wide-button secondary" onClick={() => { setPickerTarget("background"); setPickerOpen(true); }}>Choose background image</button>
              <label>Image fit<select value={currentSlide.background.fit ?? "cover"} onChange={(event) => replaceSlide((slide) => ({
                ...slide, background: { ...slide.background, fit: event.target.value as "cover" | "contain" },
              }))}><option value="cover">Cover</option><option value="contain">Contain</option></select></label>
              <label>Focal point X<input type="range" min="0" max="100" value={currentSlide.background.positionX ?? 50} onChange={(event) => replaceSlide((slide) => ({
                ...slide, background: { ...slide.background, positionX: Number(event.target.value) },
              }))} /></label>
              <label>Focal point Y<input type="range" min="0" max="100" value={currentSlide.background.positionY ?? 50} onChange={(event) => replaceSlide((slide) => ({
                ...slide, background: { ...slide.background, positionY: Number(event.target.value) },
              }))} /></label>
              <label>Alt text<input value={currentSlide.background.alt ?? ""} onChange={(event) => replaceSlide((slide) => ({ ...slide, background: { ...slide.background, alt: event.target.value } }))} /></label>
              <label>Attribution<input value={currentSlide.background.attribution ?? ""} onChange={(event) => replaceSlide((slide) => ({ ...slide, background: { ...slide.background, attribution: event.target.value } }))} /></label>
            </>}
            {currentSlide.background.type === "video" && <>
              <label>Video URL<input value={currentSlide.background.src ?? ""} onChange={(event) => replaceSlide((slide) => ({ ...slide, background: { ...slide.background, src: event.target.value } }))} /></label>
              <label>Poster URL<input value={currentSlide.background.poster ?? ""} onChange={(event) => replaceSlide((slide) => ({ ...slide, background: { ...slide.background, poster: event.target.value } }))} /></label>
              <label>Captions VTT URL<input value={currentSlide.background.captions ?? ""} onChange={(event) => replaceSlide((slide) => ({ ...slide, background: { ...slide.background, captions: event.target.value } }))} /></label>
            </>}
            <label>Page backdrop<select value={currentSlide.backdrop ?? ""} onChange={(event) => replaceSlide((slide) => ({ ...slide, backdrop: event.target.value ? event.target.value as StorySlide["backdrop"] : undefined }))}>
              <option value="">None</option><option value="bottom">Black to transparent · bottom</option><option value="top">Black to transparent · top</option>
            </select></label>
          </div>}
          {activeTool === "layers" && <div className="studio-panel-content studio-layer-list custom-scrollbar">
            {!currentSlide.elements.length && <p className="studio-help">Elements you add to this slide will appear here.</p>}
            {currentSlide.elements.slice().sort((a, b) => b.zIndex - a.zIndex).map((element) => (
              <div className={`studio-layer${selectedElementId === element.id ? " selected" : ""}`} key={element.id}>
                <button type="button" className="studio-layer-select" onClick={() => selectElement(element.id)}>
                  <span>{element.type === "text" ? "T" : element.type === "image" ? "▧" : "◇"}</span>
                  <small>{element.type === "text" ? element.text?.slice(0, 24) || "Text" : element.type}</small>
                </button>
                <button type="button" title="Move layer up" aria-label="Move layer up" onClick={() => moveLayer(element, 1)}>↑</button>
                <button type="button" title="Move layer down" aria-label="Move layer down" onClick={() => moveLayer(element, -1)}>↓</button>
                <button type="button" title="Duplicate layer" aria-label="Duplicate layer" onClick={() => duplicateElement(element)}>⧉</button>
                <button type="button" title="Delete layer" aria-label="Delete layer" onClick={() => {
                  replaceSlide((slide) => ({ ...slide, elements: slide.elements.filter((item) => item.id !== element.id) }));
                  if (selectedElementId === element.id) setSelectedElementId("");
                }}>×</button>
              </div>
            ))}
          </div>}
          {activeTool === "animations" && <div className="studio-panel-content custom-scrollbar">
            {selectedElement ? <>
              <p className="studio-help">Animation applies to the selected element.</p>
              <label>Entrance animation<select value={selectedElement.animation ?? ""} onChange={(event) => updateElement(selectedElement.id, { animation: (event.target.value || undefined) as StoryElement["animation"] })}>
                <option value="">None</option>{["fade-in", "fly-in-left", "fly-in-right", "fly-in-top", "fly-in-bottom", "drop", "twirl-in", "whoosh-in-left", "whoosh-in-right", "zoom-in", "pulse"].map((item) => <option key={item}>{item}</option>)}
              </select></label>
              {selectedElement.animation && <label>Duration (ms)<input type="number" min="100" max="5000" step="100" value={selectedElement.animationDuration ?? 500} onChange={(event) => updateElement(selectedElement.id, { animationDuration: Number(event.target.value) })} /></label>}
            </> : <p className="studio-help">Select an element to edit its animation.</p>}
          </div>}
          {activeTool === "settings" && <div className="studio-settings-panel">
            <div className="studio-settings-tabs-row">
              {settingsTabsCanScrollLeft && <button type="button" className="studio-settings-tabs-nav"
                aria-label="Scroll settings tabs left" aria-controls="studio-settings-tabs" title="Scroll tabs left"
                onClick={() => settingsTabsRef.current?.scrollBy({ left: -120, behavior: "smooth" })}>‹</button>}
              <div
                id="studio-settings-tabs"
                ref={settingsTabsRef}
                tabIndex={0}
                className={`studio-settings-tabs custom-scrollbar${settingsTabsDragging ? " is-dragging" : ""}`}
                role="tablist"
                aria-label="Story settings"
                onPointerDown={onSettingsTabsPointerDown}
                onPointerMove={onSettingsTabsPointerMove}
                onPointerUp={onSettingsTabsPointerEnd}
                onPointerCancel={onSettingsTabsPointerEnd}
                onClickCapture={onSettingsTabsClickCapture}
              >
                {(["general", "editorial", "posters", "seo", "publishing"] as const).map((tab) => (
                  <button key={tab} type="button" role="tab" aria-selected={settingsTab === tab}
                    className={settingsTab === tab ? "active" : ""} onClick={() => setSettingsTab(tab)}>{tab}</button>
                ))}
              </div>
              {settingsTabsCanScrollRight && <button type="button" className="studio-settings-tabs-nav"
                aria-label="Scroll settings tabs right" aria-controls="studio-settings-tabs" title="Scroll tabs right"
                onClick={() => settingsTabsRef.current?.scrollBy({ left: 120, behavior: "smooth" })}>›</button>}
            </div>
            <div className="studio-panel-content custom-scrollbar">
              {settingsTab === "general" && <>
                <label>Story title<input value={story.title} maxLength={110}
                  aria-invalid={showMetadataErrors && !story.title.trim()}
                  onChange={(event) => updateTitle(event.target.value)} />
                  {showMetadataErrors && !story.title.trim() && <small className="studio-field-error">Enter a title to save.</small>}
                </label>
                <label>Description<textarea value={story.description} maxLength={300} onChange={(event) => updateStory((current) => ({ ...current, description: event.target.value }))} /></label>
                <label>Story URL<input value={story.slug} onChange={(event) => updateSlug(event.target.value)} /></label>
                <label>Language<input value={story.language} onChange={(event) => updateStory((current) => ({ ...current, language: event.target.value }))} /></label>
                <label>Tags<input value={story.tags.join(", ")} onChange={(event) => updateStory((current) => ({ ...current, tags: event.target.value.split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, 20) }))} placeholder="Separate tags with commas" /></label>
                <label>Related article slugs<input value={story.relatedArticleIds.join(", ")} onChange={(event) => updateStory((current) => ({ ...current, relatedArticleIds: event.target.value.split(",").map((slug) => slug.trim()).filter(Boolean).slice(0, 20) }))} placeholder="Separate slugs with commas" /></label>
              </>}
              {settingsTab === "editorial" && <>
                <label>Editorial desk<select value={story.deskSlug} aria-invalid={showMetadataErrors && !resolvedDeskId}
                  onChange={(event) => {
                    const desk = desks.find((item) => item.slug === event.target.value);
                    updateStory((current) => ({ ...current, deskSlug: desk?.slug ?? "", deskId: desk?.id ?? "", subsectionId: "" }));
                  }}><option value="">Choose desk</option>{desks.map((desk) => <option value={desk.slug} key={desk.slug}>{desk.name}</option>)}</select>
                  {showMetadataErrors && !resolvedDeskId && <small className="studio-field-error">Choose a desk to save.</small>}
                </label>
                {desks.find((desk) => desk.slug === story.deskSlug)?.children?.length ? <label>Subsection<select value={story.subsectionId ?? ""} onChange={(event) => updateStory((current) => ({ ...current, subsectionId: event.target.value }))}>
                  <option value="">Entire desk</option>
                  {desks.find((desk) => desk.slug === story.deskSlug)?.children?.map((subsection) => <option key={subsection.id ?? subsection.slug} value={subsection.id ?? ""}>{subsection.name}</option>)}
                </select></label> : null}
                {(role === "admin" || role === "editor") && <label className="studio-check"><input type="checkbox" checked={story.featured} onChange={(event) => updateStory((current) => ({ ...current, featured: event.target.checked }))} /> Feature this story</label>}
                <label>Story author<input value={String(initial?.authorName ?? "")} readOnly /></label>
              </>}
              {settingsTab === "posters" && <>
                {(["portrait", "square", "landscape"] as const).map((poster) => (
                  <div className="studio-poster-field" key={poster}>
                    <label>{poster[0].toUpperCase() + poster.slice(1)} poster<input value={story.posters[poster]} onChange={(event) => updateStory((current) => ({ ...current, posters: { ...current.posters, [poster]: event.target.value } }))} /></label>
                    {story.posters[poster] && <img src={story.posters[poster]} alt={`${poster} poster preview`} />}
                    <button type="button" className="studio-wide-button secondary" onClick={() => { setPickerTarget(poster); setPickerOpen(true); }}>Choose media</button>
                  </div>
                ))}
                <div className="studio-poster-field">
                  <label>Publisher logo<input value={story.publisherLogo} onChange={(event) => updateStory((current) => ({ ...current, publisherLogo: event.target.value }))} /></label>
                  {story.publisherLogo && <img className="studio-logo-preview" src={story.publisherLogo} alt="Publisher logo preview" />}
                  <button type="button" className="studio-wide-button secondary" onClick={() => { setPickerTarget("publisher-logo"); setPickerOpen(true); }}>Choose logo</button>
                </div>
              </>}
              {settingsTab === "seo" && <>
                <label>SEO title<input value={story.seo.title} maxLength={110} onChange={(event) => updateStory((current) => ({ ...current, seo: { ...current.seo, title: event.target.value } }))} placeholder={story.title} /></label>
                <label>SEO description<textarea value={story.seo.description} maxLength={300} onChange={(event) => updateStory((current) => ({ ...current, seo: { ...current.seo, description: event.target.value } }))} placeholder={story.description} /></label>
              </>}
              {settingsTab === "publishing" && <>
                <p className="studio-help">Story is <strong>{storyStatus}</strong>. Preview the current draft any time; save it before submitting.</p>
                <button type="button" className="studio-wide-button secondary" onClick={() => void validate()} disabled={busy || !recordId}>Run AMP validation</button>
                {validationErrors.length > 0 && <ul className="story-validation-errors">{validationErrors.map((error, index) => <li key={`${error}-${index}`}>{error}</li>)}</ul>}
                {validationErrors.length === 0 && <p className="studio-check-ok">No AMP validation errors recorded.</p>}
              </>}
            </div>
          </div>}
        </aside>}
        <section className="story-editor-stage studio-stage" aria-label="Editable Web Story canvas">
          <div className="studio-canvas-controls">
            <div className="studio-canvas-metadata">
              <div className="studio-slide-navigation" aria-label="Slide navigation">
                <button
                  type="button"
                  className="studio-slide-navigation-button"
                  aria-label="Previous slide"
                  title="Previous slide"
                  onClick={() => navigateSlide(-1)}
                  disabled={slideIndex === 0}
                >
                  ‹
                </button>
                <span>Slide {slideIndex + 1} of {story.slides.length} · {currentSlide.duration}s · 9:16</span>
                <button
                  type="button"
                  className="studio-slide-navigation-button"
                  aria-label="Next slide"
                  title="Next slide"
                  onClick={() => navigateSlide(1)}
                  disabled={slideIndex >= story.slides.length - 1}
                >
                  ›
                </button>
              </div>
              <span className="studio-canvas-resolution">1080×1920</span>
            </div>
            <div className="studio-canvas-control-actions">
              <div className="studio-zoom-controls">
                <button type="button" className="studio-icon-button" aria-label="Zoom out" title="Zoom out" onClick={() => setZoom((value) => value === "fit" ? 25 : Math.max(25, value - 25))} disabled={zoom !== "fit" && zoom <= 25}>−</button>
                <label className="studio-zoom-select">
                <span className="sr-only">Canvas zoom</span>
                <select aria-label="Canvas zoom" value={zoom === "fit" ? "fit" : String(zoom)} onChange={(event) => setZoom(event.target.value === "fit" ? "fit" : Number(event.target.value) as 25 | 50 | 75 | 100)}>
                  <option value="fit">Fit</option><option value="25">25%</option><option value="50">50%</option><option value="75">75%</option><option value="100">100%</option>
                </select>
                </label>
                <button type="button" className="studio-icon-button" aria-label="Zoom in" title="Zoom in" onClick={() => setZoom((value) => value === "fit" ? 50 : Math.min(100, value + 25))} disabled={zoom === 100}>+</button>
              </div>
              <button type="button" className="studio-action studio-reset-zoom" aria-label="Reset zoom to fit" title="Reset zoom to fit" onClick={() => setZoom("fit")}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                <span>Reset zoom</span>
              </button>
              <button type="button" className="studio-icon-button studio-fullscreen-action" title="Toggle full screen" aria-label="Toggle full screen" onClick={() => void toggleFullscreen()}>{fullscreen ? "⊡" : "⛶"}</button>
            </div>
          </div>
          <div ref={canvasViewportRef} className={`studio-canvas-viewport${canvasOverflows ? " is-overflowing" : ""}`}>
            <div className="studio-canvas-zoom" style={{ width: canvasWidth, height: canvasHeight }}>
          <div className="story-canvas-frame" style={{
          width: STORY_CANVAS_WIDTH,
          height: STORY_CANVAS_HEIGHT,
            transform: `scale(${canvasScale})`,
          }} onPointerMove={onPointerMove} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
            <div className="story-canvas-preview">
              <StorySlideRenderer
                key={currentSlide.id}
                slide={currentSlide}
                selectedElementId={selectedElementId}
                onTextOverflowChange={setOverflowingTextIds}
                onElementClick={setSelectedElementId}
                onElementPointerDown={(event, elementId) => {
                  const element = currentSlide.elements.find((item) => item.id === elementId);
                  if (!element) return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  history.current.push(story);
                  setHistoryDepth(history.current.length);
                  setFutureDepth(0);
                  const image = event.currentTarget.querySelector("img");
                  const bounds = event.currentTarget.getBoundingClientRect();
                  const scale = image?.naturalWidth && image.naturalHeight
                    ? (element.fit === "contain"
                      ? Math.min(bounds.width / image.naturalWidth, bounds.height / image.naturalHeight)
                      : Math.max(bounds.width / image.naturalWidth, bounds.height / image.naturalHeight))
                    : 0;
                  drag.current = {
                    id: element.id,
                    pointer: event.pointerId,
                    x: event.clientX,
                    y: event.clientY,
                    originX: element.type === "image" && event.altKey ? element.imagePositionX ?? 50 : element.x,
                    originY: element.type === "image" && event.altKey ? element.imagePositionY ?? 50 : element.y,
                    width: element.width,
                    height: element.height,
                    overflowX: image ? Math.max(0, image.naturalWidth * scale - bounds.width) : 0,
                    overflowY: image ? Math.max(0, image.naturalHeight * scale - bounds.height) : 0,
                    mode: element.type === "image" && event.altKey ? "pan-image" : "move",
                  };
                  selectCanvasElement(element.id);
                }}
                onResizePointerDown={(event, elementId) => {
                  const element = currentSlide.elements.find((item) => item.id === elementId);
                  if (!element) return;
                  event.stopPropagation();
                  event.currentTarget.setPointerCapture(event.pointerId);
                  history.current.push(story);
                  setHistoryDepth(history.current.length);
                  setFutureDepth(0);
                  drag.current = {
                    id: element.id,
                    pointer: event.pointerId,
                    x: event.clientX,
                    y: event.clientY,
                    originX: element.x,
                    originY: element.y,
                    width: element.width,
                    height: element.height,
                    overflowX: 0,
                    overflowY: 0,
                    mode: "resize",
                  };
                }}
              />
              {overflowingTextIds.length > 0 && (
                <p className="story-canvas-overflow-warning" role="alert">
                  Text overflow detected. Expand the text box or reduce the font size.
                </p>
              )}
              <div className="studio-safe-area" aria-hidden="true" style={{
                inset: `${selectedTemplate.safeArea.vertical / 1280 * 100}% ${selectedTemplate.safeArea.horizontal / 720 * 100}%`,
              }}><span /><i /><b /></div>
              {debugMode && <>
                {renderModel.elements.map(({ source, bounds }) => <div key={`debug-${source.id}`} className="story-debug-bounds"
                  style={{ left: `${bounds.x}%`, top: `${bounds.y}%`, width: `${bounds.width}%`, height: `${bounds.height}%` }}>
                  <span>{source.id} · {bounds.x},{bounds.y} · {bounds.width}×{bounds.height}%</span>
                </div>)}
                <div className="story-debug-label">Slide {currentSlide.id} · {STORY_CANVAS_WIDTH}×{STORY_CANVAS_HEIGHT}</div>
              </>}
            </div>
          </div>
            </div>
          </div>
          <p className="story-canvas-hint studio-canvas-hint">9:16 canvas · Drag to position · Alt-drag images to crop · Use the corner handle to resize · Ctrl/⌘ Z to undo</p>
        </section>
        {showProperties && <button type="button" className="studio-inspector-backdrop" aria-label="Close slide settings" onClick={() => setShowProperties(false)} />}
        <aside className={`story-editor-properties studio-inspector${showProperties ? " open" : ""}`}>
          <div className="studio-inspector-heading">
            <h2>{selectedElement ? `Edit ${selectedElement.type}` : "Slide settings"}</h2>
            <button type="button" className="story-mobile-properties" onClick={() => setShowProperties(!showProperties)}>
              {showProperties ? "Hide" : "Properties"}
            </button>
          </div>
          <div className="studio-inspector-tabs" role="tablist" aria-label="Properties">
            {(["content", "media", "style", "layers", "animation"] as const).map((tab) => (
              <button type="button" role="tab" key={tab} aria-selected={inspectorTab === tab}
                className={inspectorTab === tab ? "active" : ""} onClick={() => selectInspectorTab(tab)}>
                {tab[0].toUpperCase() + tab.slice(1)}
              </button>
            ))}
          </div>
          <div ref={inspectorContentRef} className="studio-inspector-content custom-scrollbar">
            {selectedElement ? <>
              {inspectorTab === "content" && selectedElement.type === "text" && (
                <label>Text<textarea value={selectedElement.text ?? ""} onChange={(event) => updateElement(selectedElement.id, { text: event.target.value })} /></label>
              )}
              {inspectorTab === "content" && selectedElement.type === "image" && <>
                {selectedElement.src && <div className="studio-image-preview"><img src={selectedElement.src} alt={selectedElement.alt ?? ""} /></div>}
                <button type="button" className="studio-wide-button secondary" onClick={() => { setPickerTarget("replace-element"); setPickerOpen(true); }}>Replace image</button>
                <label>Alt text<input value={selectedElement.alt ?? ""} onChange={(event) => updateElement(selectedElement.id, { alt: event.target.value })} /></label>
                <label>Attribution<input value={selectedElement.attribution ?? ""} onChange={(event) => updateElement(selectedElement.id, { attribution: event.target.value })} /></label>
              </>}
              {inspectorTab === "media" && selectedElement.type === "image" && <>
                {selectedElement.src && <div className="studio-image-preview"><img src={selectedElement.src} alt={selectedElement.alt ?? ""} /></div>}
                <button type="button" className="studio-wide-button secondary" onClick={() => { setPickerTarget("replace-element"); setPickerOpen(true); }}>Replace image</button>
                <label>Image fit<select value={selectedElement.fit ?? "cover"} onChange={(event) => updateElement(selectedElement.id, { fit: event.target.value as "cover" | "contain" })}><option value="cover">Cover</option><option value="contain">Contain</option></select></label>
                <label>Horizontal crop<input type="range" min="0" max="100" value={selectedElement.imagePositionX ?? 50} onChange={(event) => updateElement(selectedElement.id, { imagePositionX: Number(event.target.value) })} /></label>
                <label>Vertical crop<input type="range" min="0" max="100" value={selectedElement.imagePositionY ?? 50} onChange={(event) => updateElement(selectedElement.id, { imagePositionY: Number(event.target.value) })} /></label>
                <label>Border radius (px)<input type="number" min="0" max="100" value={selectedElement.borderRadius ?? 0} onChange={(event) => updateElement(selectedElement.id, { borderRadius: Number(event.target.value) })} /></label>
              </>}
              {inspectorTab === "style" && selectedElement.type === "text" && <>
                <label>Font family<select value={selectedElement.fontFamily ?? "Newsreader"} onChange={(event) => updateElement(selectedElement.id, { fontFamily: event.target.value as StoryFontFamily })}>{STORY_FONT_OPTIONS.map((font) => <option key={font}>{font}</option>)}</select></label>
                <label>Font size<input type="number" min="12" max="72" value={selectedElement.fontSize ?? 28} onChange={(event) => updateElement(selectedElement.id, { fontSize: Number(event.target.value) })} /></label>
                <label>Font weight<select value={selectedElement.fontWeight ?? "600"} onChange={(event) => updateElement(selectedElement.id, { fontWeight: event.target.value as StoryElement["fontWeight"] })}>{["400", "500", "600", "700", "800"].map((weight) => <option key={weight}>{weight}</option>)}</select></label>
                <label>Line height<input type="number" min="0.8" max="2.5" step="0.05" value={selectedElement.lineHeight ?? 1.15} onChange={(event) => updateElement(selectedElement.id, { lineHeight: Number(event.target.value) })} /></label>
                <label>Letter spacing (px)<input type="number" min="-5" max="20" step="0.5" value={selectedElement.letterSpacing ?? 0} onChange={(event) => updateElement(selectedElement.id, { letterSpacing: Number(event.target.value) })} /></label>
                <label>Alignment<select value={selectedElement.align ?? "left"} onChange={(event) => updateElement(selectedElement.id, { align: event.target.value as StoryElement["align"] })}><option>left</option><option>center</option><option>right</option></select></label>
                <label>Text color<input type="color" value={selectedElement.color ?? "#ffffff"} onChange={(event) => updateElement(selectedElement.id, { color: event.target.value })} /></label>
                <button type="button" className="studio-wide-button secondary" onClick={() => saveTextStylePreset(selectedElement)}>Save text style for reuse</button>
              </>}
              {inspectorTab === "style" && selectedElement.type === "shape" && <>
                <label>Shape<select value={selectedElement.shape ?? "rectangle"} onChange={(event) => updateElement(selectedElement.id, { shape: event.target.value as StoryElement["shape"] })}>
                  <option value="rectangle">Rectangle</option><option value="circle">Circle</option><option value="ellipse">Ellipse</option>
                  <option value="line">Line</option><option value="triangle">Triangle</option><option value="diamond">Diamond</option>
                  <option value="arrow">Arrow</option><option value="star">Star</option>
                </select></label>
                <label>Fill<input type="color" value={selectedElement.fill ?? "#b5122b"} onChange={(event) => updateElement(selectedElement.id, { fill: event.target.value })} /></label>
                <label>Fill transparency<input type="range" min="0" max="1" step="0.05" value={selectedElement.fillOpacity ?? 1} onChange={(event) => updateElement(selectedElement.id, { fillOpacity: Number(event.target.value) })} /></label>
                <label>Border color<input type="color" value={selectedElement.borderColor ?? "#000000"} onChange={(event) => updateElement(selectedElement.id, { borderColor: event.target.value })} /></label>
                <label>Border width (px)<input type="number" min="0" max="20" value={selectedElement.borderWidth ?? 0} onChange={(event) => updateElement(selectedElement.id, { borderWidth: Number(event.target.value) })} /></label>
                {selectedElement.shape === "rectangle" && <label>Border radius (px)<input type="number" min="0" max="100" value={selectedElement.borderRadius ?? 8} onChange={(event) => updateElement(selectedElement.id, { borderRadius: Number(event.target.value) })} /></label>}
                <button type="button" className="studio-wide-button secondary" onClick={() => saveShapePreset(selectedElement)}>Save shape for reuse</button>
              </>}
              {inspectorTab === "style" && <>
                <label>Opacity<input type="range" min="0" max="1" step="0.05" value={selectedElement.opacity ?? 1} onChange={(event) => updateElement(selectedElement.id, { opacity: Number(event.target.value) })} /></label>
                <label>Rotation (degrees)<input type="number" min="-180" max="180" value={selectedElement.rotation ?? 0} onChange={(event) => updateElement(selectedElement.id, { rotation: Number(event.target.value) })} /></label>
              </>}
              {inspectorTab === "layers" && <>
                <div className="studio-position-grid">
                  <label>X %<input type="number" min="0" max="100" value={Math.round(selectedElement.x)} onChange={(event) => updateElement(selectedElement.id, { x: Number(event.target.value) })} /></label>
                  <label>Y %<input type="number" min="0" max="100" value={Math.round(selectedElement.y)} onChange={(event) => updateElement(selectedElement.id, { y: Number(event.target.value) })} /></label>
                  <label>Width %<input type="number" min="2" max="100" value={Math.round(selectedElement.width)} onChange={(event) => updateElement(selectedElement.id, { width: Number(event.target.value) })} /></label>
                  <label>Height %<input type="number" min="2" max="100" value={Math.round(selectedElement.height)} onChange={(event) => updateElement(selectedElement.id, { height: Number(event.target.value) })} /></label>
                </div>
                <div className="studio-inspector-actions">
                  <button type="button" onClick={() => duplicateElement(selectedElement)}>Duplicate</button>
                  <button type="button" onClick={() => moveLayer(selectedElement, 1)}>Bring forward</button>
                  <button type="button" onClick={() => moveLayer(selectedElement, -1)}>Send backward</button>
                  <button type="button" className="danger" onClick={() => {
                    replaceSlide((slide) => ({ ...slide, elements: slide.elements.filter((element) => element.id !== selectedElement.id) }));
                    setSelectedElementId("");
                  }}>Delete</button>
                </div>
              </>}
              {inspectorTab === "animation" && <>
                <label>Animation<select value={selectedElement.animation ?? ""} onChange={(event) => updateElement(selectedElement.id, { animation: (event.target.value || undefined) as StoryElement["animation"] })}><option value="">None</option>{["fade-in", "fly-in-left", "fly-in-right", "fly-in-top", "fly-in-bottom", "drop", "twirl-in", "whoosh-in-left", "whoosh-in-right", "zoom-in", "pulse"].map((item) => <option key={item}>{item}</option>)}</select></label>
                {selectedElement.animation && <label>Animation duration (ms)<input type="number" min="100" max="5000" step="100" value={selectedElement.animationDuration ?? 500} onChange={(event) => updateElement(selectedElement.id, { animationDuration: Number(event.target.value) })} /></label>}
              </>}
            </> : <>
              {inspectorTab === "content" && <>
                <p className="studio-help">Manage story details, desk, posters, and publishing from Story settings.</p>
                <button type="button" className="studio-wide-button secondary" onClick={() => toggleTool("settings")}>Open story settings</button>
                <label>Slide duration (seconds)<input type="number" min="5" max="30" value={currentSlide.duration} onChange={(event) => replaceSlide((slide) => ({ ...slide, duration: Number(event.target.value) }))} /></label>
                <label>Accessibility label<input value={currentSlide.accessibility?.label ?? ""} onChange={(event) => replaceSlide((slide) => ({ ...slide, accessibility: { ...slide.accessibility, label: event.target.value } }))} /></label>
                <label>Accessibility description<textarea value={currentSlide.accessibility?.description ?? ""} onChange={(event) => replaceSlide((slide) => ({ ...slide, accessibility: { ...slide.accessibility, description: event.target.value } }))} /></label>
              </>}
              {inspectorTab === "media" && <>
                <button type="button" className="studio-wide-button secondary" onClick={() => { setPickerTarget("background"); setPickerOpen(true); }}>Choose background image</button>
                {currentSlide.background.type === "image" && <>
                  <label>Image fit<select value={currentSlide.background.fit ?? "cover"} onChange={(event) => replaceSlide((slide) => ({ ...slide, background: { ...slide.background, fit: event.target.value as "cover" | "contain" } }))}><option value="cover">Cover</option><option value="contain">Contain</option></select></label>
                  <label>Focal point X<input type="range" min="0" max="100" value={currentSlide.background.positionX ?? 50} onChange={(event) => replaceSlide((slide) => ({ ...slide, background: { ...slide.background, positionX: Number(event.target.value) } }))} /></label>
                  <label>Focal point Y<input type="range" min="0" max="100" value={currentSlide.background.positionY ?? 50} onChange={(event) => replaceSlide((slide) => ({ ...slide, background: { ...slide.background, positionY: Number(event.target.value) } }))} /></label>
                </>}
                {currentSlide.background.type === "color" && <label>Background color<input type="color" value={currentSlide.background.color ?? "#171717"} onChange={(event) => replaceSlide((slide) => ({ ...slide, background: { ...slide.background, color: event.target.value } }))} /></label>}
              </>}
              {inspectorTab === "style" && <label>Overlay<select value={currentSlide.backdrop ?? ""} onChange={(event) => replaceSlide((slide) => ({ ...slide, backdrop: (event.target.value || undefined) as StorySlide["backdrop"] }))}><option value="">None</option><option value="top">Dark at top</option><option value="bottom">Dark at bottom</option></select></label>}
              {inspectorTab === "layers" && <div className="studio-layer-list">
                {!currentSlide.elements.length && <p className="studio-help">This slide has no elements.</p>}
                {currentSlide.elements.slice().sort((a, b) => b.zIndex - a.zIndex).map((element) => (
                  <button type="button" key={element.id} className={`studio-layer${selectedElementId === element.id ? " selected" : ""}`} onClick={() => selectElement(element.id)}>
                    <span>{element.type === "text" ? "T" : element.type === "image" ? "▧" : "◇"}</span>
                    <small>{element.type === "text" ? element.text?.slice(0, 24) || "Text" : element.type}</small>
                  </button>
                ))}
              </div>}
              {inspectorTab === "animation" && <p className="studio-help">Select an element to configure an AMP-supported entrance animation.</p>}
            </>}
          </div>
        </aside>
      </div>
      <footer className={`studio-timeline${timelineExpanded ? "" : " is-collapsed"}`}>
        <div className="studio-timeline-toolbar">
          <div className="studio-timeline-heading"><strong>Storyboard</strong><span>{story.slides.length} {story.slides.length === 1 ? "slide" : "slides"} · {storyDuration}s</span></div>
          <div className="studio-timeline-actions">
            <button type="button" className="studio-timeline-toggle"
              aria-label={timelineExpanded ? "Collapse storyboard" : "Expand storyboard"}
              aria-expanded={timelineExpanded} aria-controls="studio-timeline-list"
              title={timelineExpanded ? "Collapse storyboard" : "Expand storyboard"}
              onClick={() => setTimelineExpanded((expanded) => !expanded)}>
              {timelineExpanded ? "←" : "→"}
            </button>
            <button type="button" title="Duplicate selected slide" onClick={duplicateSlide}>Duplicate</button>
            <button type="button" title="Delete selected slide" onClick={deleteSlide} disabled={story.slides.length <= 1}>Delete</button>
            <button type="button" className="studio-add-slide" onClick={addSlide}>＋ Add slide</button>
          </div>
        </div>
        <div id="studio-timeline-list" ref={timelineRef} className="studio-timeline-list custom-scrollbar" hidden={!timelineExpanded} role="group" aria-label="Storyboard slides"
          onKeyDown={(event) => {
            if (!(event.target as HTMLElement).closest(".studio-timeline-slide")) return;
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
            event.preventDefault();
            const nextIndex = event.key === "Home" ? 0
              : event.key === "End" ? story.slides.length - 1
                : Math.max(0, Math.min(story.slides.length - 1, slideIndex + (event.key === "ArrowRight" ? 1 : -1)));
            setSlideIndex(nextIndex);
            setSelectedElementId("");
            timelineRef.current?.querySelectorAll<HTMLButtonElement>(".studio-timeline-slide")[nextIndex]?.focus();
          }}>
          {story.slides.map((slide, index) => (
            <StoryboardSlideCard key={slide.id} slide={slide} index={index} slideCount={story.slides.length}
              selected={slideIndex === index} onSelect={selectStoryboardSlide} onDuplicate={duplicateSlideAt}
              onDelete={deleteSlideAt} onMoveLeft={moveSlideLeft} onMoveRight={moveSlideRight}
              onReorder={reorderDraggedSlides} onCopy={copySlide} onPaste={pasteSlide} onOpenSettings={openSlideSettings} />
          ))}
          <button type="button" className="studio-timeline-add-tile" aria-label="Add slide" onClick={addSlide}>
            <span className="studio-timeline-add-preview" aria-hidden="true">＋</span>
            <small>Add slide</small>
          </button>
        </div>
      </footer>
      {showPublishing && <div className="studio-dialog-backdrop" role="presentation" onClick={() => setShowPublishing(false)}>
        <section className="studio-publish-dialog custom-scrollbar" role="dialog" aria-modal="true" aria-labelledby="studio-publish-title" onClick={(event) => event.stopPropagation()}>
          <div className="studio-panel-heading"><h2 id="studio-publish-title">Publishing readiness</h2><button type="button" className="studio-close" onClick={() => setShowPublishing(false)} aria-label="Close"><StudioCloseIcon /></button></div>
          <p>Review the checks below before publishing this Web Story.</p>
          <ul className="studio-readiness-list">
            <li className={metadataReady ? "ready" : "needs-attention"}>
              {metadataReady ? "✓" : "!"} Story title, description, and editorial desk
            </li>
            <li className={assetsReady ? "ready" : "needs-attention"}>
              {assetChecksPending ? "…" : assetsReady ? "✓" : "!"} Poster and publisher logo images load
            </li>
            <li className={imagesAccessible ? "ready" : "needs-attention"}>
              {imagesAccessible ? "✓" : "!"} Image accessibility text on all slides
            </li>
            <li className={imageCreditsReviewed ? "ready" : "needs-attention"}>
              {imageCreditsReviewed ? "✓" : "!"} Image attribution review {imageCreditsReviewed ? "" : "(check external image credits)"}
            </li>
            <li className={ampValidationStatus === "valid" ? "ready" : "needs-attention"}>
              {ampValidationStatus === "valid" ? "✓" : "!"} AMP validation {ampValidationStatus === "valid" ? "passed" : ampValidationStatus === "not-run" ? "not run" : "has issues"}
            </li>
            <li className={mayPublish ? "ready" : "needs-attention"}>
              {mayPublish ? "✓" : "!"} {reviewRequired ? "Editorial approval is required before publishing" : "Publishing permission for current status"}
            </li>
          </ul>
          {assetCheckErrors.length > 0 && <ul className="story-validation-errors">{assetCheckErrors.map((error) => <li key={error}>{error}</li>)}</ul>}
          {validationErrors.length > 0 && <ul className="story-validation-errors">{validationErrors.map((error, index) => <li key={`${error}-${index}`}>{error}</li>)}</ul>}
          <div className="studio-dialog-actions">
            <button type="button" className="studio-action" onClick={() => setShowPublishing(false)}>Keep editing</button>
            {reviewRequired
              ? <button type="button" className="studio-action primary" onClick={() => void submitForApproval()} disabled={busy || !recordId}>Submit for approval</button>
              : <button type="button" className="studio-action primary" onClick={() => void publishStory()} disabled={busy || !publishReady || validationErrors.length > 0 || !recordId}>Publish story</button>}
          </div>
        </section>
      </div>}
      {themeConfirmation && <div className="studio-dialog-backdrop" role="presentation" onClick={() => setThemeConfirmation(null)}>
        <section className="studio-publish-dialog" role="dialog" aria-modal="true" aria-labelledby="studio-theme-confirm-title" onClick={(event) => event.stopPropagation()}>
          <div className="studio-panel-heading">
            <h2 id="studio-theme-confirm-title">Apply {themeConfirmation.template.name}?</h2>
            <button type="button" className="studio-close" onClick={() => setThemeConfirmation(null)} aria-label="Close"><StudioCloseIcon /></button>
          </div>
          <p>
            Apply this theme to {themeConfirmation.scope === "slide" ? "the current slide" : "all slides"}?
            Existing text, media, links, attributions, slide order, and approval status are preserved.
            Typography and theme styling will be updated.
          </p>
          <div className="studio-dialog-actions">
            <button type="button" className="studio-action" onClick={() => setThemeConfirmation(null)}>Cancel</button>
            <button type="button" className="studio-action primary" onClick={confirmApplyTheme}>Apply theme</button>
          </div>
        </section>
      </div>}
      {templatePreview && templatePreviewSlide && <div className="studio-dialog-backdrop" role="presentation" onClick={() => setTemplatePreview(null)}>
        <section className="studio-template-dialog custom-scrollbar" role="dialog" aria-modal="true"
          aria-labelledby="studio-template-preview-title" onClick={(event) => event.stopPropagation()}>
          <div className="studio-panel-heading">
            <div><h2 id="studio-template-preview-title">{templatePreview.name}</h2><p>{templatePreview.description}</p></div>
            <button type="button" className="studio-close" onClick={() => setTemplatePreview(null)} aria-label="Close template preview"><StudioCloseIcon /></button>
          </div>
          <div className="studio-template-preview-canvas">
            <button
              type="button"
              className="studio-template-preview-arrow previous"
              aria-label="Previous template slide"
              disabled={templatePreviewIndex === 0}
              onClick={() => setTemplatePreviewIndex((index) => Math.max(0, index - 1))}
            >
              ‹
            </button>
            <TemplateRenderer slide={templatePreviewSlide} />
            <button
              type="button"
              className="studio-template-preview-arrow next"
              aria-label="Next template slide"
              disabled={templatePreviewIndex >= templatePreview.defaultSlideLayouts.length - 1}
              onClick={() => setTemplatePreviewIndex((index) =>
                Math.min(templatePreview.defaultSlideLayouts.length - 1, index + 1))}
            >
              ›
            </button>
            <span className="studio-template-preview-count">
              {templatePreviewIndex + 1} / {templatePreview.defaultSlideLayouts.length}
            </span>
          </div>
          <dl className="studio-template-details">
            <div><dt>Category</dt><dd>{templatePreview.category}</dd></div>
            <div><dt>Slides</dt><dd>{templatePreview.defaultSlideLayouts.length}</dd></div>
            <div><dt>Typography</dt><dd>{templatePreview.headingFont} + {templatePreview.bodyFont}</dd></div>
            <div><dt>Default layouts</dt><dd>{templatePreview.defaultSlideLayouts.map((id) =>
              STORY_LAYOUT_OPTIONS.find((layout) => layout.id === id)?.name,
            ).filter(Boolean).join(" · ")}</dd></div>
            {templatePreview.editorial && <>
              <div><dt>Best for</dt><dd>{templatePreview.editorial.bestFor}</dd></div>
              <div><dt>Sample-content notice</dt><dd>{templatePreview.editorial.sampleNotice}</dd></div>
            </>}
          </dl>
          <div className="studio-dialog-actions">
            <button type="button" className="studio-action" onClick={() => applyLayout(templatePreview, selectedLayout)}>
              Apply selected layout
            </button>
            <button type="button" className="studio-action" onClick={() => applyTheme(templatePreview, "slide")}>
              Apply to current slide
            </button>
            <button type="button" className="studio-action" onClick={() => applyTheme(templatePreview, "story")}>
              Apply theme to all slides
            </button>
            <button type="button" className="studio-action primary" onClick={() => createStoryFromTemplate(templatePreview)}>
              {storyId ? "Replace story slides" : "Create story from template"}
            </button>
          </div>
        </section>
      </div>}
      {showExportDialog && <div className="studio-dialog-backdrop" role="presentation" onClick={() => setShowExportDialog(false)}>
        <section className="studio-export-dialog custom-scrollbar" role="dialog" aria-modal="true"
          aria-labelledby="studio-export-title" onClick={(event) => event.stopPropagation()}>
          <div className="studio-panel-heading">
            <h2 id="studio-export-title">Export story JSON</h2>
            <button type="button" className="studio-close" onClick={() => setShowExportDialog(false)} aria-label="Close export"><StudioCloseIcon /></button>
          </div>
          <textarea className="studio-json-preview" readOnly value={exportStoryJson()} aria-label="Story JSON preview" />
          <div className="studio-dialog-actions">
            <button type="button" className="studio-action" onClick={() => void copyExportJson()}>Copy JSON</button>
            <button type="button" className="studio-action primary" onClick={downloadExportJson}>Download JSON</button>
          </div>
        </section>
      </div>}
      {pickerOpen && <FeatureImagePicker
        discoveryId={discoveryId}
        headline={story.title || "Web Story image"}
        initialSearchQuery={lastFreeImageSearchQuery}
        onSearchQueryChange={setLastFreeImageSearchQuery}
        onSelect={chooseImage}
        onClose={() => setPickerOpen(false)}
      />}
      {previewOpen && (
        <div className="story-editor-live-preview" role="dialog" aria-modal="true" aria-label="Web Story preview">
          <WebStoryPlayer
            title={story.title || "Untitled Web Story"}
            slug={story.slug || "preview"}
            deck={story.slides}
            adConfig={null}
            adMode="mock"
            onClose={() => setPreviewOpen(false)}
          />
        </div>
      )}
    </div>
  );
}
