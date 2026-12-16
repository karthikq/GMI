"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import FeatureImagePicker, { type PickedImage } from "@/components/FeatureImagePicker";
import type { Section } from "@/lib/api";
import {
  STORY_TEMPLATES,
  templateSlideHeadings,
  storySlug,
} from "@/lib/webStoryAmp";
import type { StoryElement, StorySlide } from "@/lib/webStories";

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
  const [story, setStory] = useState<StoryDraft>(() => toDraft(initial));
  const [recordId, setRecordId] = useState(storyId ?? "");
  const [slideIndex, setSlideIndex] = useState(0);
  const [selectedElementId, setSelectedElementId] = useState("");
  const [template, setTemplate] = useState("Breaking News");
  const [message, setMessage] = useState("");
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [showProperties, setShowProperties] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<"background" | "portrait" | "square" | "landscape" | "element">("background");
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
      setMessage("Submitted for editorial approval.");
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
      setMessage(result.validation?.status === "valid" ? "AMP validation passed." : "Fix AMP validation errors before publishing.");
    } finally { setBusy(false); }
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const deltaX = (event.clientX - active.x) / rect.width * 100;
    const deltaY = (event.clientY - active.y) / rect.height * 100;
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
      updateElement(active.id, {
        x: Math.max(0, Math.min(100 - (selectedElement?.width ?? 0), active.originX + deltaX)),
        y: Math.max(0, Math.min(100 - (selectedElement?.height ?? 0), active.originY + deltaY)),
      }, false);
    } else {
      updateElement(active.id, {
        width: Math.max(2, Math.min(100 - (selectedElement?.x ?? 0), active.width + deltaX)),
        height: Math.max(2, Math.min(100 - (selectedElement?.y ?? 0), active.height + deltaY)),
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
    } else {
      updateStory((current) => ({ ...current, posters: { ...current.posters, [pickerTarget]: image.url } }));
    }
    setPickerOpen(false);
  };

  return (
    <div className="story-editor">
      <header className="story-editor-toolbar">
        <Link href="/admin/web-stories" className="story-editor-back">← Stories</Link>
        <label className="story-editor-title"><span className="sr-only">Story title</span>
          <input value={story.title} placeholder="Untitled Web Story" onChange={(event) => updateStory((current) => ({
            ...current, title: event.target.value, slug: current.slug ? current.slug : storySlug(event.target.value),
          }))} />
        </label>
        <button type="button" className="button small" onClick={undo} disabled={!historyDepth}>Undo</button>
        <button type="button" className="button small" onClick={redo} disabled={!futureDepth}>Redo</button>
        {recordId && <Link className="button small" href={`/api/web-stories/${recordId}/preview`} target="_blank">Preview</Link>}
        <button type="button" className="button small primary" onClick={() => void save()} disabled={busy}>{busy ? "Saving…" : "Save"}</button>
      </header>
      {message && <p className="story-editor-message" role="status">{message}</p>}
      <div className="story-editor-workspace">
        <aside className="story-editor-tools" aria-label="Story tools">
          <label className="story-tool-select">Template
            <select value={template} onChange={(event) => {
              const next = event.target.value;
              setTemplate(next);
              updateStory((current) => ({ ...current, slides: templateSlides(next, current.title) }));
              setSlideIndex(0);
            }}>{STORY_TEMPLATES.map((item) => <option key={item}>{item}</option>)}</select>
          </label>
          <button type="button" onClick={() => addElement("text")}>＋ Text</button>
          <button type="button" onClick={() => addElement("image")}>＋ Media</button>
          <button type="button" onClick={() => addElement("shape")}>＋ Shape</button>
          <button type="button" onClick={() => { setPickerTarget("background"); setPickerOpen(true); }}>Background image</button>
          <label className="story-tool-select">Background
            <select value={currentSlide.background.type} onChange={(event) => replaceSlide((slide) => ({
              ...slide, background: { ...slide.background, type: event.target.value as StorySlide["background"]["type"] },
            }))}>
              <option value="gradient">Gradient</option><option value="color">Solid color</option><option value="image">Image</option><option value="video">Video</option>
            </select>
          </label>
        </aside>
        <section className="story-editor-stage" aria-label="Editable Web Story canvas">
          <div className="story-canvas-frame" onPointerMove={onPointerMove} onPointerUp={() => { drag.current = null; }}>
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
          <p className="story-canvas-hint">9:16 canvas · Drag images to position; Alt-drag to adjust the crop · Use the corner handle to resize</p>
        </section>
        <aside className={`story-editor-properties${showProperties ? " open" : ""}`}>
          <button type="button" className="story-mobile-properties" onClick={() => setShowProperties(!showProperties)}>
            {showProperties ? "Hide properties" : "Show properties"}
          </button>
          {showProperties && <>
            <h2>Properties</h2>
            <label>Story description<textarea value={story.description} maxLength={300} onChange={(event) => updateStory((current) => ({ ...current, description: event.target.value }))} /></label>
            <label>Page backdrop<select value={currentSlide.backdrop ?? ""} onChange={(event) => replaceSlide((slide) => ({
              ...slide,
              backdrop: event.target.value ? event.target.value as StorySlide["backdrop"] : undefined,
            }))}>
              <option value="">None</option><option value="bottom">Black to transparent · bottom</option><option value="top">Black to transparent · top</option>
            </select></label>
            {selectedElement ? <>
              {selectedElement.type === "text" && <>
                <label>Text<textarea value={selectedElement.text ?? ""} onChange={(event) => updateElement(selectedElement.id, { text: event.target.value })} /></label>
                <label>Font size<input type="number" min="12" max="72" value={selectedElement.fontSize ?? 28} onChange={(event) => updateElement(selectedElement.id, { fontSize: Number(event.target.value) })} /></label>
                <label>Font family<select value={selectedElement.fontFamily ?? "Newsreader"} onChange={(event) => updateElement(selectedElement.id, { fontFamily: event.target.value as StoryElement["fontFamily"] })}><option>Newsreader</option><option>Arial</option><option>Georgia</option><option>sans-serif</option></select></label>
                <label>Text color<input type="color" value={selectedElement.color ?? "#ffffff"} onChange={(event) => updateElement(selectedElement.id, { color: event.target.value })} /></label>
                <label>Alignment<select value={selectedElement.align ?? "left"} onChange={(event) => updateElement(selectedElement.id, { align: event.target.value as StoryElement["align"] })}><option>left</option><option>center</option><option>right</option></select></label>
                <label>Text backdrop<select value={selectedElement.backdropGradient ?? ""} onChange={(event) => updateElement(selectedElement.id, { backdropGradient: (event.target.value || undefined) as StoryElement["backdropGradient"] })}>
                  <option value="">None</option><option value="bottom">Black to transparent · bottom</option><option value="top">Black to transparent · top</option>
                </select></label>
              </>}
              {selectedElement.type === "image" && <>
                <label>Image URL<input value={selectedElement.src ?? ""} onChange={(event) => updateElement(selectedElement.id, { src: event.target.value })} /></label>
                <label>Alt text<input value={selectedElement.alt ?? ""} onChange={(event) => updateElement(selectedElement.id, { alt: event.target.value })} /></label>
                <label>Attribution<input value={selectedElement.attribution ?? ""} onChange={(event) => updateElement(selectedElement.id, { attribution: event.target.value })} /></label>
                <label>Horizontal crop<input type="range" min="0" max="100" value={selectedElement.imagePositionX ?? 50} onChange={(event) => updateElement(selectedElement.id, { imagePositionX: Number(event.target.value) })} /></label>
                <label>Vertical crop<input type="range" min="0" max="100" value={selectedElement.imagePositionY ?? 50} onChange={(event) => updateElement(selectedElement.id, { imagePositionY: Number(event.target.value) })} /></label>
              </>}
              {selectedElement.type === "shape" && <><label>Shape<select value={selectedElement.shape ?? "rectangle"} onChange={(event) => updateElement(selectedElement.id, { shape: event.target.value as StoryElement["shape"] })}><option>rectangle</option><option>circle</option><option>line</option></select></label><label>Fill<input type="color" value={selectedElement.fill ?? "#b5122b"} onChange={(event) => updateElement(selectedElement.id, { fill: event.target.value })} /></label></>}
              <label>Animation<select value={selectedElement.animation ?? ""} onChange={(event) => updateElement(selectedElement.id, { animation: (event.target.value || undefined) as StoryElement["animation"] })}><option value="">None</option>{["fade-in", "fly-in-left", "fly-in-right", "fly-in-top", "fly-in-bottom", "drop", "twirl-in", "whoosh-in-left", "whoosh-in-right", "zoom-in", "pulse"].map((item) => <option key={item}>{item}</option>)}</select></label>
              {selectedElement.animation && <label>Animation duration (ms)<input type="number" min="100" max="5000" step="100" value={selectedElement.animationDuration ?? 500} onChange={(event) => updateElement(selectedElement.id, { animationDuration: Number(event.target.value) })} /></label>}
              <button type="button" className="cat-delete" onClick={() => {
                replaceSlide((slide) => ({ ...slide, elements: slide.elements.filter((element) => element.id !== selectedElement.id) }));
                setSelectedElementId("");
              }}>Delete element</button>
            </> : <>
              <label>Editorial desk<select value={story.deskSlug} onChange={(event) => {
                const desk = desks.find((item) => item.slug === event.target.value);
                updateStory((current) => ({ ...current, deskSlug: desk?.slug ?? "", deskId: desk?.id ?? "", subsectionId: "" }));
              }}><option value="">Choose desk</option>{desks.map((desk) => <option value={desk.slug} key={desk.slug}>{desk.name}</option>)}</select></label>
              {desks.find((desk) => desk.slug === story.deskSlug)?.children?.length ? (
                <label>Subsection<select value={story.subsectionId ?? ""} onChange={(event) => updateStory((current) => ({ ...current, subsectionId: event.target.value }))}>
                  <option value="">Entire desk</option>
                  {desks.find((desk) => desk.slug === story.deskSlug)?.children?.map((subsection) => (
                    <option key={subsection.id ?? subsection.slug} value={subsection.id ?? ""}>{subsection.name}</option>
                  ))}
                </select></label>
              ) : null}
              <label>Story URL<input value={story.slug} onChange={(event) => updateStory((current) => ({ ...current, slug: storySlug(event.target.value) }))} /></label>
              {currentSlide.background.type === "video" && <><label>Video URL<input value={currentSlide.background.src ?? ""} onChange={(event) => replaceSlide((slide) => ({ ...slide, background: { ...slide.background, src: event.target.value } }))} /></label><label>Poster URL<input value={currentSlide.background.poster ?? ""} onChange={(event) => replaceSlide((slide) => ({ ...slide, background: { ...slide.background, poster: event.target.value } }))} /></label><label>Captions VTT URL<input value={currentSlide.background.captions ?? ""} onChange={(event) => replaceSlide((slide) => ({ ...slide, background: { ...slide.background, captions: event.target.value } }))} /></label></>}
              {currentSlide.background.type === "color" && <label>Background color<input type="color" value={currentSlide.background.color ?? "#171717"} onChange={(event) => replaceSlide((slide) => ({ ...slide, background: { ...slide.background, color: event.target.value } }))} /></label>}
              {currentSlide.background.type === "gradient" && <><label>Gradient start<input type="color" value={currentSlide.background.gradientStart ?? "#171717"} onChange={(event) => replaceSlide((slide) => ({ ...slide, background: { ...slide.background, gradientStart: event.target.value } }))} /></label><label>Gradient end<input type="color" value={currentSlide.background.gradientEnd ?? "#b5122b"} onChange={(event) => replaceSlide((slide) => ({ ...slide, background: { ...slide.background, gradientEnd: event.target.value } }))} /></label></>}
              {currentSlide.background.type === "image" && <><label>Background image URL<input value={currentSlide.background.src ?? ""} onChange={(event) => replaceSlide((slide) => ({ ...slide, background: { ...slide.background, src: event.target.value } }))} /></label><label>Image alt text<input value={currentSlide.background.alt ?? ""} onChange={(event) => replaceSlide((slide) => ({ ...slide, background: { ...slide.background, alt: event.target.value } }))} /></label><label>Image attribution<input value={currentSlide.background.attribution ?? ""} onChange={(event) => replaceSlide((slide) => ({ ...slide, background: { ...slide.background, attribution: event.target.value } }))} /></label></>}
              <label>Portrait poster (3:4, min 640×853)<input value={story.posters.portrait} onChange={(event) => updateStory((current) => ({ ...current, posters: { ...current.posters, portrait: event.target.value } }))} /><button type="button" onClick={() => { setPickerTarget("portrait"); setPickerOpen(true); }}>Choose media</button></label>
              <label>Square poster (1:1, min 640×640)<input value={story.posters.square} onChange={(event) => updateStory((current) => ({ ...current, posters: { ...current.posters, square: event.target.value } }))} /><button type="button" onClick={() => { setPickerTarget("square"); setPickerOpen(true); }}>Choose media</button></label>
              <label>Landscape poster (4:3, min 853×640)<input value={story.posters.landscape} onChange={(event) => updateStory((current) => ({ ...current, posters: { ...current.posters, landscape: event.target.value } }))} /><button type="button" onClick={() => { setPickerTarget("landscape"); setPickerOpen(true); }}>Choose media</button></label>
              <label>Publisher logo (1:1, min 96×96)<input value={story.publisherLogo} onChange={(event) => updateStory((current) => ({ ...current, publisherLogo: event.target.value }))} /></label>
              <label>Slide duration (seconds)<input type="number" min="5" max="30" value={currentSlide.duration} onChange={(event) => replaceSlide((slide) => ({ ...slide, duration: Number(event.target.value) }))} /></label>
              <label>Accessibility label<input value={currentSlide.accessibility?.label ?? ""} onChange={(event) => replaceSlide((slide) => ({ ...slide, accessibility: { ...slide.accessibility, label: event.target.value } }))} /></label>
              <label>Accessibility description<textarea value={currentSlide.accessibility?.description ?? ""} onChange={(event) => replaceSlide((slide) => ({ ...slide, accessibility: { ...slide.accessibility, description: event.target.value } }))} /></label>
              {(role === "admin" || role === "editor") && <label className="story-featured-toggle"><input type="checkbox" checked={story.featured} onChange={(event) => updateStory((current) => ({ ...current, featured: event.target.checked }))} /> Featured story</label>}
            </>}
            <button type="button" className="button small" onClick={() => void validate()} disabled={busy || !recordId}>Validate AMP</button>
            {validationErrors.length > 0 && <ul className="story-validation-errors">{validationErrors.map((error, index) => <li key={`${error}-${index}`}>{error}</li>)}</ul>}
            {role === "journalist" && recordId && <button type="button" className="button primary" onClick={() => void submitForApproval()} disabled={busy}>Submit for approval</button>}
          </>}
        </aside>
      </div>
      <footer className="story-timeline">
        <div className="story-timeline-tools">
          <button type="button" className="button small" onClick={addSlide}>＋ Add slide</button>
          <button type="button" className="button small" onClick={duplicateSlide}>Duplicate slide</button>
          <button type="button" className="button small" onClick={deleteSlide} disabled={story.slides.length <= 1}>Delete slide</button>
        </div>
        <div className="story-timeline-list">
          {story.slides.map((slide, index) => (
            <button type="button" draggable key={slide.id} className={`story-timeline-slide${slideIndex === index ? " active" : ""}`}
              onClick={() => setSlideIndex(index)}
              onDragStart={(event) => event.dataTransfer.setData("text/plain", String(index))}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => { event.preventDefault(); reorderSlides(Number(event.dataTransfer.getData("text/plain")), index); }}>
              <span>{index + 1}</span><small>{slide.elements.find((element) => element.type === "text")?.text?.slice(0, 20) || "Slide"}</small>
              <span className="story-slide-mobile-order">
                <i onClick={(event) => { event.stopPropagation(); if (index > 0) reorderSlides(index, index - 1); }}>↑</i>
                <i onClick={(event) => { event.stopPropagation(); if (index < story.slides.length - 1) reorderSlides(index, index + 1); }}>↓</i>
              </span>
            </button>
          ))}
        </div>
      </footer>
      {pickerOpen && <FeatureImagePicker headline={story.title || "Web Story image"} onSelect={chooseImage} onClose={() => setPickerOpen(false)} />}
    </div>
  );
}
