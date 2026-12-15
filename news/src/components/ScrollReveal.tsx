"use client";

import {
  useEffect,
  useRef,
  type CSSProperties,
  type ElementType,
  type ReactNode,
  type RefObject,
} from "react";

type RevealType = "fade-in" | "fade-up";

type ObserverProps = {
  enabled?: boolean;
  threshold?: number;
};

function useRevealObserver(
  ref: RefObject<HTMLElement | null>,
  { enabled = true, threshold = 0.15 }: ObserverProps,
) {
  useEffect(() => {
    const element = ref.current;
    if (
      !enabled ||
      !element ||
      !("IntersectionObserver" in window) ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const target = getComputedStyle(element).display === "contents"
      ? element.firstElementChild
      : element;
    if (!target) return;

    element.dataset.revealState = "pending";
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          element.dataset.revealState = "visible";
          observer.unobserve(target);
        }
      },
      { threshold },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [enabled, ref, threshold]);
}

type RevealProps = ObserverProps & {
  as?: ElementType;
  children: ReactNode;
  className?: string;
  dataAuthor?: string;
  dataDescription?: string;
  dataReadingTime?: string;
  duration?: number;
  id?: string;
  style?: CSSProperties;
  type?: RevealType;
};

export function ScrollReveal({
  as: Component = "div",
  children,
  className,
  dataAuthor,
  dataDescription,
  dataReadingTime,
  duration = 600,
  enabled = true,
  id,
  style,
  threshold,
  type = "fade-up",
}: RevealProps) {
  const ref = useRef<HTMLElement | null>(null);
  useRevealObserver(ref, { enabled, threshold });

  return (
    <Component
      ref={ref}
      className={["scroll-reveal", className].filter(Boolean).join(" ")}
      data-author={dataAuthor}
      data-description={dataDescription}
      data-reading-time={dataReadingTime}
      data-reveal-type={type}
      id={id}
      style={{ ...style, "--reveal-duration": `${duration}ms` } as CSSProperties}
    >
      {children}
    </Component>
  );
}

type StaggerProps = ObserverProps & {
  as?: ElementType;
  ariaBusy?: boolean;
  children: ReactNode;
  className?: string;
  duration?: number;
  id?: string;
  style?: CSSProperties;
};

export function StaggerContainer({
  as: Component = "div",
  ariaBusy,
  children,
  className,
  duration = 600,
  enabled = true,
  id,
  style,
  threshold,
}: StaggerProps) {
  const ref = useRef<HTMLElement | null>(null);
  useRevealObserver(ref, { enabled, threshold });

  return (
    <Component
      ref={ref}
      aria-busy={ariaBusy}
      className={["stagger-container", className].filter(Boolean).join(" ")}
      id={id}
      style={{
        ...style,
        "--reveal-duration": `${duration}ms`,
      } as CSSProperties}
    >
      {children}
    </Component>
  );
}

type StaggerItemProps = {
  as?: ElementType;
  children: ReactNode;
  className?: string;
  delay?: number;
  id?: string;
  index: number;
  style?: CSSProperties;
};

export function StaggerItem({
  as: Component = "div",
  children,
  className,
  delay = 80,
  id,
  index,
  style,
}: StaggerItemProps) {
  return (
    <Component
      className={className}
      data-stagger-item=""
      id={id}
      style={{
        ...style,
        "--stagger-item-delay": `${index * delay}ms`,
      } as CSSProperties}
    >
      {children}
    </Component>
  );
}
