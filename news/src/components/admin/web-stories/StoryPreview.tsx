"use client";

import TemplateRenderer from "./TemplateRenderer";
import type { StorySlide } from "@/lib/webStories";

export default function StoryPreview({ slide, label }: { slide: StorySlide; label?: string }) {
  return (
    <div className="story-preview-frame" aria-label={label ?? "Story slide preview"}>
      <TemplateRenderer slide={slide} />
    </div>
  );
}
