import { collections } from "./db.js";
import { suggestImageKeywords } from "./ai.js";
import {
  assertSafeFeedUrl,
  fetchPublicPage,
  probeImageUrl,
  requestOnce,
  sha256,
} from "./rss.js";

const PROVIDER_TIMEOUT_MS = 9_000;
const PROBE_TIMEOUT_MS = 7_000;
const JSON_MAX_BYTES = 512 * 1024;
const SEARCH_CACHE_TTL_MS = 30 * 60 * 1000;
const SEARCH_CACHE_MAX = 500;
const MAX_CANDIDATES = 14;
const SCRAPE_PROBES = 6;
const IMAGE_SCRAPE_LIMIT = Math.max(
  0,
  Number(process.env.DISCOVERY_IMAGE_SCRAPE_LIMIT ?? 5) || 5,
);

// In-process search cache; Mongo `imageSearchCache` is the shared durable
// layer so restarts and sibling processes reuse the same results.
const searchCache = new Map();

const str = (value, max = Infinity) => String(value ?? "").trim().slice(0, max);
const error = (message, status = 400) => Object.assign(new Error(message), { status });

const IMAGE_CHROME =
  /logo|icon|favicon|sprite|avatar|placeholder|spacer|blank|pixel|1x1|transparent|default[_-]?image|gravatar|doubleclick|analytic|badge|button/i;

function absoluteImageUrl(raw, base) {
  const value = str(raw, 2000);
  if (!value || value.startsWith("data:")) return "";
  try {
    const url = new URL(value, base || undefined);
    if (!["http:", "https:"].includes(url.protocol)) return "";
    return IMAGE_CHROME.test(url.toString()) ? "" : url.toString();
  } catch {
    return "";
  }
}

const ENTITIES = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  nbsp: " ",
  quot: '"',
};

function decodeEntities(value) {
  return String(value ?? "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&(#x?[0-9a-f]+|[a-z][a-z0-9]+);/gi, (match, entity) => {
      const key = entity.toLowerCase();
      if (key.startsWith("#x")) return String.fromCodePoint(Number.parseInt(key.slice(2), 16) || 0);
      if (key.startsWith("#")) return String.fromCodePoint(Number.parseInt(key.slice(1), 10) || 0);
      return ENTITIES[key] ?? match;
    });
}

const stripHtml = (value) =>
  decodeEntities(value)
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function attr(tag, name) {
  const match = String(tag).match(new RegExp(`${name}\\s*=\\s*(["'])(.*?)\\1`, "i"));
  return match ? decodeEntities(match[2]).trim() : "";
}

// ── Original source page extraction ────────────────────────────────────────
// Reads og:image / og:image:secure_url / twitter:image(:src), JSON-LD
// NewsArticle image fields and <figure>/<img> elements inside <article>/<main>.
// Meta names are compared case-insensitively in either attribute order.
const META_IMAGE = /^(og:image(?::secure_url|:url)?|twitter:image(?::src)?)$/i;

function jsonLdImages(json) {
  let parsed;
  try {
    parsed = JSON.parse(decodeEntities(json));
  } catch {
    return [];
  }
  const out = [];
  const walk = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(walk);
    const types = [].concat(node["@type"] ?? []).map((t) => String(t).toLowerCase());
    if (types.some((t) => /article|newsarticle|blogposting|reportage/.test(t))) {
      for (const image of [].concat(node.image ?? [])) {
        if (typeof image === "string") out.push({ url: image });
        else if (image && typeof image === "object") {
          out.push({
            url: image.url || image["@id"] || "",
            caption: image.caption || image.name || "",
            credit: image.creditText || image.author?.name || "",
          });
        }
      }
    }
    if (node["@graph"]) walk(node["@graph"]);
    if (node.mainEntity) walk(node.mainEntity);
    if (node.mainEntityOfPage) walk(node.mainEntityOfPage);
  };
  walk(parsed);
  return out;
}

const firstSrcset = (value) => {
  const entries = String(value ?? "").split(",").map((part) => part.trim()).filter(Boolean);
  const last = entries[entries.length - 1];
  return last ? last.split(/\s+/)[0] : "";
};

