"use client";

import { memo } from "react";
import { resolveStoryRenderModel } from "@/lib/webStoryRendering";
import type { StorySlide } from "@/lib/webStories";

export const TemplateRenderer = memo(function TemplateRenderer({ slide }: { slide: StorySlide }) {
  const model = resolveStoryRenderModel(slide);
  const background = model.background;
  return (
    <div
      className="story-slide-thumbnail"
      style={{
        background: background.type === "gradient"
          ? `linear-gradient(145deg,${background.gradientStart},${background.gradientEnd})`
          : background.type === "color" ? background.color : "#171717",
        ...(((background.type === "image" && background.src) ||
          (background.type === "video" && background.poster))
          ? {
              backgroundImage: `url("${(background.type === "image" ? background.src : background.poster)!.replace(/["\\]/g, "")}")`,
              backgroundSize: background.fit ?? "cover",
              backgroundPosition: `${background.positionX ?? 50}% ${background.positionY ?? 50}%`,
            }
          : {}),
      }}
      aria-hidden="true"
    >
      {model.elements.map((renderElement) => {
        const { source: element, bounds, text, image, shape } = renderElement;
        return (
          <div
            key={element.id}
            className={`story-slide-thumbnail-element ${element.type}`}
            style={{
              left: `${bounds.x}%`,
              top: `${bounds.y}%`,
              width: `${bounds.width}%`,
              height: `${bounds.height}%`,
              zIndex: renderElement.zIndex,
              opacity: renderElement.opacity,
              transform: renderElement.rotation ? `rotate(${renderElement.rotation}deg)` : undefined,
              ...(text ? {
                color: text.color,
                fontFamily: text.fontStack,
                fontSize: `${text.canvasFontSize / 10.8}cqw`,
                fontWeight: text.fontWeight,
                textAlign: text.align,
                lineHeight: text.lineHeight,
                letterSpacing: `${text.ampLetterSpacingEm}em`,
                padding: `${text.ampPaddingEm}em`,
                textShadow: text.canvasShadow,
                ...(text.backdropGradient ? {
                  background: text.backdropGradient === "bottom"
                    ? "linear-gradient(to top,rgba(0,0,0,.78),transparent)"
                    : "linear-gradient(to bottom,rgba(0,0,0,.78),transparent)",
                } : {}),
              } : {}),
              ...(shape ? {
                background: shape.borderWidth > 0 ? shape.borderColor : "transparent",
                borderRadius: shape.type === "circle" || shape.type === "ellipse"
                  ? "50%"
                  : shape.type === "line" ? 0 : `${shape.canvasBorderRadius / 10.8}cqw`,
                clipPath: shape.clipPath,
              } : {}),
              ...(image && (image.src || image.placeholder)
                ? {
                    ...(image.src ? { backgroundImage: `url("${image.src.replace(/["\\]/g, "")}")` } : {}),
                    backgroundColor: image.placeholder ? "#585858" : undefined,
                    backgroundSize: image.fit,
                    backgroundPosition: `${image.positionX}% ${image.positionY}%`,
                    borderRadius: `${image.canvasBorderRadius / 10.8}cqw`,
                    ...(image.placeholder ? { border: "1px dashed rgba(255,255,255,.8)" } : {}),
                  }
                : {}),
            }}
          >
            {shape ? (
              <div
                aria-hidden="true"
                style={{
                  position: "absolute",
                  inset: `${shape.canvasBorderWidth / 10.8}cqw`,
                  background: shape.fill,
                  opacity: shape.fillOpacity,
                  borderRadius: shape.type === "circle" || shape.type === "ellipse"
                    ? "50%"
                    : shape.type === "line" ? 0 : `${Math.max(0, shape.canvasBorderRadius - shape.canvasBorderWidth) / 10.8}cqw`,
                  clipPath: shape.clipPath,
                }}
              />
            ) : text?.value ?? (image?.placeholder ? "Add image" : null)}
          </div>
        );
      })}
    </div>
  );
});

export default TemplateRenderer;
