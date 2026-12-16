"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import FeatureImagePicker, { type PickedImage } from "@/components/FeatureImagePicker";
import type { Section } from "@/lib/api";
import {
  STORY_TEMPLATES,
  templateSlideHeadings,
  storySlug,
} from "@/lib/webStoryAmp";
import type { StoryElement, StorySlide, StoryStatus } from "@/lib/webStories";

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
  seo: { title: string; description: string };
  featured: boolean;
};

const defaultSlide = (id = crypto.randomUUID()): StorySlide => ({
  id,
  order: 0,
  background: { type: "gradient", color: "#171717", gradientStart: "#171717", gradientEnd: "#b5122b", alt: "" },
  duration: 8,
  accessibility: { label: "", description: "" },
  elements: [],
});

const freshDraft = (): StoryDraft => ({
  title: "",
  slug: "",
  description: "",
  deskId: "",
  deskSlug: "",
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

function templateSlides(template: string, title: string): StorySlide[] {
  const headings = templateSlideHeadings(template);
  return headings.map((heading, index) => {
    const slide = defaultSlide();
    slide.order = index;
    slide.elements = [
      {
        id: crypto.randomUUID(), type: "text", x: 8, y: index === 0 ? 13 : 11, width: 84, height: 18,
        zIndex: 1, text: index === 0 ? title || "Your story headline" : heading,
        fontFamily: "Newsreader", fontSize: index === 0 ? 35 : 28, fontWeight: "700",
        color: "#ffffff", align: "left", animation: "fade-in", animationDuration: 500,
      },
      {
        id: crypto.randomUUID(), type: "text", x: 8, y: 58, width: 84, height: 22,
        zIndex: 2, text: index === 0 ? "Add verified introductory context." : "Add verified information from your sources.",
        fontFamily: "Arial", fontSize: 20, fontWeight: "400", color: "#ffffff", align: "left",
      },
    ];
    return slide;
  });
}

const SlideThumbnail = memo(function SlideThumbnail({ slide }: { slide: StorySlide }) {
  const background = slide.background;
  return (
    <div
      className="story-slide-thumbnail"
      style={{
        background: background.type === "gradient"
          ? `linear-gradient(145deg,${background.gradientStart},${background.gradientEnd})`
          : background.type === "color" ? background.color : "#171717",
        ...(background.type === "image" && background.src
          ? { backgroundImage: `url("${background.src.replace(/["\\]/g, "")}")`, backgroundSize: "cover", backgroundPosition: "center" }
          : {}),
      }}
      aria-hidden="true"
    >
      {slide.elements.filter((element) => element.type === "text" || element.type === "shape" || element.type === "image")
        .slice().sort((a, b) => a.zIndex - b.zIndex).map((element) => (
          <div
            key={element.id}
            className={`story-slide-thumbnail-element ${element.type}`}
            style={{
              left: `${element.x}%`,
              top: `${element.y}%`,
              width: `${element.width}%`,
              height: `${element.height}%`,
              zIndex: element.zIndex,
              ...(element.type === "text" ? {
                color: element.color,
                fontFamily: element.fontFamily,
                fontSize: `min(${element.fontSize ?? 18}px, 9cqw)`,
                fontWeight: element.fontWeight,
                textAlign: element.align,
              } : {}),
              ...(element.type === "shape" ? {
                background: element.fill,
                borderRadius: element.shape === "circle" ? "50%" : element.shape === "line" ? 0 : 4,
              } : {}),
              ...(element.type === "image" && element.src
                ? { backgroundImage: `url("${element.src.replace(/["\\]/g, "")}")` }
                : {}),
            }}
          >
            {element.type === "text" ? element.text : null}
          </div>
        ))}
    </div>
  );
});

function checkImageDimensions(url: string, width: number, height: number, label: string): Promise<string | null> {
  if (!url) return Promise.resolve(`${label} image is required.`);
  return new Promise((resolve) => {
    const image = new Image();
    const timeout = window.setTimeout(() => resolve(`${label} image could not be checked in time.`), 10_000);
    image.onload = () => {
      window.clearTimeout(timeout);
      resolve(image.naturalWidth >= width && image.naturalHeight >= height
        ? null
        : `${label} must be at least ${width}×${height}px (found ${image.naturalWidth}×${image.naturalHeight}px).`);
    };
    image.onerror = () => {
      window.clearTimeout(timeout);
      resolve(`${label} image could not be loaded.`);
    };
    image.src = url;
  });
}

function toDraft(value?: Record<string, unknown> | null): StoryDraft {
  if (!value) return freshDraft();
  return {
    title: String(value.title ?? ""),
    slug: String(value.slug ?? ""),
    description: String(value.description ?? ""),
    deskId: String(value.deskId ?? ""),
    deskSlug: String(value.deskSlug ?? ""),
    subsectionId: typeof value.subsectionId === "string" ? value.subsectionId : "",
    tags: Array.isArray(value.tags) ? value.tags.filter((tag): tag is string => typeof tag === "string") : [],
    language: String(value.language ?? "en"),
    relatedArticleIds: Array.isArray(value.relatedArticleIds) ? value.relatedArticleIds.filter((id): id is string => typeof id === "string") : [],
    posters: (value.posters as StoryDraft["posters"]) ?? { portrait: "", square: "", landscape: "" },
    publisherLogo: String(value.publisherLogo ?? "/logo.png"),
    slides: Array.isArray(value.slides) ? value.slides as StorySlide[] : [defaultSlide()],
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
}: {
  initial?: Record<string, unknown> | null;
  storyId?: string;
  desks: Section[];
  role: string;
  articleSlug?: string;
  discoveryId?: string;
}) {
  const router = useRouter();
  const studioRef = useRef<HTMLDivElement>(null);
  const [story, setStory] = useState<StoryDraft>(() => toDraft(initial));
  const [storyStatus, setStoryStatus] = useState<StoryStatus>(
    initial?.status === "pending" || initial?.status === "rejected" || initial?.status === "approved" ||
      initial?.status === "published" || initial?.status === "unpublished"
      ? initial.status
      : "draft",
  );
  const [recordId, setRecordId] = useState(storyId ?? "");
  const [slideIndex, setSlideIndex] = useState(0);
  const [selectedElementId, setSelectedElementId] = useState("");
  const [template, setTemplate] = useState("Breaking News");
  const [message, setMessage] = useState("");
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [ampValidationStatus, setAmpValidationStatus] = useState<"not-run" | "valid" | "invalid">("not-run");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [showProperties, setShowProperties] = useState(false);
  const [activeTool, setActiveTool] = useState<"templates" | "text" | "media" | "shapes" | "backgrounds" | "layers" | "animations" | "settings" | null>(null);
  const [settingsTab, setSettingsTab] = useState<"general" | "editorial" | "posters" | "seo" | "publishing">("general");
  const [zoom, setZoom] = useState(100);
  const [showPublishing, setShowPublishing] = useState(false);
  const [assetChecksPending, setAssetChecksPending] = useState(false);
  const [assetCheckErrors, setAssetCheckErrors] = useState<string[]>([]);
  const [fullscreen, setFullscreen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<"background" | "portrait" | "square" | "landscape" | "publisher-logo" | "element" | "replace-element">("background");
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
  const currentSlide = story.slides[slideIndex] ?? story.slides[0];
  const selectedElement = currentSlide?.elements.find((item) => item.id === selectedElementId);

  const updateStory = useCallback((mutate: (current: StoryDraft) => StoryDraft, remember = true) => {
    setStory((current) => {
      if (remember) {
        history.current.push(current);
        if (history.current.length > 40) history.current.shift();
        future.current = [];
        setHistoryDepth(history.current.length);
        setFutureDepth(0);
      }
      return mutate(current);
    });
    setDirty(true);
  }, []);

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

  const save = useCallback(async (silent = false) => {
    if (!story.title.trim()) {
      if (!silent) setMessage("Add a story title before saving.");
      return false;
    }
    if (!story.deskSlug || !story.deskId) {
      if (!silent) setMessage("Choose the editorial desk for this story.");
      return false;
    }
    setBusy(true);
    try {
      const payload = {
        ...story,
        slug: story.slug || storySlug(story.title),
        seo: { title: story.seo.title || story.title, description: story.seo.description || story.description },
      };
      const response = await fetch(recordId ? `/api/web-stories/${recordId}` : "/api/web-stories", {
        method: recordId ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) {
        setMessage(result.error || "Story could not be saved.");
        return false;
      }
      const savedId = String(result.story?._id ?? recordId);
      if (result.story?.status) setStoryStatus(result.story.status as StoryStatus);
      if (savedId && savedId !== recordId) {
        setRecordId(savedId);
        router.replace(`/admin/web-stories/${savedId}`);
      }
      setDirty(false);
      if (!silent) setMessage(result.story?.status === "pending"
        ? "Changes saved. This story is awaiting editorial review."
        : result.story?.status === "published"
          ? "Changes saved to the published story."
          : "Saved as a private draft.");
      return true;
    } catch {
      setMessage("The story could not be saved. Check your connection and try again.");
      return false;
    } finally {
      setBusy(false);
    }
  }, [recordId, router, story]);

  useEffect(() => {
    if (!recordId || !dirty) return;
    const timeout = window.setTimeout(() => void save(true), 1200);
    return () => window.clearTimeout(timeout);
  }, [dirty, recordId, save]);

  useEffect(() => {
    if ((!articleSlug && !discoveryId) || generated.current) return;
    generated.current = true;
    void (async () => {
      setMessage("Preparing a source-grounded story outline…");
      try {
        const response = await fetch("/api/web-stories/generate", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(articleSlug ? { articleSlug } : { discoveryId }),
        });
        const result = await response.json();
        if (!response.ok) {
          setMessage(result.error || "Story generation is unavailable. You can still create a story manually.");
          return;
        }
        const slides: StorySlide[] = result.slides.map((item: { title: string; text: string }, index: number) => ({
          ...defaultSlide(),
          order: index,
          ...(result.sourceSlug ? { relatedArticle: result.sourceSlug } : {}),
          elements: [
            {
              id: crypto.randomUUID(), type: "text", x: 8, y: 12, width: 84, height: 22, zIndex: 1,
              text: item.title, fontFamily: "Newsreader", fontSize: index === 0 ? 34 : 27,
              fontWeight: "700", color: "#ffffff", align: "left", animation: "fade-in",
            },
            {
              id: crypto.randomUUID(), type: "text", x: 8, y: 48, width: 84, height: 36, zIndex: 2,
              text: item.text, fontFamily: "Arial", fontSize: 20, fontWeight: "400",
              color: "#ffffff", align: "left",
            },
          ],
        }));
        const image = typeof result.sourceImage === "string" ? result.sourceImage : "";
        setStory({
          ...freshDraft(),
          title: result.title,
          slug: result.slug,
          description: result.description,
          deskId: result.deskId,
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
        setTemplate("News Explainer");
        setDirty(true);
        setMessage(result.notice || "Source-grounded draft prepared. Review every slide before submission.");
      } catch {
        setMessage("Story generation is unavailable. You can still create a story manually.");
      }
    })();
  }, [articleSlug, discoveryId]);

  const undo = () => {
    const previous = history.current.pop();
    if (!previous) return;
    future.current.push(story);
    setHistoryDepth(history.current.length);
    setFutureDepth(future.current.length);
    setStory(previous);
    setDirty(true);
  };
  const redo = () => {
    const next = future.current.pop();
    if (!next) return;
    history.current.push(story);
    setHistoryDepth(history.current.length);
    setFutureDepth(future.current.length);
    setStory(next);
    setDirty(true);
  };
  const addElement = (type: StoryElement["type"]) => {
    const element: StoryElement = {
      id: crypto.randomUUID(), type, x: 8, y: 30, width: 84, height: 18, zIndex: currentSlide.elements.length + 1,
      ...(type === "text" ? { text: "Add your text", fontFamily: "Newsreader" as const, fontSize: 28, fontWeight: "600" as const, color: "#ffffff", align: "left" as const } : {}),
      ...(type === "image" ? { src: "", alt: "", attribution: "" } : {}),
      ...(type === "shape" ? { shape: "rectangle" as const, fill: "#b5122b" } : {}),
    };
    if (type !== "image") {
      replaceSlide((slide) => ({ ...slide, elements: [...slide.elements, element] }));
      setSelectedElementId(element.id);
    } else {
      setPickerTarget("element");
      setPickerOpen(true);
    }
  };
  const addSlide = () => {
    updateStory((current) => {
      const next = [...current.slides, defaultSlide()];
      return { ...current, slides: next.map((slide, index) => ({ ...slide, order: index })) };
    });
    setSlideIndex(story.slides.length);
  };
  const duplicateSlide = () => {
    const duplicate = { ...currentSlide, id: crypto.randomUUID(), elements: currentSlide.elements.map((element) => ({ ...element, id: crypto.randomUUID() })) };
    updateStory((current) => {
      const slides = [...current.slides];
      slides.splice(slideIndex + 1, 0, duplicate);
      return { ...current, slides: slides.map((slide, index) => ({ ...slide, order: index })) };
    });
    setSlideIndex(slideIndex + 1);
  };
  const deleteSlide = () => {
    if (story.slides.length <= 1) return;
    updateStory((current) => {
      const slides = current.slides.filter((_, index) => index !== slideIndex).map((slide, index) => ({ ...slide, order: index }));
      return { ...current, slides };
    });
    setSlideIndex(Math.max(0, slideIndex - 1));
  };
  const reorderSlides = (from: number, to: number) => {
    if (from === to) return;
    updateStory((current) => {
      const slides = [...current.slides];
      const [moved] = slides.splice(from, 1);
      slides.splice(to, 0, moved);
      return { ...current, slides: slides.map((slide, index) => ({ ...slide, order: index })) };
    });
    setSlideIndex(to);
  };

  const submitForApproval = async () => {
    if (!(await save(true)) || !recordId) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/web-stories/${recordId}/actions`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "submit" }),
      });
      const result = await response.json();
      if (!response.ok) { setMessage(result.error || "Submission failed."); return; }
      setStoryStatus("pending");
      setMessage("Submitted for editorial approval.");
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
        setMessage(result.error || "Publishing failed.");
        setValidationErrors(result.validation?.errors ?? []);
        return;
      }
      setStoryStatus("published");
      setMessage("Web Story published.");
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
      setMessage(result.validation?.status === "valid" ? "AMP validation passed." : "Fix AMP validation errors before publishing.");
    } finally { setBusy(false); }
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const deltaX = (event.clientX - active.x) / rect.width * 100;
    const deltaY = (event.clientY - active.y) / rect.height * 100;
    const activeElement = currentSlide.elements.find((element) => element.id === active.id);
    if (active.mode === "pan-image") {
      updateElement(active.id, {
        imagePositionX: active.overflowX > 0
          ? Math.max(0, Math.min(100, active.originX - (event.clientX - active.x) / active.overflowX * 100))
          : active.originX,
        imagePositionY: active.overflowY > 0
          ? Math.max(0, Math.min(100, active.originY - (event.clientY - active.y) / active.overflowY * 100))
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
      setSelectedElementId(element.id);
    } else if (pickerTarget === "replace-element") {
      updateElement(selectedElementId, { src: image.url, alt: image.alt, attribution: image.credit });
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
    setSelectedElementId(duplicate.id);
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
      checkImageDimensions(story.posters.portrait, 640, 853, "Portrait poster"),
      checkImageDimensions(story.posters.square, 640, 640, "Square poster"),
      checkImageDimensions(story.posters.landscape, 853, 640, "Landscape poster"),
      checkImageDimensions(story.publisherLogo, 96, 96, "Publisher logo"),
    ]);
    if (!(await save(true))) {
      setValidationErrors(["Complete the required story metadata and save before running AMP validation."]);
      setAmpValidationStatus("invalid");
      setAssetCheckErrors((await imageChecks).filter((error): error is string => Boolean(error)));
      setAssetChecksPending(false);
      return;
    }
    try {
      const response = await fetch(`/api/web-stories/${recordId}/validate`, { method: "POST" });
      const result = await response.json();
      if (!response.ok) {
        setValidationErrors([result.error || "AMP validation could not run."]);
        setAmpValidationStatus("invalid");
      } else {
        setValidationErrors(result.validation?.errors ?? []);
        setAmpValidationStatus(result.validation?.status ?? "invalid");
        if (result.validation?.status !== "valid") setMessage("Fix the validation issues before publishing.");
      }
    } catch {
      setValidationErrors(["AMP validation could not run. Check your connection and try again."]);
      setAmpValidationStatus("invalid");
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
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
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
  const metadataReady = story.title.trim().length >= 5 && Boolean(story.description.trim()) && Boolean(story.deskId);
  const imagesAccessible = story.slides.every((slide) =>
    (slide.background.type !== "image" || Boolean(slide.background.alt?.trim())) &&
    slide.elements.every((element) => element.type !== "image" || Boolean(element.alt?.trim())),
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
    <div className="story-editor story-studio" ref={studioRef}>
      <header className="studio-topbar">
        <Link href="/admin/web-stories" className="studio-back" title="Back to Web Stories">← <span>Stories</span></Link>
        <div className="studio-title-block">
          <label className="story-editor-title"><span className="sr-only">Story title</span>
          <input value={story.title} placeholder="Untitled Web Story" onChange={(event) => updateStory((current) => ({
            ...current, title: event.target.value, slug: current.slug ? current.slug : storySlug(event.target.value),
          }))} />
          </label>
          <span className={`studio-status status-${storyStatus}`}>{storyStatus}</span>
          <span className={`studio-save-state${dirty ? " is-dirty" : ""}`} role="status">{saveLabel}</span>
        </div>
        <div className="studio-top-actions">
          <button type="button" className="studio-icon-button" title="Undo (Ctrl+Z)" aria-label="Undo" onClick={undo} disabled={!historyDepth}>↶</button>
          <button type="button" className="studio-icon-button" title="Redo (Ctrl+Y)" aria-label="Redo" onClick={redo} disabled={!futureDepth}>↷</button>
          {recordId && <Link className="studio-action" href={`/api/web-stories/${recordId}/preview`} target="_blank">Preview</Link>}
          <button type="button" className="studio-action" onClick={() => toggleTool("settings")}>Story settings</button>
          <button type="button" className="studio-action" onClick={() => void save()} disabled={busy}>Save draft</button>
          {role !== "admin" && ["draft", "rejected"].includes(storyStatus) && <button type="button" className="studio-action primary" onClick={() => void submitForApproval()} disabled={busy || !recordId}>Submit for approval</button>}
          {((role === "admin" && ["draft", "rejected"].includes(storyStatus)) ||
            (["admin", "editor"].includes(role) && ["approved", "unpublished"].includes(storyStatus))) &&
            <button type="button" className="studio-action primary" onClick={() => void openPublisher()} disabled={busy || !recordId}>Publish</button>}
          {storyStatus === "pending" && <span className="studio-pending">Awaiting approval</span>}
        </div>
      </header>
      {message && <p className="studio-live-message" role="status">{message}</p>}
      <div className={`story-editor-workspace studio-workspace${activeTool ? " has-tool-panel" : ""}`}>
        <nav className="studio-tool-rail" aria-label="Story tools">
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
              <span aria-hidden="true">{icon}</span><small>{label}</small>
            </button>
          ))}
        </nav>
        {activeTool && <aside className="studio-tool-panel" aria-label={`${activeTool} panel`}>
          <div className="studio-panel-heading">
            <h2>{activeTool === "settings" ? "Story settings" : activeTool[0].toUpperCase() + activeTool.slice(1)}</h2>
            <button type="button" className="studio-close" onClick={() => setActiveTool(null)} aria-label="Close panel">×</button>
          </div>
          {activeTool === "templates" && <div className="studio-panel-content">
            <label>Story template<select value={template} onChange={(event) => setTemplate(event.target.value)}>{STORY_TEMPLATES.map((item) => <option key={item}>{item}</option>)}</select></label>
            <button type="button" className="studio-wide-button" onClick={() => {
              updateStory((current) => ({ ...current, slides: templateSlides(template, current.title) }));
              setSlideIndex(0);
              setSelectedElementId("");
            }}>Apply template</button>
          </div>}
          {activeTool === "text" && <div className="studio-panel-content">
            <p className="studio-help">Add text to this slide, then edit its style in the inspector.</p>
            <button type="button" className="studio-add-card" onClick={() => addElement("text")}><strong>T</strong><span>Add text box</span></button>
          </div>}
          {activeTool === "media" && <div className="studio-panel-content">
            <p className="studio-help">Search free image libraries, browse your media library, or upload an image.</p>
            <button type="button" className="studio-wide-button" onClick={() => addElement("image")}>Choose media</button>
            <button type="button" className="studio-wide-button secondary" onClick={() => { setPickerTarget("background"); setPickerOpen(true); }}>Set as background</button>
          </div>}
          {activeTool === "shapes" && <div className="studio-panel-content">
            <p className="studio-help">Add a shape, then choose its shape and color in the inspector.</p>
            <button type="button" className="studio-add-card" onClick={() => addElement("shape")}><strong>◇</strong><span>Add shape</span></button>
          </div>}
          {activeTool === "backgrounds" && <div className="studio-panel-content">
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
          {activeTool === "layers" && <div className="studio-panel-content studio-layer-list">
            {!currentSlide.elements.length && <p className="studio-help">Elements you add to this slide will appear here.</p>}
            {currentSlide.elements.slice().sort((a, b) => b.zIndex - a.zIndex).map((element) => (
              <div className={`studio-layer${selectedElementId === element.id ? " selected" : ""}`} key={element.id}>
                <button type="button" className="studio-layer-select" onClick={() => setSelectedElementId(element.id)}>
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
          {activeTool === "animations" && <div className="studio-panel-content">
            {selectedElement ? <>
              <p className="studio-help">Animation applies to the selected element.</p>
              <label>Entrance animation<select value={selectedElement.animation ?? ""} onChange={(event) => updateElement(selectedElement.id, { animation: (event.target.value || undefined) as StoryElement["animation"] })}>
                <option value="">None</option>{["fade-in", "fly-in-left", "fly-in-right", "fly-in-top", "fly-in-bottom", "drop", "twirl-in", "whoosh-in-left", "whoosh-in-right", "zoom-in", "pulse"].map((item) => <option key={item}>{item}</option>)}
              </select></label>
              {selectedElement.animation && <label>Duration (ms)<input type="number" min="100" max="5000" step="100" value={selectedElement.animationDuration ?? 500} onChange={(event) => updateElement(selectedElement.id, { animationDuration: Number(event.target.value) })} /></label>}
            </> : <p className="studio-help">Select an element to edit its animation.</p>}
          </div>}
          {activeTool === "settings" && <div className="studio-settings-panel">
            <div className="studio-settings-tabs" role="tablist" aria-label="Story settings">
              {(["general", "editorial", "posters", "seo", "publishing"] as const).map((tab) => (
                <button key={tab} type="button" role="tab" aria-selected={settingsTab === tab}
                  className={settingsTab === tab ? "active" : ""} onClick={() => setSettingsTab(tab)}>{tab}</button>
              ))}
            </div>
            <div className="studio-panel-content">
              {settingsTab === "general" && <>
                <label>Story title<input value={story.title} maxLength={110} onChange={(event) => updateStory((current) => ({ ...current, title: event.target.value }))} /></label>
                <label>Description<textarea value={story.description} maxLength={300} onChange={(event) => updateStory((current) => ({ ...current, description: event.target.value }))} /></label>
                <label>Story URL<input value={story.slug} onChange={(event) => updateStory((current) => ({ ...current, slug: storySlug(event.target.value) }))} /></label>
                <label>Language<input value={story.language} onChange={(event) => updateStory((current) => ({ ...current, language: event.target.value }))} /></label>
                <label>Tags<input value={story.tags.join(", ")} onChange={(event) => updateStory((current) => ({ ...current, tags: event.target.value.split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, 20) }))} placeholder="Separate tags with commas" /></label>
                <label>Related article slugs<input value={story.relatedArticleIds.join(", ")} onChange={(event) => updateStory((current) => ({ ...current, relatedArticleIds: event.target.value.split(",").map((slug) => slug.trim()).filter(Boolean).slice(0, 20) }))} placeholder="Separate slugs with commas" /></label>
              </>}
              {settingsTab === "editorial" && <>
                <label>Editorial desk<select value={story.deskSlug} onChange={(event) => {
                  const desk = desks.find((item) => item.slug === event.target.value);
                  updateStory((current) => ({ ...current, deskSlug: desk?.slug ?? "", deskId: desk?.id ?? "", subsectionId: "" }));
                }}><option value="">Choose desk</option>{desks.map((desk) => <option value={desk.slug} key={desk.slug}>{desk.name}</option>)}</select></label>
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
                <p className="studio-help">Story is <strong>{storyStatus}</strong>. Save your work before previewing or submitting it.</p>
                <button type="button" className="studio-wide-button secondary" onClick={() => void validate()} disabled={busy || !recordId}>Run AMP validation</button>
                {validationErrors.length > 0 && <ul className="story-validation-errors">{validationErrors.map((error, index) => <li key={`${error}-${index}`}>{error}</li>)}</ul>}
                {validationErrors.length === 0 && <p className="studio-check-ok">No AMP validation errors recorded.</p>}
              </>}
            </div>
          </div>}
        </aside>}
        <section className="story-editor-stage studio-stage" aria-label="Editable Web Story canvas">
          <div className="studio-canvas-controls">
            <span>Slide {slideIndex + 1} of {story.slides.length}</span>
            <div>
              <button type="button" className="studio-icon-button" aria-label="Zoom out" title="Zoom out" onClick={() => setZoom((value) => Math.max(25, value - 10))} disabled={zoom <= 25}>−</button>
              <span className="studio-zoom-label">{zoom}%</span>
              <button type="button" className="studio-icon-button" aria-label="Zoom in" title="Zoom in" onClick={() => setZoom((value) => Math.min(200, value + 10))} disabled={zoom >= 200}>+</button>
              <button type="button" className="studio-action" onClick={() => setZoom(100)}>Fit</button>
              <button type="button" className="studio-icon-button" title="Toggle full screen" aria-label="Toggle full screen" onClick={() => void toggleFullscreen()}>{fullscreen ? "⊡" : "⛶"}</button>
            </div>
          </div>
          <div className="studio-canvas-viewport">
            <div className="studio-canvas-zoom" style={{ transform: `scale(${zoom / 100})` }}>
          <div className="story-canvas-frame" onPointerMove={onPointerMove} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
            <div className="story-canvas-preview" style={{
              background: currentSlide.background.type === "gradient"
                ? `linear-gradient(145deg,${currentSlide.background.gradientStart},${currentSlide.background.gradientEnd})`
                : currentSlide.background.color || "#171717",
              ...(currentSlide.background.type === "image" && currentSlide.background.src
                ? { backgroundImage: `url("${currentSlide.background.src.replace(/["\\]/g, "")}")`, backgroundSize: "cover", backgroundPosition: "center" } : {}),
            }}>
              {currentSlide.backdrop && <div className="story-page-backdrop" aria-hidden="true" style={{
                background: currentSlide.backdrop === "bottom"
                  ? "linear-gradient(to top,rgba(0,0,0,.68),transparent)"
                  : "linear-gradient(to bottom,rgba(0,0,0,.68),transparent)",
              }} />}
              <div className="studio-safe-area" aria-hidden="true"><span /><i /><b /></div>
              {currentSlide.elements.slice().sort((a, b) => a.zIndex - b.zIndex).map((element) => (
                <div key={element.id} className={`story-canvas-element${element.type === "image" ? " story-canvas-element-image" : ""}${selectedElementId === element.id ? " selected" : ""}`}
                  style={{
                    left: `${element.x}%`, top: `${element.y}%`, width: `${element.width}%`, height: `${element.height}%`,
                    zIndex: element.zIndex,
                    ...(element.type === "text" ? {
                      fontFamily: element.fontFamily, fontSize: `min(${element.fontSize}px, 9vw)`,
                      fontWeight: element.fontWeight, color: element.color, textAlign: element.align,
                      ...(element.backdropGradient ? {
                        background: element.backdropGradient === "bottom"
                          ? "linear-gradient(to top,rgba(0,0,0,.78),transparent)"
                          : "linear-gradient(to bottom,rgba(0,0,0,.78),transparent)",
                      } : {}),
                    } : {}),
                    ...(element.type === "shape" ? { background: element.fill, borderRadius: element.shape === "circle" ? "50%" : element.shape === "line" ? "0" : "8px" } : {}),
                  }}
                  onPointerDown={(event) => {
                    if (event.target !== event.currentTarget) return;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    history.current.push(story);
                    setHistoryDepth(history.current.length);
                    setFutureDepth(0);
                    const image = element.type === "image" ? event.currentTarget.querySelector("img") : null;
                    const bounds = event.currentTarget.getBoundingClientRect();
                    const scale = image?.naturalWidth && image.naturalHeight
                      ? Math.max(bounds.width / image.naturalWidth, bounds.height / image.naturalHeight)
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
                    setSelectedElementId(element.id);
                  }}
                  onClick={() => setSelectedElementId(element.id)}
                >
                  {element.type === "text" ? element.text : element.type === "image" && element.src
                    // This image is displayed inside the editor canvas, so next/image layout wrappers are unsuitable.
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img className="story-element-image" src={element.src} alt={element.alt ?? ""} draggable={false}
                        style={{ objectPosition: `${element.imagePositionX ?? 50}% ${element.imagePositionY ?? 50}%` }} />
                    : null}
                  {selectedElementId === element.id && <button type="button" className="story-resize-handle" aria-label="Resize element"
                    onPointerDown={(event) => {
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
                    }} />}
                </div>
              ))}
            </div>
          </div>
            </div>
          </div>
          <p className="story-canvas-hint studio-canvas-hint">9:16 canvas · Drag to position · Alt-drag images to crop · Use the corner handle to resize · Ctrl/⌘ Z to undo</p>
        </section>
        <aside className={`story-editor-properties studio-inspector${showProperties ? " open" : ""}`}>
          <div className="studio-inspector-heading">
            <h2>{selectedElement ? `Edit ${selectedElement.type}` : "Slide settings"}</h2>
            <button type="button" className="story-mobile-properties" onClick={() => setShowProperties(!showProperties)}>
              {showProperties ? "Hide" : "Properties"}
            </button>
          </div>
          <div className="studio-inspector-content">
            {selectedElement ? <>
              {selectedElement.type === "text" && <>
                <label>Text<textarea value={selectedElement.text ?? ""} onChange={(event) => updateElement(selectedElement.id, { text: event.target.value })} /></label>
                <label>Font family<select value={selectedElement.fontFamily ?? "Newsreader"} onChange={(event) => updateElement(selectedElement.id, { fontFamily: event.target.value as StoryElement["fontFamily"] })}><option>Newsreader</option><option>Poppins</option><option>Arial</option><option>Georgia</option><option>sans-serif</option></select></label>
                <label>Font size<input type="number" min="12" max="72" value={selectedElement.fontSize ?? 28} onChange={(event) => updateElement(selectedElement.id, { fontSize: Number(event.target.value) })} /></label>
                <label>Font weight<select value={selectedElement.fontWeight ?? "600"} onChange={(event) => updateElement(selectedElement.id, { fontWeight: event.target.value as StoryElement["fontWeight"] })}>{["400", "500", "600", "700", "800"].map((weight) => <option key={weight}>{weight}</option>)}</select></label>
                <label>Alignment<select value={selectedElement.align ?? "left"} onChange={(event) => updateElement(selectedElement.id, { align: event.target.value as StoryElement["align"] })}><option>left</option><option>center</option><option>right</option></select></label>
                <label>Text color<input type="color" value={selectedElement.color ?? "#ffffff"} onChange={(event) => updateElement(selectedElement.id, { color: event.target.value })} /></label>
                <label>Text backdrop<select value={selectedElement.backdropGradient ?? ""} onChange={(event) => updateElement(selectedElement.id, { backdropGradient: (event.target.value || undefined) as StoryElement["backdropGradient"] })}>
                  <option value="">None</option><option value="bottom">Black to transparent · bottom</option><option value="top">Black to transparent · top</option>
                </select></label>
              </>}
              {selectedElement.type === "image" && <>
                {selectedElement.src && <div className="studio-image-preview"><img src={selectedElement.src} alt={selectedElement.alt ?? ""} /></div>}
                <button type="button" className="studio-wide-button secondary" onClick={() => { setPickerTarget("replace-element"); setPickerOpen(true); }}>Replace image</button>
                <label>Alt text<input value={selectedElement.alt ?? ""} onChange={(event) => updateElement(selectedElement.id, { alt: event.target.value })} /></label>
                <label>Attribution<input value={selectedElement.attribution ?? ""} onChange={(event) => updateElement(selectedElement.id, { attribution: event.target.value })} /></label>
                <label>Horizontal crop<input type="range" min="0" max="100" value={selectedElement.imagePositionX ?? 50} onChange={(event) => updateElement(selectedElement.id, { imagePositionX: Number(event.target.value) })} /></label>
                <label>Vertical crop<input type="range" min="0" max="100" value={selectedElement.imagePositionY ?? 50} onChange={(event) => updateElement(selectedElement.id, { imagePositionY: Number(event.target.value) })} /></label>
              </>}
              {selectedElement.type === "shape" && <><label>Shape<select value={selectedElement.shape ?? "rectangle"} onChange={(event) => updateElement(selectedElement.id, { shape: event.target.value as StoryElement["shape"] })}><option>rectangle</option><option>circle</option><option>line</option></select></label><label>Fill<input type="color" value={selectedElement.fill ?? "#b5122b"} onChange={(event) => updateElement(selectedElement.id, { fill: event.target.value })} /></label></>}
              <div className="studio-position-grid">
                <label>X %<input type="number" min="0" max="100" value={Math.round(selectedElement.x)} onChange={(event) => updateElement(selectedElement.id, { x: Number(event.target.value) })} /></label>
                <label>Y %<input type="number" min="0" max="100" value={Math.round(selectedElement.y)} onChange={(event) => updateElement(selectedElement.id, { y: Number(event.target.value) })} /></label>
                <label>Width %<input type="number" min="2" max="100" value={Math.round(selectedElement.width)} onChange={(event) => updateElement(selectedElement.id, { width: Number(event.target.value) })} /></label>
                <label>Height %<input type="number" min="2" max="100" value={Math.round(selectedElement.height)} onChange={(event) => updateElement(selectedElement.id, { height: Number(event.target.value) })} /></label>
              </div>
              <label>Animation<select value={selectedElement.animation ?? ""} onChange={(event) => updateElement(selectedElement.id, { animation: (event.target.value || undefined) as StoryElement["animation"] })}><option value="">None</option>{["fade-in", "fly-in-left", "fly-in-right", "fly-in-top", "fly-in-bottom", "drop", "twirl-in", "whoosh-in-left", "whoosh-in-right", "zoom-in", "pulse"].map((item) => <option key={item}>{item}</option>)}</select></label>
              {selectedElement.animation && <label>Animation duration (ms)<input type="number" min="100" max="5000" step="100" value={selectedElement.animationDuration ?? 500} onChange={(event) => updateElement(selectedElement.id, { animationDuration: Number(event.target.value) })} /></label>}
              <div className="studio-inspector-actions">
                <button type="button" onClick={() => duplicateElement(selectedElement)}>Duplicate</button>
                <button type="button" onClick={() => moveLayer(selectedElement, 1)}>Bring forward</button>
                <button type="button" className="danger" onClick={() => {
                  replaceSlide((slide) => ({ ...slide, elements: slide.elements.filter((element) => element.id !== selectedElement.id) }));
                  setSelectedElementId("");
                }}>Delete</button>
              </div>
            </> : <>
              <p className="studio-help">Manage story details, desk, posters, and publishing from Story settings.</p>
              <button type="button" className="studio-wide-button secondary" onClick={() => toggleTool("settings")}>Open story settings</button>
              <label>Slide duration (seconds)<input type="number" min="5" max="30" value={currentSlide.duration} onChange={(event) => replaceSlide((slide) => ({ ...slide, duration: Number(event.target.value) }))} /></label>
              <label>Accessibility label<input value={currentSlide.accessibility?.label ?? ""} onChange={(event) => replaceSlide((slide) => ({ ...slide, accessibility: { ...slide.accessibility, label: event.target.value } }))} /></label>
              <label>Accessibility description<textarea value={currentSlide.accessibility?.description ?? ""} onChange={(event) => replaceSlide((slide) => ({ ...slide, accessibility: { ...slide.accessibility, description: event.target.value } }))} /></label>
            </>}
          </div>
        </aside>
      </div>
      <footer className="studio-timeline">
        <div className="studio-timeline-toolbar">
          <div><strong>Slides</strong><span>{story.slides.length} slides · {storyDuration}s total</span></div>
          <div>
            <button type="button" title="Duplicate selected slide" onClick={duplicateSlide}>Duplicate</button>
            <button type="button" title="Delete selected slide" onClick={deleteSlide} disabled={story.slides.length <= 1}>Delete</button>
            <button type="button" className="studio-add-slide" onClick={addSlide}>＋ Add slide</button>
          </div>
        </div>
        <div className="studio-timeline-list">
          {story.slides.map((slide, index) => (
            <button type="button" draggable key={slide.id} className={`studio-timeline-slide${slideIndex === index ? " active" : ""}`}
              onClick={() => { setSlideIndex(index); setSelectedElementId(""); }}
              onDragStart={(event) => event.dataTransfer.setData("text/plain", String(index))}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => { event.preventDefault(); reorderSlides(Number(event.dataTransfer.getData("text/plain")), index); }}>
              <SlideThumbnail slide={slide} />
              <span className="studio-slide-number">{index + 1}</span>
              <small>{slide.duration}s · {slide.elements.find((element) => element.type === "text")?.text?.slice(0, 20) || "Slide"}</small>
            </button>
          ))}
          <button type="button" className="studio-timeline-add-tile" onClick={addSlide}>＋<span>Add slide</span></button>
        </div>
      </footer>
      {showPublishing && <div className="studio-dialog-backdrop" role="presentation" onClick={() => setShowPublishing(false)}>
        <section className="studio-publish-dialog" role="dialog" aria-modal="true" aria-labelledby="studio-publish-title" onClick={(event) => event.stopPropagation()}>
          <div className="studio-panel-heading"><h2 id="studio-publish-title">Publishing readiness</h2><button type="button" className="studio-close" onClick={() => setShowPublishing(false)} aria-label="Close">×</button></div>
          <p>Review the checks below before publishing this Web Story.</p>
          <ul className="studio-readiness-list">
            <li className={metadataReady ? "ready" : "needs-attention"}>
              {metadataReady ? "✓" : "!"} Story title, description, and editorial desk
            </li>
            <li className={assetsReady ? "ready" : "needs-attention"}>
              {assetChecksPending ? "…" : assetsReady ? "✓" : "!"} Poster and publisher logo image dimensions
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
      {pickerOpen && <FeatureImagePicker headline={story.title || "Web Story image"} onSelect={chooseImage} onClose={() => setPickerOpen(false)} />}
    </div>
  );
}