const numericAttr = (tag, name) => {
  const parsed = Number(attr(tag, name));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

// <img> tags below these declared sizes are icons or tracking pixels.
function imageSized(tag) {
  const width = numericAttr(tag, "width");
  const height = numericAttr(tag, "height");
  if (width && width < 200) return false;
  if (height && height < 150) return false;
  return true;
}

export function extractPageImageCandidates(html, pageUrl) {
  const source = String(html ?? "");
  const out = [];
  const push = (rawUrl, meta = {}) => {
    const url = absoluteImageUrl(rawUrl, pageUrl);
    if (!url || out.some((candidate) => candidate.url === url)) return;
    out.push({
      url,
      caption: str(meta.caption, 300),
      credit: str(meta.credit, 200),
      width: meta.width || 0,
      height: meta.height || 0,
      via: meta.via || "html",
    });
  };

  for (const match of source.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0];
    const name = attr(tag, "property") || attr(tag, "name");
    if (!META_IMAGE.test(name)) continue;
    push(attr(tag, "content"), { via: name });
    if (out.length >= 8) return out;
  }
  for (const match of source.matchAll(
    /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    for (const image of jsonLdImages(match[1])) {
      push(image.url, { caption: image.caption, credit: image.credit, via: "json-ld" });
    }
    if (out.length >= 8) return out;
  }
  const scope =
    source.match(/<article\b[^>]*>[\s\S]*?<\/article>/i)?.[0] ??
    source.match(/<main\b[^>]*>[\s\S]*?<\/main>/i)?.[0] ??
    "";
  for (const match of scope.matchAll(/<img\b[^>]*>/gi)) {
    const tag = match[0];
    if (!imageSized(tag) || IMAGE_CHROME.test(tag)) continue;
    push(
      attr(tag, "src") ||
        attr(tag, "data-src") ||
        attr(tag, "data-lazy-src") ||
        firstSrcset(attr(tag, "srcset") || attr(tag, "data-srcset")),
      { caption: attr(tag, "alt"), via: "figure" },
    );
    if (out.length >= 8) return out;
  }
  return out;
}

// Bounded MIME/size validation of untrusted candidate URLs — every probe is
// headers-only and follows the shared SSRF/redirect policy.
async function probeCandidates(candidates, max = SCRAPE_PROBES) {
  const queue = candidates.slice(0, max);
  const out = [];
  const workers = Array.from({ length: 3 }, async () => {
    while (queue.length) {
      const candidate = queue.shift();
      try {
        const probe = await probeImageUrl(candidate.url, { timeoutMs: PROBE_TIMEOUT_MS });
        out.push({ ...candidate, url: probe.url, contentType: probe.contentType, bytes: probe.contentLength });
      } catch {
        // Unreachable or non-image candidates are dropped, not carried.
      }
    }
  });
  await Promise.all(workers);
  return out;
}

// ── Free image search providers ────────────────────────────────────────────
// Only official APIs, all anonymous or free-keyed — no paid dependencies.
// `reuse: "verified"` marks licences that clearly permit republication;
// anything ambiguous stays "unverified" and needs an editor's confirmation.
const FREE_LICENSE = /cc0|cc[ -]zero|public domain|\bpd\b|pdm|cc[ -]by|attribution|pexels|unsplash|pixabay|nasa/i;
const RESTRICTED_LICENSE = /\bnc\b|\bnd\b|noncommercial|no[- ]deriv/i;

export const reuseStatus = (license, provider) =>
  provider === "feed" || provider === "article-page"
    ? "unverified"
    : license && FREE_LICENSE.test(license) && !RESTRICTED_LICENSE.test(license)
      ? "verified"
      : "unverified";

async function providerJson(urlString, { headers = {}, timeoutMs = PROVIDER_TIMEOUT_MS } = {}) {
  const url = await assertSafeFeedUrl(urlString);
  const response = await requestOnce(url, timeoutMs, JSON_MAX_BYTES, "application/json", { headers });
  if (response.status === 401 || response.status === 403) {
    throw new Error("Image provider credentials were rejected.");
  }
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`Image provider responded ${response.status}.`);
  }
  try {
    return JSON.parse(response.body.toString("utf8"));
  } catch {
    throw new Error("Image provider returned malformed JSON.");
  }
}

const candidate = (fields) => ({
  url: str(fields.url, 2000),
  provider: str(fields.provider, 40),
  providerLabel: str(fields.providerLabel, 80),
  sourceUrl: str(fields.sourceUrl, 1000),
  caption: str(fields.caption, 300),
  credit: str(fields.credit, 200),
  license: str(fields.license, 160),
  licenseUrl: str(fields.licenseUrl, 1000),
  width: Number(fields.width) || 0,
  height: Number(fields.height) || 0,
  altText: str(fields.altText, 200),
  reuse: fields.reuse === "verified" ? "verified" : "unverified",
  ...(fields.downloadUrl ? { downloadUrl: str(fields.downloadUrl, 1000) } : {}),
});

