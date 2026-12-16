import crypto from "node:crypto";
import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";

const XML_MAX_BYTES = 2 * 1024 * 1024;
const HTML_MAX_BYTES = 1 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_RETRIES = 2;
const FEED_ACCEPT =
  "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5";
const PAGE_ACCEPT = "text/html,application/xhtml+xml;q=0.9,*/*;q=0.4";
const TRACKING_PARAMS = new Set([
  "fbclid",
  "gclid",
  "dclid",
  "gbraid",
  "wbraid",
  "mc_cid",
  "mc_eid",
  "igshid",
  "ref",
  "ref_src",
  "spm",
  "yclid",
]);

const BLOCKED_HOSTS = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "169.254.169.254",
]);

const str = (value, max = Infinity) => String(value ?? "").trim().slice(0, max);

export function sha256(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex");
}

export function normalizeFeedUrl(raw) {
  let url;
  try {
    url = new URL(str(raw, 2000));
  } catch {
    throw Object.assign(new Error("Enter a valid feed URL."), { status: 400 });
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    throw Object.assign(new Error("Feed URLs must use http or https."), { status: 400 });
  }
  url.hash = "";
  url.username = "";
  url.password = "";
  url.hostname = url.hostname.toLowerCase();
  const params = [...url.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b));
  url.search = "";
  for (const [key, value] of params) url.searchParams.append(key, value);
  return url.toString();
}

// Canonical key used to catch the same story arriving through query variants
// or a redirecting feed URL. The stored `url` remains the publisher's link.
export function normalizeStoryUrl(raw) {
  let url;
  try {
    url = new URL(str(raw, 2000));
  } catch {
    return "";
  }
  if (!["http:", "https:"].includes(url.protocol)) return "";
  url.hash = "";
  url.username = "";
  url.password = "";
  url.hostname = url.hostname.toLowerCase();
  if ((url.protocol === "http:" && url.port === "80") || (url.protocol === "https:" && url.port === "443")) {
    url.port = "";
  }
  const params = [...url.searchParams.entries()]
    .filter(([key]) => {
      const clean = key.toLowerCase();
      return !TRACKING_PARAMS.has(clean) && !clean.startsWith("utm_");
    })
    .sort(([a], [b]) => a.localeCompare(b));
  url.search = "";
  for (const [key, value] of params) url.searchParams.append(key, value);
  url.pathname = url.pathname.replace(/\/+$/, "") || "/";
  return url.toString();
}

const words = (title) =>
  String(title ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 2);

// Sorted token signature: exact ordering changes do not affect the match,
// while enough terms remain to avoid treating every generic headline alike.
export function titleKey(title) {
  return [...new Set(words(title))].sort().join(" ");
}

export function headlineSimilarity(a, b) {
  const left = new Set(words(a));
  const right = new Set(words(b));
  if (!left.size || !right.size) return 0;
  let overlap = 0;
  for (const word of left) if (right.has(word)) overlap += 1;
  return overlap / Math.max(left.size, right.size);
}

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  const low = ip.toLowerCase();
  return (
    low === "::" ||
    low === "::1" ||
    low.startsWith("::ffff:") ||
    low.startsWith("64:ff9b:") ||
    low.startsWith("100::") ||
    low.startsWith("2001:db8") ||
    low.startsWith("fc") ||
    low.startsWith("fd") ||
    low.startsWith("fe80")
  );
}

async function publicAddresses(hostname) {
  const host = hostname.toLowerCase();
  if (BLOCKED_HOSTS.has(host) || host.endsWith(".internal") || host.endsWith(".local")) {
    throw Object.assign(new Error("Feed host is not allowed."), { status: 400 });
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw Object.assign(new Error("Feed host is not allowed."), { status: 400 });
    return [{ address: host, family: net.isIPv4(host) ? 4 : 6 }];
  }
  let addresses;
  try {
    addresses = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw Object.assign(new Error("Feed host could not be resolved."), { status: 400 });
  }
  const safe = addresses.filter(({ address }) => !isPrivateIp(address));
  if (!safe.length) throw Object.assign(new Error("Feed host is not allowed."), { status: 400 });
  return safe;
}

