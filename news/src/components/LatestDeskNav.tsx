"use client";

import Link from "next/link";
import { useRef, useState, type MouseEvent, type PointerEvent } from "react";
import type { Section } from "@/lib/api";

type LatestDeskNavProps = {
  sections: Pick<Section, "slug" | "name">[];
  desk?: string;
};

type DragState = {
  pointerId: number;
  startX: number;
  startScrollLeft: number;
  dragging: boolean;
};

export default function LatestDeskNav({ sections, desk }: LatestDeskNavProps) {
  const navRef = useRef<HTMLElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);
  const [isDragging, setIsDragging] = useState(false);

  const handlePointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "mouse" || event.button !== 0 || !navRef.current) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startScrollLeft: navRef.current.scrollLeft,
      dragging: false,
    };
  };

  const handlePointerMove = (event: PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    const nav = navRef.current;
    if (!drag || !nav || drag.pointerId !== event.pointerId) return;

    const distance = event.clientX - drag.startX;
    if (!drag.dragging) {
      if (Math.abs(distance) < 5) return;
      drag.dragging = true;
      suppressClickRef.current = true;
      setIsDragging(true);
      nav.setPointerCapture(event.pointerId);
    }

    event.preventDefault();
    nav.scrollLeft = drag.startScrollLeft - distance;
  };

  const finishDrag = (event: PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    if (drag.dragging) {
      if (navRef.current?.hasPointerCapture(event.pointerId)) {
        navRef.current.releasePointerCapture(event.pointerId);
      }
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    }
    dragRef.current = null;
    setIsDragging(false);
  };

  const handlePointerLeave = () => {
    if (dragRef.current && !dragRef.current.dragging) {
      dragRef.current = null;
    }
  };

  const handleClickCapture = (event: MouseEvent<HTMLElement>) => {
    if (!suppressClickRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    suppressClickRef.current = false;
  };

  return (
    <nav
      ref={navRef}
      className={`latest-desk-nav${isDragging ? " is-dragging" : ""}`}
      aria-label="Filter latest stories by desk"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onPointerLeave={handlePointerLeave}
      onClickCapture={handleClickCapture}
    >
      <Link href="/latest" className={!desk ? "active" : ""} aria-current={!desk ? "page" : undefined}>
        All desks
      </Link>
      {sections.map((section) => (
        <Link
          key={section.slug}
          href={`/latest?desk=${encodeURIComponent(section.slug)}`}
          className={desk === section.slug ? "active" : ""}
          aria-current={desk === section.slug ? "page" : undefined}
        >
          {section.name}
        </Link>
      ))}
    </nav>
  );
}
