import { v2 as cloudinary } from "cloudinary";

// CLOUDINARY_URL is the standard full Cloudinary URL; keep the old misspelled
// variable as a compatibility fallback for existing deployments.
function parseCredentials() {
  const raw = process.env.CLOUDINARY_URL || process.env.CLOUNDINARY_ENV_VARIABLE || "";
  const url = raw.includes("cloudinary://")
    ? raw.slice(raw.indexOf("cloudinary://"))
    : null;
  if (url) {
    try {
      const parsed = new URL(url);
      return {
        cloud_name: parsed.hostname,
        api_key: decodeURIComponent(parsed.username),
        api_secret: decodeURIComponent(parsed.password),
      };
    } catch {
      // fall through to individual vars
    }
  }
  const { CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, CLOUDINARY_CLOUD_NAME } =
    process.env;
  if (CLOUDINARY_API_KEY && CLOUDINARY_API_SECRET && CLOUDINARY_CLOUD_NAME) {
    return {
      cloud_name: CLOUDINARY_CLOUD_NAME,
      api_key: CLOUDINARY_API_KEY,
      api_secret: CLOUDINARY_API_SECRET,
    };
  }
  return null;
}

let credentials: ReturnType<typeof parseCredentials> | undefined;

function ensureConfigured() {
  if (credentials === undefined) {
    credentials = parseCredentials();
    if (credentials) cloudinary.config({ ...credentials, secure: true });
  }
  return Boolean(credentials);
}

// Signs a direct browser upload so the client can report upload progress.
export function signUpload(folder: string) {
  if (!ensureConfigured() || !credentials) return null;
  const timestamp = Math.round(Date.now() / 1000);
  const signature = cloudinary.utils.api_sign_request(
    { folder, timestamp },
    credentials.api_secret,
  );
  return {
    url: `https://api.cloudinary.com/v1_1/${credentials.cloud_name}/image/upload`,
    apiKey: credentials.api_key,
    folder,
    timestamp,
    signature,
  };
}

// True for an image this account hosts in `folder`, e.g. a signed upload result.
export function isHostedImage(url: string, folder: string) {
  if (!ensureConfigured() || !credentials) return false;
  return url.startsWith(
    `https://res.cloudinary.com/${credentials.cloud_name}/image/upload/`,
  ) && url.includes(`/${folder}/`);
}

// Rewrites a hosted upload URL into the standard feature-image rendition:
// auto format (WebP where supported), fitted inside the 1200×675 target box
// with the original aspect ratio preserved. Non-hosted URLs pass through
// unchanged — Cloudinary transforms are non-destructive, so re-applying to
// an already-transformed URL is a no-op.
export function featureImageUrl(url: string, folder = "gmi/articles"): string {
  if (!url || !isHostedImage(url, folder) || url.includes("/image/upload/f_auto,")) {
    return url;
  }
  return url.replace(
    "/image/upload/",
    "/image/upload/f_auto,q_auto,c_fit,w_1200,h_675/",
  );
}

// Accepts a data URL or a remote https image URL — Cloudinary fetches remote
// sources itself — and returns the hosted https URL, or null when the
// service is not configured / the upload fails.
export async function uploadImage(
  source: string,
  folder = "gmi",
): Promise<string | null> {
  const usable = /^data:image\//.test(source) || /^https:\/\//i.test(source);
  if (!usable || !ensureConfigured()) return null;
  try {
    const result = await cloudinary.uploader.upload(source, { folder });
    return result.secure_url;
  } catch (error) {
    console.error("[news] cloudinary upload failed:", error);
    return null;
  }
}