async function searchWikimedia(query) {
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  url.search = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    generator: "search",
    gsrsearch: `filetype:bitmap ${query}`,
    gsrnamespace: "6",
    gsrlimit: "8",
    prop: "imageinfo",
    iiprop: "url|size|mime|extmetadata",
    iiurlwidth: "1200",
  }).toString();
  const data = await providerJson(url.toString());
  const pages = Array.isArray(data?.query?.pages) ? data.query.pages : [];
  return pages
    .map((page) => {
      const info = page.imageinfo?.[0];
      if (!info || !/^image\/(jpe?g|png|webp|gif)$/i.test(info.mime ?? "")) return null;
      const meta = info.extmetadata ?? {};
      const clean = (key) => stripHtml(String(meta[key]?.value ?? ""));
      const license = clean("LicenseShortName") || clean("UsageTerms");
      const title = str(page.title, 200).replace(/^File:/i, "");
      return candidate({
        url: info.thumburl || info.url,
        provider: "wikimedia",
        providerLabel: "Wikimedia Commons",
        sourceUrl: info.descriptionsurl || "",
        caption: clean("ImageDescription") || title,
        credit: clean("Artist") || clean("Credit") || "Wikimedia Commons",
        license,
        licenseUrl: clean("LicenseUrl"),
        width: info.width,
        height: info.height,
        altText: clean("ImageDescription") || title,
        reuse: reuseStatus(license, "wikimedia"),
      });
    })
    .filter(Boolean);
}

const OPENVERSE_LICENSE = {
  by: "CC BY",
  "by-sa": "CC BY-SA",
  "by-nd": "CC BY-ND",
  "by-nc": "CC BY-NC",
  "by-nc-sa": "CC BY-NC-SA",
  "by-nc-nd": "CC BY-NC-ND",
  cc0: "CC0",
  pdm: "Public Domain Mark",
};

async function searchOpenverse(query) {
  const url = new URL("https://api.openverse.org/v1/images/");
  url.search = new URLSearchParams({
    q: query,
    page_size: "8",
    license_type: "commercial",
    mature: "false",
  }).toString();
  const data = await providerJson(url.toString());
  const results = Array.isArray(data?.results) ? data.results : [];
  return results
    .map((item) => {
      const key = str(item.license, 20).toLowerCase();
      const license = OPENVERSE_LICENSE[key] ?? (key ? `CC ${key.toUpperCase()}` : "");
      const version = str(item.license_version, 10);
      return candidate({
        url: item.url,
        provider: "openverse",
        providerLabel: `Openverse${item.source ? ` / ${item.source}` : ""}`,
        sourceUrl: item.foreign_landing_url || "",
        caption: str(stripHtml(item.title ?? ""), 300),
        credit: str(item.creator, 160) || "Openverse",
        license: [license, version].filter(Boolean).join(" "),
        licenseUrl: item.license_url || "",
        width: item.width,
        height: item.height,
        altText: str(stripHtml(item.title ?? ""), 200),
        reuse: ["by", "by-sa", "cc0", "pdm"].includes(key) ? "verified" : "unverified",
      });
    })
    .filter((item) => item.url);
}

async function searchNasa(query) {
  const url = new URL("https://images-api.nasa.gov/search");
  url.search = new URLSearchParams({ q: query, media_type: "image", page_size: "8" }).toString();
  const data = await providerJson(url.toString());
  const items = data?.collection?.items ?? [];
  return items
    .map((item) => {
      const meta = item.data?.[0] ?? {};
      const nasaId = str(meta.nasa_id, 60);
      const preview = item.links?.[0]?.href;
      if (!nasaId || !preview) return null;
      // links[0] is the generated ~thumb rendition — same base URL pattern
      // serves the larger ~large rendition the feature slot wants.
      const image = preview.replace(/~[a-z]+\.jpg$/i, "~large.jpg");
      return candidate({
        url: image,
        provider: "nasa",
        providerLabel: "NASA Image Library",
        sourceUrl: `https://images.nasa.gov/details/${nasaId}`,
        caption: str(meta.title, 300),
        credit: str(meta.photographer || meta.secondary_creator, 160) || "NASA",
        license: "NASA media usage guidelines",
        licenseUrl: "https://www.nasa.gov/nasa-brand-center/images-and-media/",
        altText: str(meta.description, 200) || str(meta.title, 200),
        reuse: "verified",
      });
    })
    .filter(Boolean);
}

