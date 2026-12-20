"use client";

import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import useCompassNavigation from "../useCompassNavigation";
import useScrollLock from "../useScrollLock";
import NewspaperIndex from "./NewspaperIndex";
import SectionProgress from "./SectionProgress";

const CLOSE_DURATION = 220;

export default function SectionNavigator() {
  const { sections, activeId, activeIndex, navigateTo } = useCompassNavigation();
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const toggleRef = useRef<HTMLButtonElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const pendingNavigationRef = useRef<string | null>(null);
  const wasOpenRef = useRef(false);
  const closingRef = useRef(false);
  const lastScrollYRef = useRef(0);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [hidden, setHidden] = useState(false);
  const unlockScroll = useScrollLock(open, rootRef);

  useEffect(() => {
    lastScrollYRef.current = window.scrollY;
    let frame = 0;
    const updateVisibility = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const currentY = window.scrollY;
        const delta = currentY - lastScrollYRef.current;
        if (Math.abs(delta) >= 4) {
          if (open || currentY < 120) setHidden(false);
          else setHidden(delta > 0);
        }
        lastScrollYRef.current = currentY;
      });
    };
    window.addEventListener("scroll", updateVisibility, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", updateVisibility);
    };
  }, [open]);

  const finishClose = useCallback(
    (sectionId?: string, restoreFocus = true) => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      closingRef.current = false;
      wasOpenRef.current = false;
      setClosing(false);
      setOpen(false);
      if (sectionId) {
        pendingNavigationRef.current = sectionId;
      } else if (restoreFocus) {
        requestAnimationFrame(() => toggleRef.current?.focus({ preventScroll: true }));
      }
    },
    [],
  );

  const closeIndex = useCallback(
    (sectionId?: string, restoreFocus = true) => {
      if (!wasOpenRef.current || closingRef.current) return;
      closingRef.current = true;
      setClosing(true);
      const reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      closeTimerRef.current = window.setTimeout(
        () => finishClose(sectionId, restoreFocus),
        reducedMotion ? 0 : CLOSE_DURATION,
      );
    },
    [finishClose],
  );

  const openIndex = useCallback(() => {
    if (!sections.length || wasOpenRef.current) return;
    wasOpenRef.current = true;
    closingRef.current = false;
    setClosing(false);
    setHidden(false);
    setOpen(true);
  }, [sections.length]);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      rootRef.current
        ?.querySelector<HTMLButtonElement>(".newspaper-index-close")
        ?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (open || !wasOpenRef.current) return;
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    wasOpenRef.current = false;
    closingRef.current = false;
    setClosing(false);
    unlockScroll();
  }, [open, unlockScroll]);

  useEffect(() => {
    if (open || !pendingNavigationRef.current) return;
    const sectionId = pendingNavigationRef.current;
    pendingNavigationRef.current = null;
    const frame = requestAnimationFrame(() => navigateTo(sectionId));
    return () => cancelAnimationFrame(frame);
  }, [navigateTo, open]);

  const lastPathnameRef = useRef(pathname);
  useEffect(() => {
    if (lastPathnameRef.current === pathname) return;
    lastPathnameRef.current = pathname;
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    closingRef.current = false;
    wasOpenRef.current = false;
    pendingNavigationRef.current = null;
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

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeIndex();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => element.getClientRects().length > 0);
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
  };

  if (!sections.length) return null;

  const progress = ((activeIndex + 1) / sections.length) * 100;
  const activeSection = sections[activeIndex];

  return (
    <div
      ref={rootRef}
      className={`section-navigator-root${open ? " is-open" : ""}${closing ? " is-closing" : ""}`}
      role={open ? "dialog" : undefined}
      aria-modal={open ? true : undefined}
      aria-labelledby={open ? "newspaper-index-heading" : undefined}
      onKeyDown={onKeyDown}
    >
      {open && (
        <button
          type="button"
          className="section-navigator-backdrop"
          aria-label="Close edition index"
          tabIndex={-1}
          onClick={() => closeIndex()}
        />
      )}
      {open && (
        <NewspaperIndex
          sections={sections}
          activeId={activeId}
          onSelect={(id) => closeIndex(id, false)}
          onClose={() => closeIndex()}
        />
      )}
      <nav
        className={`section-navigator${!open && hidden ? " is-hidden" : ""}`}
        aria-label="Homepage section index"
      >
        <button
          ref={toggleRef}
          type="button"
          className="section-navigator-current"
          aria-label={`Open section index. Current section ${String(activeIndex + 1).padStart(2, "0")} of ${String(sections.length).padStart(2, "0")}: ${activeSection?.label}`}
          aria-expanded={open}
          aria-controls="newspaper-index"
          onClick={open ? () => closeIndex() : openIndex}
        >
          <svg className="section-navigator-icon" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M5 5h10M5 9h10M5 13h7" />
          </svg>
          <span key={activeSection?.id} className="section-navigator-number" aria-hidden="true">
            {String(activeIndex + 1).padStart(2, "0")}
          </span>
        </button>
        <SectionProgress progress={progress} />
      </nav>
    </div>
  );
}
