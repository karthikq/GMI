import { createHash } from "node:crypto";
import { avatarStyleFromSeed, type AvatarStyle } from "./generateAvatarSvg";

export function createAvatarSeed(value: string) {
  return createHash("sha256").update(value.trim().toLowerCase()).digest("hex");
}

export function createRegeneratedAvatarSeed(userId: string) {
  return createHash("sha256").update(`${userId}:v${Date.now()}`).digest("hex");
}

export function getAvatarStyle(seed: string): AvatarStyle {
  return avatarStyleFromSeed(seed);
}