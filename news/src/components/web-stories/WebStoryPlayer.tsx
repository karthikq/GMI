"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import type { AdsConfig } from "@/lib/adConfig";
import type { StorySlide } from "@/lib/webStories";
import type { StorySlideDeckItem, StoryInterstitialAdItem } from "@/lib/webStoryAds";
import { resolveStoryRenderModel } from "@/lib/webStoryRendering";
import StoryInterstitialAdSlide from "./StoryInterstitialAdSlide";

function isInterstitial(
  item: StorySlideDeckItem<StorySlide>,
): item is StoryInterstitialAdItem {
  return "kind" in item && item.kind === "ad";
}

function storyBackgroundStyle(slide: StorySlide): CSSProperties {
  const background = slide.background;
  if (background.type === "gradient") {
    return {
      backgroundImage: `linear-gradient(145deg, ${background.gradientStart ?? "#171717"}, ${background.gradientEnd ?? "#303030"})`,
    };
  }
  if (background.type === "color") {
    return { backgroundColor: background.color ?? "#171717" };
  }
  if (background.type === "image" && background.src) {
    return {
      backgroundColor: background.color ?? "#171717",
      backgroundImage: `url("${background.src.replace(/["\\]/g, "")}")`,
      backgroundPosition: `${background.positionX ?? 50}% ${background.positionY ?? 50}%`,
      backgroundSize: background.fit ?? "cover",
    };
  }
  return { backgroundColor: "#171717" };
}

function StoryContentSlide({ slide }: { slide: StorySlide }) {
  const model = resolveStoryRenderModel(slide);

  return (
    <div className="story-reader-content" style={storyBackgroundStyle(slide)}>
      {model.background.type === "video" && model.background.src && (
        <video
          className="story-reader-background-video"
          src={model.background.src}
          poster={model.background.poster}
          autoPlay
          loop
          muted
          playsInline
          aria-hidden="true"
        />
      )}
      {model.background.type === "image" && model.background.alt && (
        <span className="sr-only">{model.background.alt}</span>
      )}
      {model.backdrop && <div className={`story-reader-backdrop is-${model.backdrop}`} />}
      {model.elements.map(({ source, bounds, opacity, rotation, text, image, shape }) => {
        const style: CSSProperties = {
          left: `${bounds.x}%`,
          top: `${bounds.y}%`,
          width: `${bounds.width}%`,
          height: `${bounds.height}%`,
          zIndex: 1 + source.zIndex,
          opacity,
          transform: rotation ? `rotate(${rotation}deg)` : undefined,
        };
        if (text) {
          return (
            <div
              key={source.id}
              className="story-reader-element story-reader-text"
              style={{
                ...style,
                fontFamily: text.fontStack,
                fontSize: `${text.fontSize / 1280 * 100}cqh`,
                fontWeight: text.fontWeight,
                lineHeight: text.lineHeight,
                letterSpacing: `${text.letterSpacing / 1280 * 100}cqh`,
                padding: `${text.padding / 1280 * 100}cqh`,
                color: text.color,
                textAlign: text.align,
                textShadow: text.canvasShadow,
                background:
                  text.backdropGradient === "bottom"
                    ? "linear-gradient(to top, rgba(0,0,0,.78), transparent)"
                    : text.backdropGradient === "top"
                      ? "linear-gradient(to bottom, rgba(0,0,0,.78), transparent)"
                      : undefined,
              }}
            >
              {text.value}
            </div>
          );
        }
        if (image) {
          return (
            <div
              key={source.id}
              className="story-reader-element story-reader-image"
              style={{ ...style, borderRadius: `${image.borderRadius / 1280 * 100}cqh` }}
            >
              {image.src ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={image.src}
                  alt={image.alt}
                  draggable={false}
                  style={{
                    objectFit: image.fit,
                    objectPosition: `${image.positionX}% ${image.positionY}%`,
                  }}
                />
              ) : (
                <span>{image.placeholder ? "Image unavailable" : ""}</span>
              )}
              {image.attribution && <small>{image.attribution}</small>}
            </div>
          );
        }
        if (shape) {
          return (
            <div
              key={source.id}
              className={`story-reader-element story-reader-shape is-${shape.type}`}
              style={{
                ...style,
                background: shape.fill,
                borderRadius:
                  shape.type === "circle"
                    ? "50%"
                    : shape.type === "line"
                      ? 0
                      : `${shape.borderRadius / 1280 * 100}cqh`,
              }}
            />
          );
        }
        return null;
      })}
      {slide.relatedArticle && (
        <Link
          className="story-reader-related"
          href={`/article/${encodeURIComponent(slide.relatedArticle)}`}
        >
          Read the related article <span aria-hidden="true">›</span>
        </Link>
      )}
      {model.background.attribution && (
        <span className="story-reader-attribution">{model.background.attribution}</span>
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
}: {
  title: string;
  slug: string;
  deck: StorySlideDeckItem<StorySlide>[];
  adConfig: AdsConfig | null;
  adMode: "mock" | "live";
}) {
  const deck = incomingDeck;
  const [activeIndex, setActiveIndex] = useState(0);
  const [progressState, setProgressState] = useState({ index: 0, value: 0 });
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
        <Link className="story-reader-close" href="/web-stories" aria-label="Close Web Story">
          ×
        </Link>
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