// Validates the URL at save time and again before every outbound request.
export async function assertSafeFeedUrl(raw) {
  const normalized = normalizeFeedUrl(raw);
  const url = new URL(normalized);
  const port = url.port ? Number(url.port) : url.protocol === "https:" ? 443 : 80;
  if (![80, 443].includes(port)) {
    throw Object.assign(new Error("Feed URLs must use the standard http or https port."), { status: 400 });
  }
  await publicAddresses(url.hostname);
  return normalized;
}

function requestOnce(urlString, timeoutMs, maxBytes, accept = FEED_ACCEPT, extra = {}) {
  const { headers: extraHeaders = {}, headOnly = false } = extra;
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, value) => {
      if (!settled) {
        settled = true;
        fn(value);
      }
    };
    let url;
    try {
      url = new URL(urlString);
    } catch {
      finish(reject, new Error("Invalid feed URL."));
      return;
    }
    const transport = url.protocol === "https:" ? https : http;
    const request = transport.request(
      url,
      {
        method: "GET",
        timeout: timeoutMs,
        headers: {
          accept,
          "accept-encoding": "identity",
          "user-agent":
            process.env.DISCOVERY_USER_AGENT ??
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          ...extraHeaders,
        },
        lookup(hostname, options, callback) {
          publicAddresses(hostname)
            .then((addresses) => {
              if (options?.all) return callback(null, addresses);
              return callback(null, addresses[0].address, addresses[0].family);
            })
            .catch((error) => callback(error));
        },
      },
      (response) => {
        // Probes only need status + headers — the body is drained and dropped
        // so no image bytes are downloaded.
        if (headOnly) {
          response.resume();
          finish(resolve, {
            status: response.statusCode ?? 0,
            headers: response.headers,
            body: Buffer.alloc(0),
          });
          return;
        }
        const chunks = [];
        let bytes = 0;
        response.on("data", (chunk) => {
          bytes += chunk.length;
          if (bytes > maxBytes) {
            request.destroy(new Error("Feed response is too large."));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () =>
          finish(resolve, {
            status: response.statusCode ?? 0,
            headers: response.headers,
            body: Buffer.concat(chunks),
          }),
        );
      },
    );
    request.on("timeout", () => request.destroy(new Error("Feed request timed out.")));
    request.on("error", (error) => finish(reject, error));
    request.end();
  });
}
export { requestOnce };

// Manual redirect handling lets every hop pass the same URL+DNS policy —
// a public feed cannot bounce the worker onto localhost or metadata hosts.
export async function fetchFeedXml(
  feedUrl,
  {
    timeoutMs = DEFAULT_TIMEOUT_MS,
    retries = DEFAULT_RETRIES,
    etag,
    lastModified,
    withMetadata = false,
  } = {},
) {
  let current = await assertSafeFeedUrl(feedUrl);
  let lastError = null;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      for (let redirects = 0; redirects <= 3; redirects += 1) {
        const headers = {
          ...(etag ? { "if-none-match": str(etag, 500) } : {}),
          ...(lastModified ? { "if-modified-since": str(lastModified, 200) } : {}),
        };
        const response = await requestOnce(current, timeoutMs, XML_MAX_BYTES, FEED_ACCEPT, { headers });
        if ([301, 302, 303, 307, 308].includes(response.status)) {
          const location = response.headers.location;
          if (!location) throw new Error(`Feed redirected without a location (${response.status}).`);
          current = await assertSafeFeedUrl(new URL(location, current).toString());
          continue;
        }
        if (response.status === 304 && withMetadata) {
          return {
            notModified: true,
            xml: "",
            etag: response.headers.etag ?? etag ?? "",
            lastModified: response.headers["last-modified"] ?? lastModified ?? "",
          };
        }
        if (response.status < 200 || response.status >= 300) {
          const message =
            response.status === 403
              ? "Feed responded 403 (access denied). If this feed opens in your browser, the publisher may be blocking the newsroom server's outbound IP; ask them to allowlist it or use an approved feed URL."
              : `Feed responded ${response.status}.`;
          throw Object.assign(new Error(message), { status: response.status });
        }
        const body = response.body.toString("utf8");
        if (!body.trim()) throw new Error("Feed returned an empty response.");
        if (withMetadata) {
          return {
            notModified: false,
            xml: body,
            etag: response.headers.etag ?? "",
            lastModified: response.headers["last-modified"] ?? "",
          };
        }
        return body;
      }
      throw new Error("Feed redirected too many times.");
    } catch (error) {
      lastError = error;
      const status = error?.status;
      if (status === 400 || status === 403 || attempt === retries) break;
      const backoff = Math.min(4_000, 500 * 2 ** attempt);
      await new Promise((resolve) => setTimeout(resolve, backoff + Math.floor(Math.random() * 150)));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Feed fetch failed.");
}

