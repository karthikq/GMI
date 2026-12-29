"use client";

import { useState } from "react";
import Image from "next/image";
import type { AvatarStyle } from "@/lib/generateAvatarSvg";
import {
  AVATAR_STYLES,
  avatarStyleFromSeed,
  getAvatarPalette,
  hsl,
  monogram,
} from "@/lib/generateAvatarSvg";
import "./UserAvatar.css";

function GeneratedAvatar({
  seed,
  style,
  name,
  size,
}: {
  seed: string;
  style: AvatarStyle;
  name: string;
  size: number;
}) {
  const safeSeed = seed || "default";
  const resolvedStyle = AVATAR_STYLES.includes(style) ? style : avatarStyleFromSeed(safeSeed);
  const palette = getAvatarPalette(safeSeed);
  const initial = monogram(name);
  const textColor = palette.bytes[5] > 127 ? "#ffffff" : "#111827";

  let artwork: React.ReactNode = null;
  if (resolvedStyle === "identicon") {
    const cells: React.ReactNode[] = [];
    for (let row = 0; row < 5; row += 1) {
      for (let column = 0; column < 3; column += 1) {
        if (palette.bytes[row * 3 + column] % 2 === 0) continue;
        for (const col of [column, 4 - column]) {
          cells.push(
            <rect key={`${row}-${col}`} x={10 + col * 22} y={10 + row * 22} width={18} height={18} rx={5} fill={hsl(palette.accent, 72, 58)} opacity={0.92} />,
          );
        }
      }
    }
    artwork = (
      <>
        <rect width="128" height="128" rx="64" fill={hsl(palette.hue, 24, 16)} />
        {cells}
      </>
    );
  } else if (resolvedStyle === "bauhaus") {
    const rects = palette.bytes.slice(0, 6);
    artwork = (
      <>
        <rect width="128" height="128" rx="64" fill={hsl((palette.hue + 290) % 360, 48, 24)} />
        <circle cx={18 + rects[0] % 30} cy={28 + rects[1] % 24} r={28 + rects[2] % 14} fill={hsl(palette.hue, 70, 58)} opacity={0.9} />
        <circle cx={92 + rects[3] % 18} cy={86 + rects[4] % 20} r={24 + rects[5] % 12} fill={hsl(palette.accent, 72, 52)} opacity={0.88} />
        <rect x="18" y="70" width="92" height="22" rx="11" fill={hsl(palette.secondary, 60, 68)} transform="rotate(-18 64 81)" opacity={0.82} />
        <path d="M64 12a52 52 0 0 1 52 52H64z" fill={hsl(palette.accent, 72, 52)} opacity={0.78} />
        <circle cx="64" cy="64" r="15" fill={hsl(palette.hue, 70, 58)} opacity={0.95} />
      </>
    );
  } else if (resolvedStyle === "spirograph") {
    const count = 10 + palette.bytes[6] % 5;
    artwork = (
      <>
        <rect width="128" height="128" rx="64" fill={palette.background} />
        {Array.from({ length: count }, (_, index) => (
          <ellipse
            key={index}
            cx="64"
            cy="64"
            rx={34 + palette.bytes[index] % 12}
            ry={15 + palette.bytes[(index + 7) % 32] % 10}
            fill="none"
            stroke={index % 2 ? hsl(palette.accent, 82, 68) : hsl(palette.secondary, 76, 64)}
            strokeWidth="2"
            opacity={0.58}
            transform={`rotate(${index * (360 / count)} 64 64)`}
          />
        ))}
      </>
    );
  } else if (resolvedStyle === "waveform") {
    artwork = (
      <>
        <rect width="128" height="128" rx="64" fill={palette.background} />
        {Array.from({ length: 11 }, (_, index) => {
          const height = 18 + palette.bytes[index] % 58;
          return (
            <rect
              key={index}
              x={11 + index * 10}
              y={(128 - height) / 2}
              width="6"
              height={height}
              rx="3"
              fill={index % 2 ? hsl(palette.accent, 82, 64) : hsl(palette.secondary, 76, 68)}
              opacity={0.92}
            />
          );
        })}
      </>
    );
  } else {
    artwork = (
      <>
        <defs>
          <filter id="avatar-grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed={palette.bytes[12] % 20} />
            <feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 .08 0" />
          </filter>
        </defs>
        <rect width="128" height="128" rx="64" fill={hsl(palette.hue, 55, 24)} />
        <circle cx={36 + palette.bytes[8] % 18} cy={38 + palette.bytes[9] % 18} r="58" fill={hsl(palette.accent, 78, 62)} opacity={0.44} />
        <circle cx={100 - palette.bytes[10] % 18} cy={92 - palette.bytes[11] % 18} r="64" fill={hsl(palette.secondary, 72, 58)} opacity={0.38} />
        <path d="M-12 86C20 35 48 116 140 42V140H-12Z" fill={hsl(palette.hue + 20, 72, 52)} opacity={0.48} />
        <rect width="128" height="128" rx="64" filter="url(#avatar-grain)" opacity={0.7} />
      </>
    );
  }

  return (
    <svg
      className="user-avatar__svg"
      width={size}
      height={size}
      viewBox="0 0 128 128"
      role="img"
      aria-label={`${initial} generated avatar`}
    >
      {artwork}
      {resolvedStyle === "aurora" && (
        <text x="64" y="70" textAnchor="middle" dominantBaseline="middle" fill={textColor} fontFamily="Arial, Helvetica, sans-serif" fontSize="26" fontWeight="800">
          {initial}
        </text>
      )}
    </svg>
  );
}

export default function UserAvatar({
  name,
  avatarUrl,
  avatarSeed,
  avatarStyle = "aurora",
  size = 40,
  className = "",
}: {
  name: string;
  avatarUrl?: string | null;
  avatarSeed?: string;
  avatarStyle?: AvatarStyle;
  size?: number;
  className?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string>();
  const classes = `user-avatar${className ? ` ${className}` : ""}`;
  const seed = avatarSeed || "no-seed";
  const style = avatarStyle || avatarStyleFromSeed(seed);

  if (avatarUrl && failedUrl !== avatarUrl) {
    return (
      <span className={classes} style={{ width: size, height: size }}>
        <Image
          src={avatarUrl}
          alt={name ? `${name} profile photo` : ""}
          width={size}
          height={size}
          unoptimized
          onError={() => setFailedUrl(avatarUrl)}
        />
      </span>
    );
  }

  return (
    <span className={classes} style={{ width: size, height: size }} aria-hidden={!name}>
      <GeneratedAvatar seed={seed} style={style} name={name} size={size} />
    </span>
  );
}