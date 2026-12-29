"use client";

import { useMemo, useState } from "react";
import StoryReader from "./StoryReader";
import type { Story, StorySlide } from "./types";
import styles from "./StoryEditor.module.css";

type Tool = "Templates" | "Media" | "Text" | "Shapes" | "Layers" | "Timing";

const initialSlides: StorySlide[] = [
  { id: "morning-1", type: "content", duration: 5, headline: "Morning in Varanasi", subheadline: "At first light, the ghats begin to stir.", image: "https://images.unsplash.com/photo-1561361513-2d000a50f0dc?auto=format&fit=crop&w=900&q=85" },
  { id: "chai-1", type: "content", duration: 7, headline: "The Morning Chai Revolution", subheadline: "India’s small tea stalls are redefining the first cup.", image: "https://images.unsplash.com/photo-1544787219-7f47ccb76574?auto=format&fit=crop&w=900&q=85" },
];

const initialStory: Story = {
  id: "gmi-editor",
  slug: "morning-edition",
  title: "Morning in Varanasi",
  category: "Culture",
  desk: "Culture",
  age: "Just now",
  coverImage: initialSlides[0].image!,
  isPaid: false,
  slides: initialSlides,
};

const toolLabels: Tool[] = ["Templates", "Media", "Text", "Shapes", "Layers", "Timing"];