// Bounded public HTML fetch used by AI drafting. It follows the same URL,
// DNS and redirect policy as feeds; only the parser differs.
export async function fetchPublicPage(
  pageUrl,
  { timeoutMs = DEFAULT_TIMEOUT_MS, retries = 1, maxBytes = HTML_MAX_BYTES } = {},
) {
  let current = await assertSafeFeedUrl(pageUrl);
  let lastError = null;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      for (let redirects = 0; redirects <= 3; redirects += 1) {
        const response = await requestOnce(current, timeoutMs, maxBytes, PAGE_ACCEPT);
        if ([301, 302, 303, 307, 308].includes(response.status)) {
          const location = response.headers.location;
          if (!location) throw new Error(`Page redirected without a location (${response.status}).`);
          current = await assertSafeFeedUrl(new URL(location, current).toString());
          continue;
        }
        if (response.status < 200 || response.status >= 300) {
          throw new Error(`Source page responded ${response.status}.`);
        }
        const contentType = String(response.headers["content-type"] ?? "").toLowerCase();
        if (contentType && !contentType.includes("text/html") && !contentType.includes("application/xhtml")) {
          throw new Error("Source page did not return HTML.");
        }
        const body = response.body.toString("utf8");
        if (!body.trim()) throw new Error("Source page returned an empty response.");
        return { body, finalUrl: current, contentType };
      }
      throw new Error("Source page redirected too many times.");
    } catch (error) {
      lastError = error;
      const status = error?.status;
      if (status === 400 || attempt === retries) break;
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Source page fetch failed.");
}

// Header-only probe for candidate feature images: every hop goes through the
// same URL/DNS/redirect policy as feeds, and only headers are read — so a
// discovered URL can be validated (MIME type, declared size) without the
// image bytes ever touching this process.
export async function probeImageUrl(
  rawUrl,
  { timeoutMs = 8_000, maxBytes = 15 * 1024 * 1024 } = {},
) {
  let current = await assertSafeFeedUrl(rawUrl);
  for (let redirects = 0; redirects <= 3; redirects += 1) {
    const response = await requestOnce(current, timeoutMs, 1024, "image/*,*/*;q=0.5", {
      headOnly: true,
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.location;
      if (!location) throw new Error("Image redirected without a location.");
      current = await assertSafeFeedUrl(new URL(location, current).toString());
      continue;
    }
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`Image responded ${response.status}.`);
    }
    const contentType = String(response.headers["content-type"] ?? "")
      .toLowerCase()
      .split(";")[0]
      .trim();
    if (!contentType.startsWith("image/")) {
      throw new Error("The link does not return an image.");
    }
    if (["image/svg+xml", "image/x-icon", "image/vnd.microsoft.icon"].includes(contentType)) {
      throw new Error("Icons and vector art are not usable as feature images.");
    }
    const contentLength = Number(response.headers["content-length"]);
    if (Number.isFinite(contentLength) && contentLength > 0 && contentLength > maxBytes) {
      throw new Error("The image is larger than the 15 MB download cap.");
    }
    return {
      url: current,
      contentType,
      contentLength: Number.isFinite(contentLength) ? contentLength : 0,
    };
  }
  throw new Error("Image redirected too many times.");
}