async function searchPexels(query) {
  const key = str(process.env.PEXELS_API_KEY, 200);
  if (!key) return [];
  const url = new URL("https://api.pexels.com/v1/search");
  url.search = new URLSearchParams({ query, per_page: "8" }).toString();
  const data = await providerJson(url.toString(), { headers: { authorization: key } });
  const photos = Array.isArray(data?.photos) ? data.photos : [];
  return photos
    .map((photo) =>
      candidate({
        url: photo.src?.large2x || photo.src?.large || photo.src?.original,
        provider: "pexels",
        providerLabel: "Pexels",
        sourceUrl: photo.url || "",
        caption: str(photo.alt, 300),
        credit: str(photo.photographer, 160) || "Pexels",
        license: "Pexels License",
        licenseUrl: "https://www.pexels.com/license/",
        width: photo.width,
        height: photo.height,
        altText: str(photo.alt, 200),
        reuse: "verified",
      }),
    )
    .filter((item) => item.url);
}

async function searchUnsplash(query) {
  const key = str(process.env.UNSPLASH_ACCESS_KEY, 200);
  if (!key) return [];
  const url = new URL("https://api.unsplash.com/search/photos");
  url.search = new URLSearchParams({
    query,
    per_page: "8",
    client_id: key,
  }).toString();
  const data = await providerJson(url.toString());
  const results = Array.isArray(data?.results) ? data.results : [];
  return results
    .map((photo) => {
      let imageUrl = "";
      try {
        const url = new URL(photo.urls?.raw);
        if (url.protocol === "https:" && url.hostname === "images.unsplash.com") {
          url.searchParams.set("w", "1200");
          url.searchParams.set("h", "675");
          url.searchParams.set("fit", "max");
          url.searchParams.set("fm", "webp");
          url.searchParams.set("q", "80");
          imageUrl = url.toString();
        }
      } catch {
        imageUrl = "";
      }
      return candidate({
        // Unsplash requires serving its image CDN URL. Update its query
        // parameters without duplicating values already present in `raw`.
        url: imageUrl,
        provider: "unsplash",
        providerLabel: "Unsplash",
        sourceUrl: photo.links?.html || "",
        caption: str(photo.description || photo.alt_description, 300),
        credit: str(photo.user?.name, 160) || "Unsplash",
        license: "Unsplash License",
        licenseUrl: "https://unsplash.com/license",
        width: photo.width,
        height: photo.height,
        altText: str(photo.alt_description, 200),
        reuse: "verified",
        downloadUrl: photo.links?.download_location || "",
      });
    })
    .filter((item) => item.url);
}

async function searchPixabay(query) {
  const key = str(process.env.PIXABAY_API_KEY, 200);
  if (!key) return [];
  const url = new URL("https://pixabay.com/api/");
  url.search = new URLSearchParams({
    key,
    q: query,
    image_type: "photo",
    safesearch: "true",
    per_page: "8",
  }).toString();
  const data = await providerJson(url.toString());
  const hits = Array.isArray(data?.hits) ? data.hits : [];
  return hits
    .map((photo) =>
      candidate({
        url: photo.largeImageURL || photo.webformatURL,
        provider: "pixabay",
        providerLabel: "Pixabay",
        sourceUrl: photo.pageURL || "https://pixabay.com/",
        caption: str(photo.tags, 300),
        credit: str(photo.user, 160) || "Pixabay contributor",
        license: "Pixabay Content License",
        licenseUrl: "https://pixabay.com/service/license-summary/",
        width: photo.imageWidth,
        height: photo.imageHeight,
        altText: str(photo.tags, 200),
        reuse: "verified",
      }),
    )
    .filter((item) => item.url);
}

const PROVIDERS = [
  { id: "wikimedia", name: "Wikimedia Commons", key: "", run: searchWikimedia },
  { id: "openverse", name: "Openverse", key: "", run: searchOpenverse },
  { id: "nasa", name: "NASA Image Library", key: "", run: searchNasa },
  { id: "pexels", name: "Pexels", key: "PEXELS_API_KEY", run: searchPexels },
  { id: "unsplash", name: "Unsplash", key: "UNSPLASH_ACCESS_KEY", run: searchUnsplash },
  { id: "pixabay", name: "Pixabay", key: "PIXABAY_API_KEY", run: searchPixabay },
];