export default function StoryEditor() {
  const [story, setStory] = useState<Story>(initialStory);
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [tool, setTool] = useState<Tool>("Templates");
  const [font, setFont] = useState<"Newsreader" | "Archivo">("Newsreader");
  const [align, setAlign] = useState<"left" | "center" | "right">("left");
  const [color, setColor] = useState("#FAF9F6");
  const [preview, setPreview] = useState(false);
  const [published, setPublished] = useState(false);
  const activeSlide = story.slides[activeSlideIndex] ?? story.slides[0];
  const storyboard = useMemo(() => story.slides.flatMap((slide, index) => [
    slide,
    ...(!story.isPaid && (index + 1) % 5 === 0 && index !== story.slides.length - 1
      ? [{ id: `${slide.id}-ad`, type: "ad" as const, duration: 5, adLabel: "Advertisement" }]
      : []),
  ]), [story]);

  const updateActive = (changes: Partial<StorySlide>) => {
    setStory((current) => ({
      ...current,
      slides: current.slides.map((slide, index) => index === activeSlideIndex ? { ...slide, ...changes } : slide),
    }));
  };

  const addSlide = () => {
    const slide: StorySlide = {
      id: `slide-${Date.now()}`,
      type: "content",
      duration: 5,
      headline: "Festival of Lights",
      subheadline: "Add a new moment to the morning edition.",
      image: "https://images.unsplash.com/photo-1605649487212-47bdab064df7?auto=format&fit=crop&w=900&q=85",
    };
    setStory((current) => ({ ...current, slides: [...current.slides, slide] }));
    setActiveSlideIndex(story.slides.length);
  };

  const moveSlide = (from: number, offset: number) => {
    const to = from + offset;
    if (to < 0 || to >= story.slides.length) return;
    setStory((current) => {
      const slides = [...current.slides];
      [slides[from], slides[to]] = [slides[to], slides[from]];
      return { ...current, slides };
    });
    setActiveSlideIndex(to);
  };

  return (
    <section className={styles.editor} aria-label="Web Story editor">
      <header className={styles.topBar}>
        <div className={styles.brand}><span>GMI</span><strong>Stories</strong></div>
        <input className={styles.title} value={story.title} aria-label="Story title"
          onChange={(event) => setStory((current) => ({ ...current, title: event.target.value }))} />
        <span className={styles.saved}><i /> Draft Saved</span>
        <button type="button" className={styles.previewButton} onClick={() => setPreview(true)}>Preview</button>
        <button type="button" className={styles.publishButton} onClick={() => setPublished(true)}>
          {published ? "Published" : "Publish"}
        </button>
      </header>

      <nav className={styles.toolRail} aria-label="Editor tools">
        {toolLabels.map((item) => (
          <button key={item} type="button" className={tool === item ? styles.activeTool : ""}
            aria-pressed={tool === item} onClick={() => setTool(item)}>
            <span>{item === "Templates" ? "▦" : item === "Media" ? "▧" : item === "Text" ? "T" : item === "Shapes" ? "◇" : item === "Layers" ? "☷" : "◷"}</span>
            <small>{item}</small>
          </button>
        ))}
      </nav>

      <aside className={styles.drawer} aria-label={`${tool} panel`}>
        <h2>{tool}</h2>
        {tool === "Templates" && <div className={styles.templateGrid}>
          {["Morning", "Breaking", "Festival", "Market"].map((name, index) => (
            <button key={name} type="button" onClick={() => updateActive({
              headline: index === 1 ? "Breaking Now" : index === 2 ? "Festival of Lights" : index === 3 ? "Market Pulse" : "Morning in Varanasi",
            })}>
              <span style={{ background: index % 2 ? "#1A1A1A" : "#B51032" }} />
              <small>{name}</small>
            </button>
          ))}
        </div>}
        {tool === "Media" && <>
          <label className={styles.dropzone}>Drop image or browse<input type="file" accept="image/*" onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) updateActive({ image: URL.createObjectURL(file) });
          }} /></label>
          <div className={styles.mediaGrid}>
            {story.slides.filter((slide) => slide.image).map((slide) => (
              <button key={slide.id} type="button" onClick={() => updateActive({ image: slide.image })}
                aria-label="Use story image">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={slide.image} alt="" />
              </button>
            ))}
          </div>
        </>}
        {tool === "Text" && <button type="button" className={styles.actionButton} onClick={() => updateActive({ headline: "Add a headline", subheadline: "Add a supporting detail." })}>Add text box</button>}
        {tool === "Shapes" && <button type="button" className={styles.actionButton} onClick={() => updateActive({ headline: activeSlide.headline })}>Add accent shape</button>}
        {tool === "Layers" && <p className={styles.helper}>Headline · Subheadline · Background</p>}
        {tool === "Timing" && <p className={styles.helper}>Adjust duration in the inspector.</p>}
      </aside>

      <main className={styles.stage}>
        <div className={styles.canvasWrap}>
          <div className={styles.canvas} style={{ backgroundImage: `url("${activeSlide.image || story.coverImage}")` }}>
            <div className={styles.safeZone} />
            <div className={styles.overlay} style={{ color, textAlign: align, fontFamily: font }}>
              <h1 contentEditable suppressContentEditableWarning onBlur={(event) => updateActive({ headline: event.currentTarget.textContent || "" })}>{activeSlide.headline}</h1>
              <p contentEditable suppressContentEditableWarning onBlur={(event) => updateActive({ subheadline: event.currentTarget.textContent || "" })}>{activeSlide.subheadline}</p>
            </div>
          </div>
        </div>
      </main>

      <aside className={styles.inspector}>
        <h2>Format</h2>
        <label>Typography<select value={font} onChange={(event) => setFont(event.target.value as "Newsreader" | "Archivo")}>
          <option>Newsreader</option><option>Archivo</option>
        </select></label>
        <fieldset className={styles.fieldset}><legend>Alignment</legend><div className={styles.alignButtons}>
          {(["left", "center", "right"] as const).map((value) => <button key={value} type="button"
            className={align === value ? styles.selected : ""} onClick={() => setAlign(value)}>{value === "left" ? "≡" : value === "center" ? "≣" : "≡"}</button>)}
        </div></fieldset>
        <fieldset className={styles.fieldset}><legend>Text color</legend><div className={styles.swatches}>
          {["#B51032", "#1A1A1A", "#FAF9F6"].map((swatch) => <button key={swatch} type="button"
            style={{ background: swatch }} className={color === swatch ? styles.selectedSwatch : ""} onClick={() => setColor(swatch)} aria-label={`Use ${swatch}`} />)}
          <input type="color" value={color} onChange={(event) => setColor(event.target.value)} aria-label="Custom text color" />
        </div></fieldset>
        <label>Slide duration <strong>{activeSlide.duration}s</strong><input type="range" min="3" max="15" value={activeSlide.duration}
          onChange={(event) => updateActive({ duration: Number(event.target.value) })} /></label>
        <label>Swipe-up URL<input type="url" value={activeSlide.swipeUpUrl || ""} placeholder="/article/morning-varanasi"
          onChange={(event) => updateActive({ swipeUpUrl: event.target.value })} /></label>
      </aside>

      <footer className={styles.storyboard}>
        <div className={styles.storyboardLabel}><strong>Storyboard</strong><span>{story.slides.length} slides</span></div>
        <div className={styles.slideRail}>
          {storyboard.map((slide, index) => slide.type === "ad" ? (
            <div key={slide.id} className={styles.adCard}><span>Ad Break</span><small>5s</small></div>
          ) : (
            <div key={slide.id} className={`${styles.slideCard} ${story.slides[activeSlideIndex]?.id === slide.id ? styles.activeSlide : ""}`}>
              <button type="button" className={styles.slidePreview} onClick={() => setActiveSlideIndex(story.slides.findIndex((item) => item.id === slide.id))}
                aria-label={`Edit slide ${index + 1}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={slide.image || story.coverImage} alt="" />
                <span>{index + 1}</span>
              </button>
              <small>{slide.duration}s</small>
              <div className={styles.moveButtons}>
                <button type="button" onClick={() => moveSlide(index, -1)} aria-label="Move slide left">‹</button>
                <button type="button" onClick={() => moveSlide(index, 1)} aria-label="Move slide right">›</button>
              </div>
            </div>
          ))}
          <button type="button" className={styles.addSlide} onClick={addSlide}>＋<small>Add Slide</small></button>
        </div>
      </footer>
      {preview && <StoryReader story={story} onClose={() => setPreview(false)} />}
    </section>
  );
}
