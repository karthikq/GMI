export const AVATAR_STYLES = ["aurora", "identicon", "bauhaus", "spirograph", "waveform"] as const;
export type AvatarStyle = (typeof AVATAR_STYLES)[number];

export function seedBytes(seed: string, count = 32): number[] {
  let hash = 2166136261;
  const bytes: number[] = [];
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  let state = hash >>> 0;
  for (let index = 0; index < count; index += 1) {
    state = (Math.imul(state ^ (state >>> 16), 2246822507) + 3266489909) >>> 0;
    bytes.push(state & 255);
  }
  return bytes;
}

export function avatarStyleFromSeed(seed: string): AvatarStyle {
  const first = parseInt(seed.slice(0, 2), 16);
  return AVATAR_STYLES[Number.isFinite(first) ? first % AVATAR_STYLES.length : 0];
}

export function monogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words.length > 1
    ? `${words[0][0] ?? ""}${words[1][0] ?? ""}`.toUpperCase()
    : (words[0]?.slice(0, 2) ?? "?").toUpperCase();
}

export function hsl(hue: number, saturation: number, lightness: number) {
  return `hsl(${((hue % 360) + 360) % 360} ${saturation}% ${lightness}%)`;
}

export function getAvatarPalette(seed: string) {
  const bytes = seedBytes(seed);
  const hue = bytes[0] * 360 / 255;
  const accent = (hue + 42 + bytes[1] % 48) % 360;
  const secondary = (hue + 150 + bytes[2] % 55) % 360;
  return {
    bytes,
    hue,
    accent,
    secondary,
    background: hsl(hue, 38 + bytes[3] % 20, 18 + bytes[4] % 12),
    foreground: hsl(accent, 76, 62),
  };
}

export function generateAvatarSvg({
  seed,
  style,
  name,
  size = 128,
}: {
  seed: string;
  style: AvatarStyle;
  name: string;
  size?: number;
}) {
  const safeSeed = seed || "default";
  const resolvedStyle = AVATAR_STYLES.includes(style) ? style : avatarStyleFromSeed(safeSeed);
  const palette = getAvatarPalette(safeSeed);
  const initial = monogram(name);
  const viewSize = 128;
  const textHueLight = palette.bytes[5] > 127;
  const textColor = textHueLight ? "#ffffff" : "#111827";

  let artwork = "";
  if (resolvedStyle === "identicon") {
    const cells: string[] = [];
    const background = hsl(palette.hue, 24, 16);
    const foreground = hsl(palette.accent, 72, 58);
    for (let row = 0; row < 5; row += 1) {
      for (let column = 0; column < 3; column += 1) {
        if (palette.bytes[row * 3 + column] % 2 === 0) continue;
        for (const col of [column, 4 - column]) {
          cells.push(`<rect x="${10 + col * 22}" y="${10 + row * 22}" width="18" height="18" rx="5" fill="${foreground}" opacity=".92"/>`);
        }
      }
    }
    artwork = `<rect width="128" height="128" rx="64" fill="${background}"/>${cells.join("")}`;
  } else if (resolvedStyle === "bauhaus") {
    const colors = [
      hsl(palette.hue, 70, 58),
      hsl(palette.accent, 72, 52),
      hsl(palette.secondary, 60, 68),
      hsl((palette.hue + 290) % 360, 48, 24),
    ];
    const rects = palette.bytes.slice(0, 6);
    artwork = [
      `<rect width="128" height="128" rx="64" fill="${colors[3]}"/>`,
      `<circle cx="${18 + rects[0] % 30}" cy="${28 + rects[1] % 24}" r="${28 + rects[2] % 14}" fill="${colors[0]}" opacity=".9"/>`,
      `<circle cx="${92 + rects[3] % 18}" cy="${86 + rects[4] % 20}" r="${24 + rects[5] % 12}" fill="${colors[1]}" opacity=".88"/>`,
      `<rect x="18" y="70" width="92" height="22" rx="11" fill="${colors[2]}" transform="rotate(-18 64 81)" opacity=".82"/>`,
      `<path d="M64 12a52 52 0 0 1 52 52H64z" fill="${colors[1]}" opacity=".78"/>`,
      `<circle cx="64" cy="64" r="15" fill="${colors[0]}" opacity=".95"/>`,
    ].join("");
  } else if (resolvedStyle === "spirograph") {
    const ellipses = Array.from({ length: 10 + palette.bytes[6] % 5 }, (_, index) => {
      const angle = index * (360 / (10 + palette.bytes[6] % 5));
      return `<ellipse cx="64" cy="64" rx="${34 + palette.bytes[index] % 12}" ry="${15 + palette.bytes[(index + 7) % 32] % 10}" fill="none" stroke="${index % 2 ? hsl(palette.accent, 82, 68) : hsl(palette.secondary, 76, 64)}" stroke-width="2" opacity=".58" transform="rotate(${angle} 64 64)"/>`;
    }).join("");
    artwork = `<rect width="128" height="128" rx="64" fill="${palette.background}"/>${ellipses}`;
  } else if (resolvedStyle === "waveform") {
    const bars = Array.from({ length: 11 }, (_, index) => {
      const height = 18 + palette.bytes[index] % 58;
      const y = (viewSize - height) / 2;
      return `<rect x="${11 + index * 10}" y="${y}" width="6" height="${height}" rx="3" fill="${index % 2 ? hsl(palette.accent, 82, 64) : hsl(palette.secondary, 76, 68)}" opacity=".92"/>`;
    }).join("");
    artwork = `<rect width="128" height="128" rx="64" fill="${palette.background}"/>${bars}`;
  } else {
    artwork = [
      `<rect width="128" height="128" rx="64" fill="${hsl(palette.hue, 55, 24)}"/>`,
      `<circle cx="${36 + palette.bytes[8] % 18}" cy="${38 + palette.bytes[9] % 18}" r="58" fill="${hsl(palette.accent, 78, 62)}" opacity=".44"/>`,
      `<circle cx="${100 - palette.bytes[10] % 18}" cy="${92 - palette.bytes[11] % 18}" r="64" fill="${hsl(palette.secondary, 72, 58)}" opacity=".38"/>`,
      `<path d="M-12 86C20 35 48 116 140 42V140H-12Z" fill="${hsl(palette.hue + 20, 72, 52)}" opacity=".48"/>`,
      `<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed="${palette.bytes[12] % 20}"/><feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 .08 0"/></filter>`,
      `<rect width="128" height="128" rx="64" filter="url(#grain)" opacity=".7"/>`,
    ].join("");
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${viewSize} ${viewSize}" role="img" aria-label="${initial} generated avatar">${artwork}<text x="64" y="70" text-anchor="middle" dominant-baseline="middle" fill="${textColor}" font-family="Arial, Helvetica, sans-serif" font-size="26" font-weight="800">${initial}</text></svg>`;
}