export function imageProviders() {
  return PROVIDERS.map((provider) => ({
    id: provider.id,
    name: provider.name,
    enabled: provider.key ? Boolean(process.env[provider.key]) : true,
    ...(provider.key && !process.env[provider.key]
      ? { reason: `Set ${provider.key} to enable` }
      : {}),
  }));
}

export async function searchImageProviders(query, { perProvider = 8 } = {}) {
  const q = str(query, 120);
  const providers = imageProviders();
  if (!q) return { providers, candidates: [], cached: false };
  const configuredProviders = providers.filter((provider) => provider.enabled).map((provider) => provider.id).join(",");
  const key = sha256(`image-search:${configuredProviders}:${q.toLowerCase()}`);
  const cachedAt = Date.now() - SEARCH_CACHE_TTL_MS;
  const memory = searchCache.get(key);
  if (memory && memory.at > cachedAt) {
    return { providers, candidates: memory.candidates, cached: true };
  }
  const stored = await collections.imageSearchCache.findOne({ _id: key }).catch(() => null);
  if (stored && new Date(stored.expiresAt) > new Date()) {
    searchCache.set(key, { at: Date.now(), candidates: stored.candidates ?? [] });
    return { providers, candidates: stored.candidates ?? [], cached: true };
  }
  const enabled = PROVIDERS.filter((provider) =>
    provider.key ? Boolean(process.env[provider.key]) : true,
  );
  const settled = await Promise.allSettled(enabled.map((provider) => provider.run(q)));
  const candidates = [];
  for (const result of settled) {
    if (result.status === "fulfilled") candidates.push(...result.value.slice(0, perProvider));
  }
  searchCache.set(key, { at: Date.now(), candidates });
  if (searchCache.size > SEARCH_CACHE_MAX) {
    searchCache.delete(searchCache.keys().next().value);
  }
  await collections.imageSearchCache
    .updateOne(
      { _id: key },
      {
        $set: {
          query: q,
          candidates,
          createdAt: new Date(),
          expiresAt: new Date(Date.now() + SEARCH_CACHE_TTL_MS),
        },
      },
      { upsert: true },
    )
    .catch(() => {});
  return { providers, candidates, cached: false };
}

// ── Story image pipeline ───────────────────────────────────────────────────

function storedCandidate(story) {
  if (!story?.imageUrl) return null;
  return candidate({
    url: story.imageUrl,
    provider: story.imageSource || "feed",
    providerLabel: story.sourceName || "Feed image",
    sourceUrl: story.imageSourceUrl || story.url || "",
    caption: story.imageCaption,
    credit: story.imageCredit,
    license: story.imageLicense,
    licenseUrl: story.imageLicenseUrl,
    altText: story.imageAltText,
    reuse: story.imageSource && !["feed", "article-page"].includes(story.imageSource)
      ? reuseStatus(story.imageLicense, story.imageSource)
      : "unverified",
  });
}

function mergeCandidates(...lists) {
  const out = [];
  const seen = new Set();
  for (const item of lists.flat()) {
    const url = str(item?.url, 2000);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push({ ...item, url });
  }
  return out.slice(0, MAX_CANDIDATES);
}

// Writes the merged candidate list and refreshes the story's primary image
// fields. The usage status is never downgraded — an editor's "cleared" or
// "rejected" decision survives later image runs.
async function persistStoryImages(story, candidates) {
  const merged = mergeCandidates([storedCandidate(story)], [story.imageCandidates ?? []], candidates);
  const primary =
    merged.find((item) => item.url === story.imageUrl) ??
    merged.find((item) => item.provider === "feed") ??
    merged.find((item) => item.provider === "article-page") ??
    merged.find((item) => item.reuse === "verified") ??
    merged[0];
  const now = new Date();
  await collections.discoveredStories.updateOne(
    { _id: story._id },
    {
      $set: {
        ...(primary?.url ? { imageUrl: primary.url } : {}),
        ...(primary?.provider ? { imageSource: primary.provider } : {}),
        ...(primary?.sourceUrl ? { imageSourceUrl: primary.sourceUrl } : {}),
        imageCaption: primary?.caption ?? "",
        imageCredit: primary?.credit ?? "",
        imageAltText: primary?.altText || primary?.caption || story.title || "",
        imageLicense: primary?.license ?? "",
        imageLicenseUrl: primary?.licenseUrl ?? "",
        ...(story.imageUsageStatus ? {} : { imageUsageStatus: "unverified" }),
        imageCandidates: merged,
        imageSearchedAt: now,
        updatedAt: now,
      },
    },
  );
  return merged;
}

