// Raw embed snippets (X blockquotes, Instagram, TikTok, any provider's embed
// code) travel through the editor as base64 in a data-embed-html attribute so
// quotes and angle brackets never corrupt the stored story HTML.

export const ALLOWED_EMBED_HOSTNAMES = [
  "www.youtube-nocookie.com",
  "www.youtube.com",
  "youtube.com",
  "player.vimeo.com",
  "platform.twitter.com",
  "www.instagram.com",
  "www.tiktok.com",
  "www.facebook.com",
  "open.spotify.com",
  "w.soundcloud.com",
] as const;
const allowedEmbedHosts = new Set<string>(ALLOWED_EMBED_HOSTNAMES);

export function safeEmbedUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      !allowedEmbedHosts.has(url.hostname.toLowerCase())
    ) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function encodeEmbedHtml(html: string): string {
  const bytes = new TextEncoder().encode(html);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function decodeEmbedHtml(encoded: string): string {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}
