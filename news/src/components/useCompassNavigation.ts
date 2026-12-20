"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type CompassSection = {
  id: string;
  label: string;
  order: number;
};

export default function useCompassNavigation() {
  const [sections, setSections] = useState<CompassSection[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const sectionsRef = useRef(sections);
  const activeIdRef = useRef(activeId);
  const navigationTargetRef = useRef<string | null>(null);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    const home = document.querySelector<HTMLElement>(".home");
    if (!home) return;

    let frame = 0;
    const refresh = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const byId = new Map<string, CompassSection & { domIndex: number }>();
        home
          .querySelectorAll<HTMLElement>("[data-news-compass-section]")
          .forEach((element, domIndex) => {
            const markedAncestor =
              element.parentElement?.closest<HTMLElement>("[data-news-compass-section]");
            if (markedAncestor && markedAncestor.getClientRects().length > 0) return;
            const style = getComputedStyle(element);
            const id = element.id;
            const label = element.dataset.newsCompassLabel?.trim();
            if (
              !id ||
              !label ||
              style.display === "none" ||
              style.visibility === "hidden" ||
              element.getClientRects().length === 0 ||
              byId.has(id)
            ) {
              return;
            }
            const configuredOrder = Number(element.dataset.newsCompassOrder);
            byId.set(id, {
              id,
              label,
              order: Number.isFinite(configuredOrder) ? configuredOrder : domIndex,
              domIndex,
            });
          });

        const next = [...byId.values()]
          .sort((a, b) => a.order - b.order || a.domIndex - b.domIndex)
          .map(({ id, label, order }) => ({ id, label, order }));
        const current = sectionsRef.current;
        if (
          current.length !== next.length ||
          current.some(
            (section, index) =>
              section.id !== next[index]?.id ||
              section.label !== next[index]?.label ||
              section.order !== next[index]?.order,
          )
        ) {
          sectionsRef.current = next;
          setSections(next);
          if (!next.some((section) => section.id === activeIdRef.current)) {
            setActiveId(next[0]?.id ?? null);
          }
        }
      });
    };

    refresh();
    const mutationObserver = new MutationObserver(refresh);
    mutationObserver.observe(home, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: [
        "class",
        "id",
        "data-news-compass-section",
        "data-news-compass-label",
        "data-news-compass-order",
      ],
    });
    window.addEventListener("resize", refresh);
    return () => {
      cancelAnimationFrame(frame);
      mutationObserver.disconnect();
      window.removeEventListener("resize", refresh);
    };
  }, []);

  const updateActive = useCallback(() => {
    const currentSections = sectionsRef.current;
    if (!currentSections.length) {
      setActiveId((current) => (current === null ? current : null));
      return;
    }

    const header = document.querySelector<HTMLElement>(".nav");
    const threshold = (header?.getBoundingClientRect().bottom ?? 0) + 16;
    const navigationTarget = navigationTargetRef.current;
    if (navigationTarget) {
      if (document.getElementById(navigationTarget)) {
        setActiveId((current) => (current === navigationTarget ? current : navigationTarget));
        return;
      }
      navigationTargetRef.current = null;
    }

    const visible = currentSections
      .map((section) => ({
        section,
        rect: document.getElementById(section.id)?.getBoundingClientRect(),
      }))
      .filter(
        (entry): entry is { section: CompassSection; rect: DOMRect } =>
          Boolean(entry.rect && entry.rect.bottom > threshold),
      );
    const passed = visible.filter(({ rect }) => rect.top <= threshold);
    const active =
      passed[passed.length - 1]?.section ??
      visible[0]?.section ??
      currentSections[currentSections.length - 1];
    if (active) {
      setActiveId((current) => (current === active.id ? current : active.id));
    }
  }, []);

  useEffect(() => {
    if (!sections.length) return;
    let frame = 0;
    const scheduleUpdate = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(updateActive);
    };
    const releaseNavigationTarget = () => {
      if (!navigationTargetRef.current) return;
      navigationTargetRef.current = null;
      scheduleUpdate();
    };
    const releaseOnNavigationKey = (event: KeyboardEvent) => {
      if (
        event.key === "ArrowDown" ||
        event.key === "ArrowUp" ||
        event.key === "PageDown" ||
        event.key === "PageUp" ||
        event.key === "Home" ||
        event.key === "End"
      ) {
        releaseNavigationTarget();
      }
    };
    const header = document.querySelector<HTMLElement>(".nav");
    const headerHeight = header?.getBoundingClientRect().height ?? 0;
    const observer =
      "IntersectionObserver" in window
        ? new IntersectionObserver(scheduleUpdate, {
            rootMargin: `-${Math.ceil(headerHeight)}px 0px -60% 0px`,
            threshold: [0, 0.1, 0.5, 1],
          })
        : null;
    sections.forEach(({ id }) => {
      const element = document.getElementById(id);
      if (element) observer?.observe(element);
    });
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    window.addEventListener("wheel", releaseNavigationTarget, { passive: true });
    window.addEventListener("touchstart", releaseNavigationTarget, { passive: true });
    window.addEventListener("keydown", releaseOnNavigationKey);
    scheduleUpdate();
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      window.removeEventListener("wheel", releaseNavigationTarget);
      window.removeEventListener("touchstart", releaseNavigationTarget);
      window.removeEventListener("keydown", releaseOnNavigationKey);
    };
  }, [sections, updateActive]);

  const navigateTo = useCallback((id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    const header = document.querySelector<HTMLElement>(".nav");
    const headerHeight = header?.getBoundingClientRect().height ?? 0;
    const top = Math.max(
      0,
      target.getBoundingClientRect().top + window.scrollY - headerHeight - 16,
    );
    navigationTargetRef.current = id;
    if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
    window.scrollTo({
      top,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
    setActiveId(id);
  }, []);

  const activeIndex = Math.max(
    0,
    sections.findIndex((section) => section.id === activeId),
  );

  return { sections, activeId, activeIndex, navigateTo };
}
