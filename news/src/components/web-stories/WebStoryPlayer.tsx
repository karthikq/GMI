"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AdsConfig } from "@/lib/adConfig";
import type { StorySlide } from "@/lib/webStories";
import type { StorySlideDeckItem, StoryInterstitialAdItem } from "@/lib/webStoryAds";
import StorySlideRenderer from "./StorySlideRenderer";
import StoryInterstitialAdSlide from "./StoryInterstitialAdSlide";

function isInterstitial(
  item: StorySlideDeckItem<StorySlide>,
): item is StoryInterstitialAdItem {
  return "kind" in item && item.kind === "ad";
}

function StoryContentSlide({ slide }: { slide: StorySlide }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const measure = () => setScale(Math.min(container.clientWidth / 1080, container.clientHeight / 1920));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={containerRef} className="story-reader-content">
      <StorySlideRenderer key={slide.id} slide={slide} readOnly scale={scale} />
      {slide.relatedArticle && (
        <Link
          className="story-reader-related"
          href={`/article/${encodeURIComponent(slide.relatedArticle)}`}
        >
          Read the related article <span aria-hidden="true">›</span>
        </Link>
      )}
    </div>
  );
}

export default function WebStoryPlayer({
  title,
  slug,
  deck: incomingDeck,
  adConfig,
  adMode,
  onClose,
}: {
  title: string;
  slug: string;
  deck: StorySlideDeckItem<StorySlide>[];
  adConfig: AdsConfig | null;
  adMode: "mock" | "live";
  onClose?: () => void;
}) {
  const deck = incomingDeck;
  const [activeIndex, setActiveIndex] = useState(0);
  const [progressState, setProgressState] = useState({ index: 0, value: 0 });
  const [shareStatus, setShareStatus] = useState("");
  const progress = progressState.index === activeIndex ? progressState.value : 0;
  const activeItem = deck[activeIndex];
  const activeIsAd = activeItem ? isInterstitial(activeItem) : false;

  const next = useCallback(() => {
    setActiveIndex((index) => Math.min(deck.length - 1, index + 1));
  }, [deck.length]);
  const previous = useCallback(() => {
    setActiveIndex((index) => Math.max(0, index - 1));
  }, []);

  useEffect(() => {
    if (onClose) return;
    const params = new URLSearchParams({
      slug,
      event: "view",
      source: document.referrer,
    });
    void fetch(`/api/web-stories/analytics?${params}`, {
      cache: "no-store",
      keepalive: true,
    }).then((response) => {
      if (!response.ok) console.error("[web-stories] View count could not be recorded.");
    }).catch((error: unknown) => {
      console.error("[web-stories] View count could not be recorded:", error);
    });
  }, [onClose, slug]);

  const shareStory = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        setShareStatus("Story shared");
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      setShareStatus("Story link copied");
    } catch {
      setShareStatus("Unable to share this story");
    }
  };

  useEffect(() => {
    if (!activeItem) return;
    const contentDuration =
      !isInterstitial(activeItem) && Number.isFinite(activeItem.duration)
        ? Math.min(60, Math.max(1, activeItem.duration))
        : 10;
    const durationMs = contentDuration * 1000;
    const startedAt = performance.now();
    const timer = window.setInterval(() => {
      const nextProgress = Math.min(1, (performance.now() - startedAt) / durationMs);
      setProgressState({ index: activeIndex, value: nextProgress });
      if (nextProgress === 1) {
        window.clearInterval(timer);
        if (activeIndex < deck.length - 1) setActiveIndex(activeIndex + 1);
      }
    }, 80);
    return () => window.clearInterval(timer);
  }, [activeIndex, activeItem, deck.length]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight" || event.key === " ") {
        event.preventDefault();
        next();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        previous();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [next, previous]);

  if (!activeItem) {
    return (
      <main className="story-reader-empty">
        <p>This Web Story has no slides.</p>
        <Link href="/web-stories">Browse Web Stories</Link>
      </main>
    );
  }

  return (
    <main className="story-reader" aria-label={`Web Story: ${title}`}>
      <div className="story-reader-frame" data-story-slug={slug}>
        <div className="story-reader-progress" role="group" aria-label="Story progress">
          {deck.map((item, index) => {
            const isAd = isInterstitial(item);
            const value = index < activeIndex ? 1 : index === activeIndex ? progress : 0;
            return (
              <span
                key={item.id}
                className={`story-reader-progress-segment${isAd ? " is-ad" : ""}`}
                aria-label={`${isAd ? "Advertisement" : `Slide ${index + 1}`} ${Math.round(value * 100)}%`}
                aria-current={index === activeIndex ? "step" : undefined}
              >
                <span style={{ width: `${value * 100}%` }} />
              </span>
            );
          })}
        </div>
        {onClose ? (
          <button type="button" className="story-reader-close" onClick={onClose} aria-label="Close Web Story">
            ×
          </button>
        ) : (
          <Link className="story-reader-close" href="/web-stories" aria-label="Close Web Story">
            ×
          </Link>
        )}
        {!onClose && (
          <button
            type="button"
            className="story-reader-share"
            onClick={shareStory}
            aria-label="Share Web Story"
            title="Share Web Story"
          >
            <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
              <path
                d="M12 16V3m0 0L7 8m5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        )}
        {shareStatus && (
          <div className="story-reader-share-status" role="status" aria-live="polite">
            {shareStatus}
          </div>
        )}
        <div className={`story-reader-canvas${activeIsAd ? " has-ad" : ""}`}>
          {isInterstitial(activeItem) ? (
            adConfig ? (
              <StoryInterstitialAdSlide
                item={activeItem}
                config={adConfig}
                mode={adMode}
                onNext={next}
              />
            ) : null
          ) : (
            <StoryContentSlide slide={activeItem} />
          )}
          <div className={`story-reader-navigation${activeIsAd ? " is-ad" : ""}`}>
            {activeIndex > 0 && (
              <button
                type="button"
                className="story-reader-tap-zone is-previous"
                onClick={previous}
                aria-label="Previous slide"
              />
            )}
            {activeIndex < deck.length - 1 && (
              <button
                type="button"
                className="story-reader-tap-zone is-next"
                onClick={next}
                aria-label={activeIsAd ? "Skip advertisement" : "Next slide"}
              />
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
