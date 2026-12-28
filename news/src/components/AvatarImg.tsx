"use client";

import { useEffect, useRef, useState } from "react";
import { EMPTY_AVATAR } from "@/lib/avatar";
import type { AvatarStyle } from "@/lib/generateAvatarSvg";
import UserAvatar from "@/components/UserAvatar";

// Profile photo that degrades to a generic avatar when the URL fails to load.
export default function AvatarImg({
  src,
  name,
  avatarSeed,
  avatarStyle,
  size,
  className,
  alt = "Profile photo",
}: {
  src?: string;
  name?: string;
  avatarSeed?: string;
  avatarStyle?: AvatarStyle;
  size?: number;
  className?: string;
  alt?: string;
}) {
  const ref = useRef<HTMLImageElement>(null);
  const [failedSrc, setFailedSrc] = useState<string>();
  useEffect(() => {
    const img = ref.current;
    if (!avatarSeed && src && img?.complete && img.naturalWidth === 0) setFailedSrc(src);
  }, [avatarSeed, src]);
  if (avatarSeed) {
    return (
      <UserAvatar
        name={name ?? ""}
        avatarUrl={src}
        avatarSeed={avatarSeed}
        avatarStyle={avatarStyle}
        size={size}
        className={className}
      />
    );
  }
  const failed = failedSrc === src;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={ref}
      src={!src || failed ? EMPTY_AVATAR : src}
      alt={alt}
      width={160}
      height={160}
      className={className}
      onError={() => setFailedSrc(src)}
    />
  );
}
