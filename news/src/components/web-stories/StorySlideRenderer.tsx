"use client";

import { useLayoutEffect, useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import type { StorySlide } from "@/lib/webStories";
import {
  STORY_CANVAS_HEIGHT,
  STORY_CANVAS_WIDTH,
  resolveStoryRenderModel,
} from "@/lib/webStoryRendering";

export type StorySlideRendererProps = {
  slide: StorySlide;
  readOnly?: boolean;
  selectedElementId?: string;
  onElementPointerDown?: (event: ReactPointerEvent<HTMLDivElement>, elementId: string) => void;
  onElementClick?: (elementId: string) => void;
  onResizePointerDown?: (event: ReactPointerEvent<HTMLButtonElement>, elementId: string) => void;
  className?: string;
  scale?: number;
  onTextOverflowChange?: (overflowingIds: string[]) => void;
};

export default function StorySlideRenderer({
  slide,
  readOnly = false,
  selectedElementId = "",
  onElementPointerDown,
  onElementClick,
  onResizePointerDown,
  className = "",
  scale = 1,
  onTextOverflowChange,
}: StorySlideRendererProps) {
  const model = resolveStoryRenderModel(slide);
  const elementRefs = useRef(new Map<string, HTMLDivElement>());
  useLayoutEffect(() => {
    if (!onTextOverflowChange) return;
    const measure = () => {
      const overflowing: string[] = [];
      elementRefs.current.forEach((element, id) => {
        if (element.scrollHeight > element.clientHeight + 1 || element.scrollWidth > element.clientWidth + 1) {
          overflowing.push(id);
        }
      });
      onTextOverflowChange(overflowing);
    };
    measure();
    const observer = new ResizeObserver(measure);
    elementRefs.current.forEach((element) => observer.observe(element));
    document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, [slide, onTextOverflowChange]);
  const background = model.background;
  const backgroundStyle: CSSProperties = background.type === "gradient"
    ? { backgroundImage: `linear-gradient(145deg, ${background.gradientStart}, ${background.gradientEnd})` }
    : background.type === "color"
      ? { backgroundColor: background.color || "#171717" }
      : {
          backgroundColor: background.color || "#171717",
          ...(background.src
            ? {
                backgroundImage: `url("${background.src.replace(/["\\]/g, "")}")`,
                backgroundPosition: `${background.positionX ?? 50}% ${background.positionY ?? 50}%`,
                backgroundSize: background.fit ?? "cover",
              }
            : {}),
        };

  return (
    <div
      className={`story-slide-renderer ${className}`.trim()}
      style={{
        ...backgroundStyle,
        width: STORY_CANVAS_WIDTH,
        height: STORY_CANVAS_HEIGHT,
        transform: `scale(${scale})`,
        transformOrigin: "0 0",
      }}
      aria-label={readOnly ? undefined : "Editable story slide"}
    >
      {background.type === "video" && background.src && (
        // eslint-disable-next-line jsx-a11y/media-has-caption
        <video
          className="story-slide-renderer-background-video"
          src={background.src}
          poster={background.poster}
          autoPlay
          loop
          muted
          playsInline
          aria-hidden="true"
          style={{
            objectFit: background.fit ?? "cover",
            objectPosition: `${background.positionX ?? 50}% ${background.positionY ?? 50}%`,
          }}
        />
      )}
      {model.backdrop && (
        <div
          className={`story-slide-renderer-backdrop is-${model.backdrop}`}
          style={{
            background: model.backdrop === "bottom"
              ? "linear-gradient(to top, rgba(0,0,0,.68), transparent)"
              : "linear-gradient(to bottom, rgba(0,0,0,.68), transparent)",
          }}
        />
      )}
      {model.elements.map((renderElement) => {
        const { source, bounds, text, image, shape } = renderElement;
        const style: CSSProperties = {
          left: `${bounds.x / 100 * STORY_CANVAS_WIDTH}px`,
          top: `${bounds.y / 100 * STORY_CANVAS_HEIGHT}px`,
          width: `${bounds.width / 100 * STORY_CANVAS_WIDTH}px`,
          height: `${bounds.height / 100 * STORY_CANVAS_HEIGHT}px`,
          zIndex: renderElement.zIndex,
          opacity: renderElement.opacity,
          transform: renderElement.rotation ? `rotate(${renderElement.rotation}deg)` : undefined,
        };
        const animationStyle = source.animation
          ? ({
              "--story-animation-delay": `${source.animationDelay ?? 0}ms`,
              "--story-animation-duration": `${source.animationDuration ?? 500}ms`,
              "--story-element-rotation": `${renderElement.rotation ?? 0}deg`,
              "--story-element-opacity": `${renderElement.opacity}`,
            } as CSSProperties)
          : {};
        let content: React.ReactNode = null;
        if (text) {
          Object.assign(style, {
            fontFamily: text.fontStack,
            fontSize: `${text.canvasFontSize}px`,
            fontWeight: text.fontWeight,
            lineHeight: text.lineHeight,
            letterSpacing: `${text.canvasLetterSpacing}px`,
            padding: `${text.canvasPadding}px`,
            color: text.color,
            textAlign: text.align,
            textShadow: text.canvasShadow,
            background: text.backdropGradient === "bottom"
              ? "linear-gradient(to top,rgba(0,0,0,.78),transparent)"
              : text.backdropGradient === "top"
                ? "linear-gradient(to bottom,rgba(0,0,0,.78),transparent)"
                : undefined,
          });
          content = text.value;
        } else if (image) {
          Object.assign(style, { borderRadius: `${image.canvasBorderRadius}px` });
          content = image.src
            ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  className="story-slide-renderer-image"
                  src={image.src}
                  alt={image.alt}
                  draggable={false}
                  style={{
                    objectFit: image.fit,
                    objectPosition: `${image.positionX}% ${image.positionY}%`,
                  }}
                />
              )
            : image.placeholder
              ? <span className="story-slide-renderer-image-placeholder">Choose image</span>
              : null;
        } else if (shape) {
          Object.assign(style, {
            background: shape.borderWidth > 0 ? shape.borderColor : "transparent",
            borderRadius: shape.type === "circle" || shape.type === "ellipse"
              ? "50%"
              : shape.type === "line"
                ? 0
                : `${shape.canvasBorderRadius}px`,
            clipPath: shape.clipPath,
          });
          content = (
            <div
              aria-hidden="true"
              style={{
                position: "absolute",
                inset: `${shape.canvasBorderWidth}px`,
                background: shape.fill,
                opacity: shape.fillOpacity,
                borderRadius: shape.type === "circle" || shape.type === "ellipse"
                  ? "50%"
                  : shape.type === "line"
                    ? 0
                    : `${Math.max(0, shape.canvasBorderRadius - shape.canvasBorderWidth)}px`,
                clipPath: shape.clipPath,
                pointerEvents: "none",
              }}
            />
          );
        }

        return (
          <div
            key={source.id}
            ref={(element) => {
              if (element) elementRefs.current.set(source.id, element);
              else elementRefs.current.delete(source.id);
            }}
            className={[
              "story-slide-renderer-element",
              `is-${source.type}`,
              source.animation ? `story-animation-${source.animation}` : "",
              !readOnly && selectedElementId === source.id ? "is-selected" : "",
            ].filter(Boolean).join(" ")}
            style={{ ...style, ...animationStyle }}
            onPointerDown={readOnly || !onElementPointerDown
              ? undefined
              : (event) => {
                  if (event.target !== event.currentTarget && source.type !== "image") return;
                  onElementPointerDown(event, source.id);
                }}
            onClick={readOnly || !onElementClick ? undefined : () => onElementClick(source.id)}
          >
            {content}
            {image?.attribution && <span className="story-slide-renderer-credit">{image.attribution}</span>}
            {!readOnly && selectedElementId === source.id && onResizePointerDown && (
              <button
                type="button"
                className="story-slide-renderer-resize"
                aria-label="Resize element"
                onPointerDown={(event) => onResizePointerDown(event, source.id)}
              />
            )}
          </div>
        );
      })}
      {background.attribution && (
        <span className="story-slide-renderer-credit is-background">{background.attribution}</span>
      )}
    </div>
  );
}
