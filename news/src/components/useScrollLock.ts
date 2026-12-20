"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";

type InlineStyle = {
  element: HTMLElement;
  property: string;
  value: string;
  priority: string;
};

export default function useScrollLock(
  locked: boolean,
  activeElementRef: RefObject<HTMLElement | null>,
) {
  const releaseRef = useRef<(() => void) | null>(null);

  const unlock = useCallback(() => {
    releaseRef.current?.();
  }, []);

  useEffect(() => {
    if (!locked) return;

    const body = document.body;
    const root = document.documentElement;
    const scrollY = window.scrollY;
    const styles: InlineStyle[] = [];
    const inertStates: Array<{ element: HTMLElement; inert: boolean }> = [];
    let active = true;

    const saveStyle = (element: HTMLElement, property: string) => {
      styles.push({
        element,
        property,
        value: element.style.getPropertyValue(property),
        priority: element.style.getPropertyPriority(property),
      });
    };

    [
      "position",
      "top",
      "left",
      "right",
      "width",
      "overflow",
      "padding-right",
    ].forEach((property) => saveStyle(body, property));
    ["overflow", "overscroll-behavior", "scroll-behavior"].forEach((property) =>
      saveStyle(root, property),
    );

    const scrollbarWidth = Math.max(0, window.innerWidth - root.clientWidth);
    const bodyPadding = Number.parseFloat(getComputedStyle(body).paddingRight) || 0;
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "auto";
    body.style.overflow = "hidden";
    if (scrollbarWidth) body.style.paddingRight = `${bodyPadding + scrollbarWidth}px`;
    root.style.overflow = "hidden";
    root.style.overscrollBehavior = "none";
    root.style.scrollBehavior = "auto";

    let branch = activeElementRef.current;
    while (branch && branch !== body) {
      const parent = branch.parentElement;
      if (!parent) break;
      for (const sibling of Array.from(parent.children)) {
        if (sibling === branch || !(sibling instanceof HTMLElement)) continue;
        inertStates.push({ element: sibling, inert: sibling.inert });
        sibling.inert = true;
      }
      branch = parent;
    }

    const restore = () => {
      if (!active) return;
      active = false;
      inertStates.forEach(({ element, inert }) => {
        element.inert = inert;
      });
      const restoreStyle = ({ element, property, value, priority }: InlineStyle) => {
        if (value) element.style.setProperty(property, value, priority);
        else element.style.removeProperty(property);
      };
      styles
        .filter(({ element, property }) => element !== root || property !== "scroll-behavior")
        .forEach(restoreStyle);
      root.style.scrollBehavior = "auto";
      window.scrollTo(0, scrollY);
      const scrollBehavior = styles.find(
        ({ element, property }) => element === root && property === "scroll-behavior",
      );
      if (scrollBehavior) restoreStyle(scrollBehavior);
      if (releaseRef.current === restore) releaseRef.current = null;
    };

    releaseRef.current = restore;
    return restore;
  }, [activeElementRef, locked]);

  return unlock;
}
