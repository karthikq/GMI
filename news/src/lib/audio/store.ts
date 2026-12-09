// Audio object storage. Cloudinary is the configured store (its "video"
// resource type accepts mp3); without credentials the bytes stay in Mongo —
// fine for development, and the manifest/stream endpoints behave the same
// either way. Storage URLs are never handed to the client: playback goes
// through the token-checked stream route.
import { v2 as cloudinary } from "cloudinary";
import { collections } from "../db";
import type { ArticleAudioDoc } from "../db";

const FOLDER = "gmi/audio";

function cloudinaryReady(): boolean {
  const raw = process.env.CLOUNDINARY_ENV_VARIABLE ?? "";
  if (raw.includes("cloudinary://")) {
    // cloudinary.config() takes explicit keys — it only parses a URL from
    // process.env.CLOUDINARY_URL itself, so extract the credentials here.
    try {
      const url = new URL(raw.slice(raw.indexOf("cloudinary://")));
      cloudinary.config({
        cloud_name: url.hostname,
        api_key: decodeURIComponent(url.username),
        api_secret: decodeURIComponent(url.password),
        secure: true,
      });
      return true;
    } catch {
      // Malformed env URL — fall through to the explicit-keys check.
    }
  }
  const { CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, CLOUDINARY_CLOUD_NAME } = process.env;
  if (CLOUDINARY_API_KEY && CLOUDINARY_API_SECRET && CLOUDINARY_CLOUD_NAME) {
    cloudinary.config({
      cloud_name: CLOUDINARY_CLOUD_NAME,
      api_key: CLOUDINARY_API_KEY,
      api_secret: CLOUDINARY_API_SECRET,
      secure: true,
    });
    return true;
  }
  return false;
}

export type StoredAudio =
  | { storage: "cloudinary"; publicId: string; url: string }
  | { storage: "mongo" };

export async function storeAudio(
  audio: Buffer,
  publicId: string,
  doc: ArticleAudioDoc,
): Promise<StoredAudio | { error: string }> {
  if (cloudinaryReady()) {
    try {
      // resource_type "video" is Cloudinary's bucket for audio files.
      const result = await cloudinary.uploader.upload(
        `data:audio/mpeg;base64,${audio.toString("base64")}`,
        { resource_type: "video", folder: FOLDER, public_id: publicId, overwrite: true },
      );
      // An older upload under another public id is cleaned up so storage
      // doesn't accumulate stale narrations.
      if (doc.publicId && doc.publicId !== `${FOLDER}/${publicId}`) {
        cloudinary.uploader.destroy(doc.publicId, { resource_type: "video" }).catch(() => {});
      }
      return { storage: "cloudinary", publicId: result.public_id, url: result.secure_url };
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Audio upload failed." };
    }
  }
  // No object store configured — keep the bytes on the doc itself.
  await collections.articleAudio.updateOne(
    { slug: doc.slug },
    { $set: { bytes: audio } },
  );
  return { storage: "mongo" };
}

// Streams the stored bytes for the token-checked route. Cloudinary URLs are
// fetched server-side so the storage URL stays private.
export async function fetchAudioBytes(
  doc: ArticleAudioDoc,
): Promise<{ bytes: Buffer; contentType: string } | { error: string }> {
  if (doc.storage === "mongo") {
    const bytes = doc.bytes as { buffer?: ArrayBuffer } | Buffer | undefined;
    const buf = Buffer.isBuffer(bytes)
      ? bytes
      : bytes?.buffer
        ? Buffer.from(bytes.buffer)
        : null;
    return buf
      ? { bytes: buf, contentType: doc.format === "wav" ? "audio/wav" : "audio/mpeg" }
      : { error: "Audio is unavailable." };
  }
  if (doc.storage === "cloudinary" && doc.url) {
    try {
      const res = await fetch(doc.url);
      if (!res.ok) return { error: "Audio is unavailable." };
      const upstream = res.headers.get("content-type") ?? "";
      return {
        bytes: Buffer.from(await res.arrayBuffer()),
        contentType: upstream.startsWith("audio/")
          ? upstream
          : doc.format === "wav"
            ? "audio/wav"
            : "audio/mpeg",
      };
    } catch {
      return { error: "Audio is unavailable." };
    }
  }
  return { error: "Audio is unavailable." };
}
