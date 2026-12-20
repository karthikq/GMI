"use client";

import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import CompassDial from "./CompassDial";
import OrbitalSectionLabels from "./OrbitalSectionLabels";
import useCompassNavigation from "./useCompassNavigation";
import useScrollLock from "./useScrollLock";

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  startAngle: number;
  startRotation: number;
  lastRotation: number;
  lastTime: number;
  velocity: number;
  moved: boolean;
  vertical: boolean;
};

const CLOSE_DURATION = 420;
const modulo = (value: number, total: number) => ((value % total) + total) % total;

function nearestRotation(current: number, targetIndex: number, total: number) {
  return targetIndex + Math.round((current - targetIndex) / total) * total;
}

function normalizedAngleDifference(angle: number, origin: number) {
  let difference = angle - origin;
  while (difference > Math.PI) difference -= Math.PI * 2;
  while (difference < -Math.PI) difference += Math.PI * 2;
  return difference;
}

export default function NewsCompass() {
  const { sections, activeId, activeIndex, navigateTo } = useCompassNavigation();
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const rotationRef = useRef(0);
  const closeTimerRef = useRef<number | null>(null);
  const openRef = useRef(false);
  const closingRef = useRef(false);
  const wasDraggedRef = useRef(false);
  const keyboardMoveRef = useRef(false);
  const wheelDeltaRef = useRef(0);
  const lastPathnameRef = useRef(pathname);
  const [rotation, setRotation] = useState(0);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const unlockScroll = useScrollLock(open, rootRef);

  const updateRotation = useCallback((next: number) => {
    rotationRef.current = next;
    setRotation(next);
  }, []);

  useEffect(() => {
    const updateViewport = () =>
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    updateViewport();
    window.addEventListener("resize", updateViewport);
    return () => window.removeEventListener("resize", updateViewport);
  }, []);

  useEffect(() => {
    if (open || !sections.length) return;
    updateRotation(nearestRotation(rotationRef.current, activeIndex, sections.length));
  }, [activeId, activeIndex, open, sections.length, updateRotation]);

  useEffect(() => {
    if (!open || closing) return;
    const frame = requestAnimationFrame(() => {
      rootRef.current
        ?.querySelector<HTMLButtonElement>('.news-compass-label[aria-current="location"]')
        ?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [closing, open]);

  useEffect(() => {
    if (!open || !keyboardMoveRef.current) return;
    keyboardMoveRef.current = false;
    rootRef.current
      ?.querySelector<HTMLButtonElement>('.news-compass-label[aria-current="location"]')
      ?.focus({ preventScroll: true });
  }, [open, rotation]);

  const finishClose = useCallback(
    (navigateId?: string) => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      closingRef.current = false;
      openRef.current = false;
      setClosing(false);
      setOpen(false);
      unlockScroll();
      if (navigateId) {
        requestAnimationFrame(() => navigateTo(navigateId));
      } else {
        requestAnimationFrame(() => buttonRef.current?.focus({ preventScroll: true }));
      }
    },
    [navigateTo, unlockScroll],
  );

  const closeCompass = useCallback(
    (navigateId?: string) => {
      if (!openRef.current || closingRef.current) return;
      closingRef.current = true;
      setClosing(true);
      const reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      closeTimerRef.current = window.setTimeout(
        () => finishClose(navigateId),
        reducedMotion ? 0 : CLOSE_DURATION,
      );
    },
    [finishClose],
  );

  const toggleCompass = useCallback(() => {
    if (openRef.current) {
      closeCompass();
      return;
    }
    if (!sections.length) return;
    openRef.current = true;
    closingRef.current = false;
    setClosing(false);
    updateRotation(nearestRotation(rotationRef.current, activeIndex, sections.length));
    setOpen(true);
  }, [activeIndex, closeCompass, sections.length, updateRotation]);

  const selectSection = useCallback(
    (id: string, offset: number, event: ReactMouseEvent<HTMLButtonElement>) => {
      if (wasDraggedRef.current) {
        event.preventDefault();
        return;
      }
      updateRotation(Math.round(rotationRef.current) + offset);
      closeCompass(id);
    },
    [closeCompass, updateRotation],
  );

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0 || !openRef.current || sections.length < 2) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      const rect =
        buttonRef.current?.getBoundingClientRect() ??
        event.currentTarget.getBoundingClientRect();
      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startAngle: Math.atan2(
          event.clientY - (rect.top + rect.height / 2),
          event.clientX - (rect.left + rect.width / 2),
        ),
        startRotation: rotationRef.current,
        lastRotation: rotationRef.current,
        lastTime: performance.now(),
        velocity: 0,
        moved: false,
        vertical: false,
      };
    },
    [sections.length],
  );

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      const deltaX = event.clientX - drag.startX;
      const deltaY = event.clientY - drag.startY;
      if (!drag.moved && Math.hypot(deltaX, deltaY) < 6) return;
      drag.moved = true;
      setDragging(true);
      wasDraggedRef.current = true;
      drag.vertical ||= Math.abs(deltaY) > Math.abs(deltaX) * 1.15;

      let next: number;
      if (drag.vertical) {
        next = drag.startRotation - deltaY / 46;
      } else {
        const rect =
          buttonRef.current?.getBoundingClientRect() ??
          event.currentTarget.getBoundingClientRect();
        const angle = Math.atan2(
          event.clientY - (rect.top + rect.height / 2),
          event.clientX - (rect.left + rect.width / 2),
        );
        next =
          drag.startRotation -
          normalizedAngleDifference(angle, drag.startAngle) /
            ((Math.PI * 2) / sections.length);
      }

      const now = performance.now();
      const elapsed = Math.max(1, now - drag.lastTime);
      drag.velocity = (next - drag.lastRotation) / elapsed;
      drag.lastRotation = next;
      drag.lastTime = now;
      updateRotation(next);
    },
    [sections.length, updateRotation],
  );

  const finishPointer = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      dragRef.current = null;
      setDragging(false);
      if (drag.moved) {
        const distance = rotationRef.current - drag.startRotation;
        const shortFlick = Math.abs(distance) < 0.5 && Math.abs(drag.velocity) > 0.012;
        const destination = shortFlick
          ? Math.round(drag.startRotation) + Math.sign(drag.velocity)
          : Math.round(rotationRef.current);
        updateRotation(destination);
        window.setTimeout(() => {
          wasDraggedRef.current = false;
        }, 0);
      }
    },
    [updateRotation],
  );

  const onDialClick = useCallback(
    (event: ReactMouseEvent<HTMLButtonElement>) => {
      if (wasDraggedRef.current) {
        event.preventDefault();
        return;
      }
      toggleCompass();
    },
    [toggleCompass],
  );

  useEffect(() => {
    if (!open) return;
    const root = rootRef.current;
    if (!root) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (closingRef.current || sections.length < 2) return;
      wheelDeltaRef.current += event.deltaY;
      const steps = Math.trunc(wheelDeltaRef.current / 45);
      if (steps) {
        wheelDeltaRef.current -= steps * 45;
        updateRotation(rotationRef.current + steps);
      }
    };
    root.addEventListener("wheel", onWheel, { passive: false });
    return () => root.removeEventListener("wheel", onWheel);
  }, [open, sections.length, updateRotation]);

  useEffect(() => {
    if (lastPathnameRef.current === pathname) return;
    lastPathnameRef.current = pathname;
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    closingRef.current = false;
    openRef.current = false;
    setClosing(false);
    setOpen(false);
    unlockScroll();
  }, [pathname, unlockScroll]);

  useEffect(
    () => () => {
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
      unlockScroll();
    },
    [unlockScroll],
  );

  const onDialogKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!openRef.current) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeCompass();
      return;
    }
    if (!sections.length) return;
    if (
      event.key === "ArrowDown" ||
      event.key === "ArrowRight" ||
      event.key === "ArrowUp" ||
      event.key === "ArrowLeft"
    ) {
      event.preventDefault();
      keyboardMoveRef.current = true;
      updateRotation(
        rotationRef.current +
          (event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : -1),
      );
      return;
    }
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      keyboardMoveRef.current = true;
      const index = event.key === "Home" ? 0 : sections.length - 1;
      updateRotation(nearestRotation(rotationRef.current, index, sections.length));
      return;
    }
    if (event.key === "Tab") {
      const focusable = Array.from(
        event.currentTarget.querySelectorAll<HTMLElement>(
          ".news-compass-button, .news-compass-label",
        ),
      ).filter((element) => !element.hasAttribute("disabled"));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  if (!sections.length) return null;

  const selectedIndex = modulo(Math.round(rotation), sections.length);
  const radius = Math.max(
    92,
    Math.min(
      viewport.width <= 640 ? 142 : 216,
      viewport.width * 0.35 || 216,
      viewport.height * 0.34 || 216,
    ),
  );
  const style = {
    "--compass-radius": `${radius}px`,
    "--compass-diameter": `${radius * 2}px`,
    "--compass-inner-radius": `${radius * 0.72}px`,
    "--compass-inner-diameter": `${radius * 1.44}px`,
  } as CSSProperties;

  return (
    <div
      ref={rootRef}
      className={`news-compass-root${open ? " is-open" : ""}${closing ? " is-closing" : ""}${dragging ? " is-dragging" : ""}`}
      style={style}
      onKeyDown={onDialogKeyDown}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) closeCompass();
      }}
    >
      {open && (
        <button
          type="button"
          className="news-compass-backdrop"
          aria-label="Close News Compass"
          tabIndex={-1}
          onPointerDown={() => closeCompass()}
        />
      )}
      <div
        id="news-compass-dialog"
        className="news-compass-orbit"
        role={open ? "dialog" : undefined}
        aria-modal={open ? true : undefined}
        aria-label={open ? "News Compass navigation" : undefined}
      >
        {open && (
          <OrbitalSectionLabels
            sections={sections}
            selectedIndex={selectedIndex}
            radius={radius}
            onSelect={selectSection}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={finishPointer}
            onPointerCancel={finishPointer}
          />
        )}
        <CompassDial
          buttonRef={buttonRef}
          expanded={open}
          angle={(rotation * 360) / sections.length}
          onClick={onDialClick}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={finishPointer}
          onPointerCancel={finishPointer}
        />
      </div>
    </div>
  );
}