const ENTITIES = {
  amp: "&",
  apos: "'",
  gt: ">",
  hellip: "…",
  laquo: "«",
  ldquo: "“",
  lsquo: "‘",
  lt: "<",
  mdash: "—",
  nbsp: " ",
  ndash: "–",
  quot: '"',
  raquo: "»",
  rdquo: "”",
  reg: "®",
  rsquo: "’",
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

const stripTags = (html) =>
  decodeEntities(html)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function tagPattern(name) {
  return new RegExp(`<(?:[A-Za-z_][\\w.-]*:)?${name}\\b[^>]*>([\\s\\S]*?)<\\/(?:[A-Za-z_][\\w.-]*:)?${name}>`, "i");
}

function tagText(block, names) {
  for (const name of names) {
    const match = block.match(tagPattern(name));
    if (match?.[1]?.trim()) return decodeEntities(match[1]).trim();
  }
  return "";
}

function allTagTexts(block, name) {
  const pattern = new RegExp(`<(?:[A-Za-z_][\\w.-]*:)?${name}\\b[^>]*>([\\s\\S]*?)<\\/(?:[A-Za-z_][\\w.-]*:)?${name}>`, "gi");
  return [...block.matchAll(pattern)].map((match) => decodeEntities(match[1]).trim()).filter(Boolean);
}

function attr(tag, name) {
  const match = String(tag).match(new RegExp(`${name}\\s*=\\s*(["'])(.*?)\\1`, "i"));
  return match ? decodeEntities(match[2]).trim() : "";
}

function atomLink(block) {
  const links = [...block.matchAll(/<link\b[^>]*>/gi)].map((match) => match[0]);
  const alternate = links.find((tag) => !attr(tag, "rel") || attr(tag, "rel") === "alternate");
  return attr(alternate ?? links[0] ?? "", "href");
}

function parseDate(value, fallback) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

const truncate = (text, max) => {
  const clean = str(text);
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), Math.floor(cut.length * 0.8)))}…`.trim();
};

// ── Feed item image extraction ─────────────────────────────────────────────
// Publisher chrome — logos, icons, avatars, tracking pixels — is filtered out:
// these are site furniture, never the article's own feature image. The
// channel-level <image> element is the feed logo and is deliberately never
// inspected for the same reason.
const IMAGE_CHROME =
  /logo|icon|favicon|sprite|avatar|placeholder|spacer|blank|pixel|1x1|transparent|default[_-]?image|gravatar|doubleclick|analytic|badge|button/i;

function absoluteImageUrl(raw, base) {
  const value = decodeEntities(String(raw ?? "")).trim();
  if (!value || value.startsWith("data:")) return "";
  try {
    const url = new URL(value, base || undefined);
    if (!["http:", "https:"].includes(url.protocol)) return "";
    return IMAGE_CHROME.test(url.toString()) ? "" : url.toString();
  } catch {
    return "";
  }
}

const numericAttr = (tag, name) => {
  const parsed = Number(attr(tag, name));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

// Dimension hints smaller than this mark icons/tracking pixels, not photos.
function imageSized(tag) {
  const width = numericAttr(tag, "width");
  const height = numericAttr(tag, "height");
  if (width && width < 200) return false;
  if (height && height < 150) return false;
  return true;
}

// Pulls every plausible article image out of one RSS <item> / Atom <entry>,
// most-preferred first: media:content (including inside media:group) →
// media:thumbnail → RSS/Atom image enclosures → <img> inside the decoded
// description or content:encoded HTML.
function itemImages(block, html, base) {
  const candidates = [];
  const push = (rawUrl, meta = {}) => {
    const url = absoluteImageUrl(rawUrl, base);
    if (!url || candidates.some((candidate) => candidate.url === url)) return;
    candidates.push({
      url,
      caption: str(meta.caption, 300),
      credit: str(meta.credit, 200),
      width: meta.width || 0,
      height: meta.height || 0,
    });
  };

  // Media RSS — media:content covers media:group children too, since the
  // matchAll scan sees them regardless of nesting depth.
  for (const match of block.matchAll(
    /<media:content\b[^>]*>(?:[\s\S]*?<\/media:content>)?/gi,
  )) {
    const tag = match[0];
    const openTag = tag.slice(0, tag.indexOf(">") + 1);
    const type = attr(openTag, "type") || attr(openTag, "medium");
    if (type && !/image/i.test(type)) continue;
    if (!imageSized(openTag)) continue;
    push(attr(openTag, "url"), {
      caption: stripTags(tagText(tag, ["description"]) || tagText(tag, ["title"])),
      credit: stripTags(tagText(tag, ["credit"]) || tagText(tag, ["copyright"])),
      width: numericAttr(openTag, "width"),
      height: numericAttr(openTag, "height"),
    });
  }
  for (const match of block.matchAll(/<media:thumbnail\b[^>]*>/gi)) {
    if (imageSized(match[0])) push(attr(match[0], "url"));
  }
  // RSS 2.0 <enclosure> and Atom <link rel="enclosure"> image attachments.
  for (const match of block.matchAll(/<enclosure\b[^>]*>/gi)) {
    if (/^image\//i.test(attr(match[0], "type"))) push(attr(match[0], "url"));
  }
  for (const match of block.matchAll(/<link\b[^>]*>/gi)) {
    const tag = match[0];
    if (attr(tag, "rel") === "enclosure" && /^image\//i.test(attr(tag, "type"))) {
      push(attr(tag, "href"));
    }
  }
  // Inline <img> inside the decoded description / content HTML — capped below.
  for (const match of String(html ?? "").matchAll(/<img\b[^>]*>/gi)) {
    const tag = match[0];
    if (!imageSized(tag)) continue;
    push(attr(tag, "src") || attr(tag, "data-src") || attr(tag, "data-lazy-src"));
    if (candidates.length >= 4) break;
  }
  return candidates.slice(0, 4);
}

function parseItem(block, kind) {
  const title = truncate(stripTags(tagText(block, ["title"])), 300);
  const rawLink = kind === "atom" ? atomLink(block) : tagText(block, ["link"]);
  const url = normalizeStoryUrl(rawLink);
  const description =
    tagText(block, ["description", "summary", "subtitle"]) ||
    tagText(block, ["encoded", "content"]);
  const summary = truncate(stripTags(description), 500);
  const guid = tagText(block, ["guid", "id"]);
  const dateText = tagText(block, ["pubDate", "published", "updated", "date", "dc:date"]);
  const categories = kind === "atom"
    ? [...block.matchAll(/<category\b[^>]*>/gi)]
        .map((match) => attr(match[0], "term") || attr(match[0], "label"))
        .filter(Boolean)
    : allTagTexts(block, "category").map(stripTags).filter(Boolean);
  if (!title || !url) return null;
  const images = itemImages(
    block,
    `${description}\n${tagText(block, ["encoded", "content"])}`,
    url,
  );
  return {
    title,
    url,
    externalId: guid || url,
    summary,
    publishedAt: parseDate(dateText, null),
    categories: categories.slice(0, 10),
    ...(images.length ? { image: images[0], images } : {}),
  };
}

// Small RSS 2.0 / Atom reader for trusted editorial feeds. It extracts only
// metadata and a capped excerpt — complete copyrighted article bodies are
// deliberately never retained.
export function parseFeed(xml) {
  const source = String(xml ?? "");
  const channelTitle = stripTags(tagText(source, ["title"])) || "RSS feed";
  const rssItems = [...source.matchAll(/<item\b[^>]*>[\s\S]*?<\/item>/gi)]
    .map((match) => parseItem(match[0], "rss"))
    .filter(Boolean);
  const atomItems = [...source.matchAll(/<entry\b[^>]*>[\s\S]*?<\/entry>/gi)]
    .map((match) => parseItem(match[0], "atom"))
    .filter(Boolean);
  const items = [...rssItems, ...atomItems].slice(0, 100);
  if (!items.length && !/<(?:rss|feed)\b/i.test(source)) {
    throw new Error("URL did not return an RSS or Atom feed.");
  }
  return { title: channelTitle, items };
}
