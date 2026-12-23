"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

type Props = {
  src: string;
  alt: string;
  className?: string;
  loading: "eager" | "lazy";
  fetchPriority?: "high" | "low" | "auto";
  sizes: string;
  unoptimized: boolean;
};

export default function ArticleImageClient({
  src,
  alt,
  className,
  loading,
  fetchPriority,
  sizes,
  unoptimized,
}: Props) {
  const imageRef = useRef<HTMLImageElement>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = !src.trim() || failedSrc === src;
  const markFailed = () => setFailedSrc(src);

  useEffect(() => {
    const image = imageRef.current;
    if (image?.complete && image.naturalWidth === 0) setFailedSrc(src);
  }, [src]);

  const checkResolution = (image: HTMLImageElement) => {
    if (image.naturalWidth * 2 < image.clientWidth || image.naturalHeight * 2 < image.clientHeight) {
      markFailed();
    }
  };

  if (failed) {
    return (
      <span
        className={`article-image-fallback${className ? ` ${className}` : ""}`}
        role={alt ? "img" : undefined}
        aria-label={alt || undefined}
        aria-hidden={alt ? undefined : true}
      >
        <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <rect x="3.5" y="5.5" width="25" height="21" rx="2.5" />
          <circle cx="11" cy="12" r="2" />
          <path d="m5 23 7-7 5 5 3-3 7 7" />
        </svg>
      </span>
    );
  }

  return (
    <Image
      src={src}
      alt={alt}
      className={className}
      width={1200}
      height={800}
      sizes={sizes}
      quality={90}
      loading={loading}
      fetchPriority={fetchPriority}
      unoptimized={unoptimized}
      decoding="async"
      ref={imageRef}
      onLoad={(event) => checkResolution(event.currentTarget)}
      onError={markFailed}
    />
  );
}
