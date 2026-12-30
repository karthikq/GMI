import { createHash } from "node:crypto";
import { AVATAR_STYLES, avatarStyleFromSeed, type AvatarStyle } from "./generateAvatarSvg";

export function createAvatarSeed(value: string) {
  return createHash("sha256").update(value.trim().toLowerCase()).digest("hex");
}

export function createRegeneratedAvatarSeed(userId: string) {
  return createHash("sha256").update(`${userId}:v${Date.now()}`).digest("hex");
}

export function getAvatarStyle(seed: string): AvatarStyle {
  return avatarStyleFromSeed(seed);
}

export function resolveAvatarDetails(
  seedValue: unknown,
  styleValue: unknown,
  identity: string,
): { avatarSeed: string; avatarStyle: AvatarStyle } {
  const avatarSeed =
    typeof seedValue === "string" && /^[a-f0-9]{64}$/i.test(seedValue)
      ? seedValue
      : createAvatarSeed(identity);
  const avatarStyle =
    typeof styleValue === "string" && AVATAR_STYLES.includes(styleValue as AvatarStyle)
      ? (styleValue as AvatarStyle)
      : getAvatarStyle(avatarSeed);
  return { avatarSeed, avatarStyle };
}