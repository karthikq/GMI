"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Story, StorySlide } from "./types";
import styles from "./StoryReader.module.css";

type ReaderProps = { story: Story; onClose: () => void; isPaid?: boolean };

function makeSlides(story: Story, isPaid: boolean): StorySlide[] {
  if (isPaid) return story.slides;
  const slides: StorySlide[] = [];
  story.slides.forEach((slide, index) => {
    slides.push(slide);
    if ((index + 1) % 5 === 0 && index !== story.slides.length - 1) {
      slides.push({ id: `${slide.id}-ad`, type: "ad", duration: 5, adLabel: "Advertisement" });
    }
  });
  return slides;
}

export default function StoryReader({ story, onClose, isPaid = story.isPaid ?? false }: ReaderProps) {
  const slides = useMemo(() => makeSlides(story, isPaid), [story, isPaid]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const [bookmarked, setBookmarked] = useState(false);
  const [shared, setShared] = useState(false);
  const pointerStart = useRef<{ x: number; y: number } | null>(null);
  const frameRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);
  const lastFrameRef = useRef<number | null>(null);
  const activeSlide = slides[activeIndex] ?? slides[0];

  const goTo = useCallback((index: number) => {
    setActiveIndex(Math.max(0, Math.min(slides.length - 1, index)));
    elapsedRef.current = 0;
    setProgress(0);
  }, [slides.length]);

  useEffect(() => {
    const duration = Math.max(3, activeSlide.duration || 5) * 1000;
    lastFrameRef.current = null;
    const tick = (now: number) => {
      if (lastFrameRef.current === null) lastFrameRef.current = now;
      const delta = now - lastFrameRef.current;
      lastFrameRef.current = now;
      if (!paused) {
        elapsedRef.current += delta;
        const next = Math.min(100, (elapsedRef.current / duration) * 100);
        setProgress(next);
        if (next >= 100) {
          if (activeIndex < slides.length - 1) goTo(activeIndex + 1);
          else onClose();
          return;
        }
      }
      frameRef.current = requestAnimationFrame(tick);
    };
    frameRef.current = requestAnimationFrame(tick);
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    };
  }, [activeIndex, activeSlide.duration, slides.length, paused, goTo, onClose]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowLeft") goTo(activeIndex - 1);
      if (event.key === "ArrowRight") goTo(activeIndex + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeIndex, goTo, onClose]);

  const share = async () => {
    try {
      await navigator.share?.({ title: story.title, url: window.location.href });
      setShared(true);
    } catch {
      setShared(false);
    }
  };

  const onPointerDown = (event: React.PointerEvent) => {
    pointerStart.current = { x: event.clientX, y: event.clientY };
    setPaused(true);
  };
  const onPointerUp = (event: React.PointerEvent) => {
    const start = pointerStart.current;
    pointerStart.current = null;
    setPaused(false);
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dy) > 70 && dy < 0) {
      window.location.assign(activeSlide.swipeUpUrl || `/article/${story.slug}`);
      return;
    }
    if (Math.abs(dy) > 70 && dy > 0) {
      onClose();
      return;
    }
    if (Math.abs(dx) < 28) {
      const frame = event.currentTarget as HTMLElement;
      const left = event.clientX < frame.getBoundingClientRect().left + frame.offsetWidth * .3;
      goTo(activeIndex + (left ? -1 : 1));
    }
  };

  if (!activeSlide) return null;
  return (
    <div className={styles.reader} role="dialog" aria-modal="true" aria-label={story.title}>
      <div className={styles.frame} onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
        <div className={styles.previousZone} aria-hidden="true" />
        <div className={styles.nextZone} aria-hidden="true" />
        <div className={styles.progress} aria-label={`Slide ${activeIndex + 1} of ${slides.length}`}>
          {slides.map((slide, index) => (
            <span key={slide.id} className={styles.progressTrack}>
              <i style={{ "--progress": `${index < activeIndex ? 100 : index === activeIndex ? progress : 0}%` } as React.CSSProperties} />
            </span>
          ))}
        </div>
        {activeSlide.type === "ad" ? (
          <div className={styles.adSlide}>
            <span className={styles.adLabel}>{activeSlide.adLabel || "Advertisement"}</span>
            <div className={styles.adPlaceholder}>AdSense / sponsored story</div>
            <button type="button" onClick={() => goTo(activeIndex + 1)}>Skip · {Math.max(1, Math.ceil((100 - progress) * activeSlide.duration / 100))}s</button>
          </div>
        ) : (
          <>
            {activeSlide.video ? (
              // eslint-disable-next-line jsx-a11y/media-has-caption
              <video className={styles.media} src={activeSlide.video} poster={activeSlide.image} muted={muted} autoPlay loop playsInline />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img className={styles.media} src={activeSlide.image || story.coverImage} alt="" />
            )}
            <div className={styles.scrim} />
            <header className={styles.header}>
              <div className={styles.brand}><span>GMI</span><small>{story.title} · {story.age}</small></div>
              <div className={styles.headerActions}>
                <button type="button" onClick={() => setMuted((value) => !value)} aria-label={muted ? "Unmute" : "Mute"}>{muted ? "♪×" : "♪"}</button>
                <button type="button" onClick={share} aria-label="Share">↗</button>
                <button type="button" onClick={onClose} aria-label="Close">×</button>
              </div>
            </header>
            <div className={styles.copy}>
              <h1>{activeSlide.headline || story.title}</h1>
              {activeSlide.subheadline && <p>{activeSlide.subheadline}</p>}
            </div>
            <footer className={styles.actions}>
              <a href={activeSlide.swipeUpUrl || `/article/${story.slug}`}>Swipe up to read full story</a>
              <button type="button" onClick={() => setBookmarked((value) => !value)} aria-label="Bookmark" aria-pressed={bookmarked}>{bookmarked ? "★" : "☆"}</button>
              <button type="button" onClick={share} aria-label="Share">↗</button>
              <button type="button" aria-label="React">♡</button>
            </footer>
            {shared && <span className={styles.toast}>Story link ready</span>}
          </>
        )}
      </div>
    </div>
  );
}