// Scrape the original article page for image candidates. Returns validated
// candidates (MIME + size probed) tagged article-page — reuse rights are
// unknown, so they always land "unverified".
async function scrapeStoryImages(story) {
  if (!story?.url) return [];
  try {
    const page = await fetchPublicPage(story.url, { timeoutMs: 10_000, retries: 1 });
    const found = extractPageImageCandidates(page.body, page.finalUrl || story.url);
    const probed = await probeCandidates(found);
    const now = new Date();
    return probed.map((item) => ({
      ...item,
      provider: "article-page",
      providerLabel: story.sourceName || "Source page",
      sourceUrl: story.url,
      reuse: "unverified",
      fetchedAt: now,
    }));
  } catch {
    return [];
  }
}

// Full discovery pipeline for the "Find image" action: the source page's own
// images first, then free-licence provider searches keyed by headline-derived
// (or AI-suggested) keywords.
export async function findStoryImages(story, { includeProviders = true } = {}) {
  const scraped = await scrapeStoryImages(story);
  let keywords = [];
  let searched = [];
  if (includeProviders) {
    keywords = await suggestImageKeywords(story);
    for (const keyword of keywords.slice(0, 2)) {
      const result = await searchImageProviders(keyword);
      searched.push(...result.candidates);
      if (searched.length >= MAX_CANDIDATES) break;
    }
  }
  const candidates = mergeCandidates(scraped, searched);
  const merged = await persistStoryImages(story, candidates);
  return { candidates: merged, keywords };
}

// Bounded post-fetch pass: recent triage stories that have no image at all
// get one page scrape each, so the dashboard thumbnail fills in without an
// editor pressing anything. Kept deliberately small — provider searches stay
// on demand.
export async function enrichStoriesWithoutImages(limit = IMAGE_SCRAPE_LIMIT) {
  if (!limit) return { checked: 0, found: 0 };
  const stories = await collections.discoveredStories
    .find({
      status: "new",
      imageSearchedAt: { $exists: false },
      $or: [{ imageUrl: { $exists: false } }, { imageUrl: "" }, { imageUrl: null }],
    })
    .sort({ discoveredAt: -1 })
    .limit(limit)
    .toArray();
  let found = 0;
  for (const story of stories) {
    try {
      const scraped = await scrapeStoryImages(story);
      if (scraped.length) {
        await persistStoryImages(story, scraped);
        found += 1;
      } else {
        // Mark checked even when empty so the next run doesn't rescan the
        // same image-less story forever.
        await collections.discoveredStories.updateOne(
          { _id: story._id },
          { $set: { imageSearchedAt: new Date() } },
        );
      }
    } catch {
      // Enrichment is best-effort; a bad page never fails the fetch run.
    }
  }
  return { checked: stories.length, found };
}

// Unsplash's guidelines ask apps to hit the photo's download endpoint when a
// photo is used. The URL is only ever pinged when it is genuinely the
// Unsplash API host — never a client-supplied arbitrary URL.
export async function recordImageSelect(input = {}) {
  const downloadUrl = str(input.downloadUrl, 1000);
  const provider = str(input.provider, 40);
  if (provider !== "unsplash" || !downloadUrl) return { ok: true };
  try {
    const url = new URL(downloadUrl);
    if (url.hostname !== "api.unsplash.com" || url.protocol !== "https:") return { ok: true };
    const key = str(process.env.UNSPLASH_ACCESS_KEY, 200);
    if (!key) return { ok: true };
    url.searchParams.set("client_id", key);
    await requestOnce(url.toString(), 6_000, 64 * 1024, "application/json").catch(() => {});
  } catch {
    // Analytics ping — failures never block editorial work.
  }
  return { ok: true };
}

export function imageSearchEnabled() {
  return process.env.IMAGE_SEARCH_ENABLED !== "false";
}

export function assertImagesEnabled() {
  if (!imageSearchEnabled()) throw error("Image discovery is disabled.", 503);
}
