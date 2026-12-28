import { randomUUID } from "node:crypto";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import sanitizeHtml from "sanitize-html";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { collections, connect, db } from "./db.js";
import { closeMongo } from "./mongo.js";
import { registerAiRoutes } from "./ai.js";
import { registerDiscoveryRoutes } from "./discovery.js";
import { registerPushRoutes } from "./push.js";
import { registerCommentRoutes } from "./comments.js";
import sportsRouter from "./routes/sports.js";
import footballVideosRouter from "./routes/footballVideos.js";
import { closeSportsConfig } from "./models/SportsConfig.js";
import { seed, seedCategories } from "./seed.js";
import { isArticleType } from "./taxonomy.js";
import { validateArticleForPublish } from "./articleQuality.js";

const PORT = process.env.PORT || 4000;
// Base the frontend uses for this API; needed to turn stored image paths into absolute URLs.
const PUBLIC_URL = process.env.PUBLIC_URL || `http://localhost:${PORT}`;
const UPLOADS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "uploads");
const HOUR = 60 * 60 * 1000;
const DESKS = ["world", "business", "technology", "culture", "science"];
const SEARCH_FIELDS = ["title", "dek", "author", "city", "body"];
// List views never show the story text, so it is left out of those queries.
const LIST = { projection: { body: 0 } };
const HIDDEN = { projection: { _id: 0, order: 0 } };

const timeFormat = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const dateFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

const ROLES = {
  world: "Foreign correspondent",
  business: "Business reporter",
  technology: "Technology reporter",
  culture: "Culture writer",
  science: "Science correspondent",
  opinion: "Columnist",
  "in-pictures": "Staff photographer",
  longform: "Senior writer",
};

// Top-level categories only — subsections carry a parent id, while documents
// written before subsections existed simply lack the field.
const getSections = () =>
  collections.sections.find({ parent: null }, HIDDEN).sort({ order: 1 }).toArray();
const getMarkets = () => collections.markets.find({}, HIDDEN).sort({ order: 1 }).toArray();
const sectionNames = async () => new Map((await getSections()).map((s) => [s.slug, s.name]));

// Extra fields only the article page needs.
function details(article, sectionName) {
  const role = ROLES[article.section];
  return {
    authorRole: role,
    authorBio: `${article.author} is a ${role.toLowerCase()} at Good Morning Indian, based in ${article.city}. Their reporting appears on the ${sectionName} desk.`,
    caption: `${article.city}. Photograph: Good Morning Indian`,
    tags: article.tags?.length ? article.tags : [sectionName, article.city],
    sources: article.sources ?? [],
    ...(article.body.length >= 4
      ? {
          inlineImage: `https://picsum.photos/seed/${article.slug}-inline/1200/675`,
          inlineCaption: `On the ground in ${article.city}. Photograph: Good Morning Indian`,
        }
      : {}),
  };
}

function timeAgo(date) {
  const hours = Math.floor((Date.now() - date) / HOUR);
  if (hours < 1) return "Just now";
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function present(article, names, { full = false } = {}) {
  const { _id, body, tickerOrder, publishedAt, revisions, related, seo, tags, sources, ...rest } =
    article;
  const sectionName = names.get(article.section);
  // Uploaded covers are stored as local paths; pasted URLs are kept as-is.
  const image = !article.image
    ? `https://picsum.photos/seed/${article.slug}/1200/800`
    : article.image.startsWith("/")
      ? `${PUBLIC_URL}${article.image}`
      : article.image;
  return {
    ...rest,
    sectionName,
    image,
    publishedAt: publishedAt.toISOString(),
    publishedTime: timeFormat.format(publishedAt),
    ago: timeAgo(publishedAt),
    ...(full ? { body, seo: seo ?? null, ...details(article, sectionName) } : {}),
  };
}

// Scheduled stories stay hidden from public listings until their publish time.
const visible = () => ({
  publishedAt: { $lte: new Date() },
  status: { $ne: "draft" },
  noindex: { $ne: true },
});

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const WEATHER_LOCATION = process.env.WEATHER_LOCATION || "Bengaluru";
const WEATHER_TTL = 10 * 60 * 1000;
let weatherCache = { at: 0, data: null };

async function getWeather() {
  if (weatherCache.data && Date.now() - weatherCache.at < WEATHER_TTL) return weatherCache.data;
  if (!process.env.WEATHER_API_KEY) return null;

  const url = new URL("https://api.weatherapi.com/v1/forecast.json");
  url.search = new URLSearchParams({
    key: process.env.WEATHER_API_KEY,
    q: WEATHER_LOCATION,
    days: "3",
    aqi: "no",
    alerts: "yes",
  });

  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error(`WeatherAPI responded ${response.status}`);
    const { location, current, forecast, alerts } = await response.json();
    const data = {
      city: location.name,
      temperature: `${Math.round(current.temp_c)}°C`,
      summary: `${current.condition.text}, wind ${current.wind_dir} ${Math.round(current.wind_kph)} km/h`,
      forecast: forecast.forecastday.map(({ date, day }) => ({
        date,
        high: Math.round(day.maxtemp_c),
        low: Math.round(day.mintemp_c),
        condition: day.condition.text,
        chanceOfRain: day.daily_chance_of_rain,
      })),
      alerts: (alerts?.alert ?? []).map((a) => ({ headline: a.headline, severity: a.severity })),
    };
    weatherCache = { at: Date.now(), data };
    return data;
  } catch (error) {
    console.error("Weather fetch failed:", error.message);
    return weatherCache.data;
  }
}

function editionName(hour) {
  if (hour < 12) return "Morning Edition";
  if (hour < 17) return "Afternoon Edition";
  return "Evening Edition";
}

const app = express();
const startedAt = Date.now();
let ready = false;
let startupFailed = false;
let startupPromise = null;
let server = null;

const allowedOrigins = new Set([
  "https://goodmorningindian.com",
  "https://www.goodmorningindian.com",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  process.env.SITE_URL,
  process.env.NEXT_PUBLIC_SITE_URL,
  ...(process.env.CORS_ORIGINS || "").split(","),
].filter(Boolean).map((value) => {
  try {
    return new URL(value.trim()).origin;
  } catch {
    return "";
  }
}));

app.disable("x-powered-by");
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: "cross-origin" },
}));
app.use(cors({
  exposedHeaders: ["X-Cache"],
  origin(origin, callback) {
    callback(null, !origin || allowedOrigins.has(origin));
  },
}));
// Featured images arrive as base64 data URLs, so the JSON limit is generous.
app.use(express.json({ limit: "12mb" }));
app.use("/uploads", express.static(UPLOADS_DIR, {
  dotfiles: "deny",
  fallthrough: false,
  immutable: true,
  maxAge: "1y",
  setHeaders(res) {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
  },
}));

app.get("/", (req, res) => {
  res.json({ name: "Good Morning Indian API", service: "news-server" });
});

app.get("/api/health", async (req, res) => {
  if (!ready) {
    if (startupFailed) void start().catch(() => {});
    return res.status(503).json({
      ok: false,
      status: startupFailed ? "unavailable" : "starting",
      database: startupFailed ? "down" : "initializing",
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
    });
  }
  try {
    await db.command({ ping: 1 });
    res.json({
      ok: true,
      status: "ready",
      database: "up",
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
    });
  } catch {
    res.status(503).json({
      ok: false,
      status: "unavailable",
      database: "down",
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
    });
  }
});

app.use((req, res, next) => {
  if (ready) return next();
  res.status(503).json({ error: "Service is starting." });
});

app.get("/api/sections", async (req, res) => res.json(await getSections()));

// Public category API — active main sections with their active subsections.
// `_id` stays in the raw docs so children can be keyed to their parent.
const publicCategory = ({ _id, parent, order, ...doc }) => ({
  ...doc,
  id: String(_id),
  parent: parent ? String(parent) : null,
});

app.get("/api/categories", async (req, res) => {
  const docs = await collections.sections
    .find({ active: { $ne: false } })
    .sort({ order: 1 })
    .toArray();
  const children = new Map();
  const parents = [];
  for (const doc of docs) {
    const item = publicCategory(doc);
    if (doc.parent) {
      const key = String(doc.parent);
      children.set(key, [...(children.get(key) ?? []), item]);
    } else {
      parents.push(item);
    }
  }
  res.json(parents.map((item) => ({ ...item, children: children.get(item.id) ?? [] })));
});

app.get("/api/categories/:slug", async (req, res) => {
  const section = await collections.sections.findOne({
    parent: null,
    slug: req.params.slug,
    active: { $ne: false },
  });
  if (!section) return res.status(404).json({ error: "Category not found" });
  const children = await collections.sections
    .find({ parent: section._id, active: { $ne: false } })
    .sort({ order: 1 })
    .toArray();
  res.json({ ...publicCategory(section), children: children.map(publicCategory) });
});

app.get("/api/categories/:slug/:subsection", async (req, res) => {
  const section = await collections.sections.findOne(
    { parent: null, slug: req.params.slug, active: { $ne: false } },
    { projection: { slug: 1, name: 1 } },
  );
  if (!section) return res.status(404).json({ error: "Category not found" });
  const subsection = await collections.sections.findOne({
    parent: section._id,
    slug: req.params.subsection,
    active: { $ne: false },
  });
  if (!subsection) return res.status(404).json({ error: "Category not found" });
  res.json({
    ...publicCategory(subsection),
    section: { slug: section.slug, name: section.name },
  });
});

app.get("/api/edition", async (req, res) => {
  const now = new Date();
  const [stories, [market], weather] = await Promise.all([
    collections.articles.countDocuments(),
    getMarkets(),
    getWeather(),
  ]);
  res.json({
    name: editionName(now.getHours()),
    date: dateFormat.format(now),
    updated: timeFormat.format(now),
    stories,
    weather,
    market: market ? { name: market.name, change: market.change } : null,
  });
});

app.get("/api/ticker", async (req, res) => {
  const tickerFilter = req.query.breaking === "true"
    ? { breaking: true, ...visible() }
    : { tickerOrder: { $exists: true }, ...visible() };
  if (req.query.section) tickerFilter.section = String(req.query.section);
  const items = await collections.articles
    .find(
      tickerFilter,
      { projection: { slug: 1, title: 1, publishedAt: 1, tickerOrder: 1 } },
    )
    .sort(req.query.breaking === "true" ? { publishedAt: -1 } : { tickerOrder: 1 })
    .limit(req.query.breaking === "true" ? 1 : 100)
    .toArray();
  res.json(items.map((a) => ({ slug: a.slug, title: a.title, time: timeFormat.format(a.publishedAt) })));
});

app.get("/api/home", async (req, res) => {
  const [sections, newest, markets] = await Promise.all([
    getSections(),
    collections.articles.find(visible(), LIST).sort({ publishedAt: -1 }).toArray(),
    getMarkets(),
  ]);
  const names = new Map(sections.map((s) => [s.slug, s.name]));
  const used = new Set();
  // Takes the newest unused stories from a pool so nothing appears twice on the page.
  const take = (pool, count) => {
    const picked = pool.filter((a) => !used.has(a)).slice(0, count);
    picked.forEach((a) => used.add(a));
    return picked.map((a) => present(a, names));
  };
  const inSection = (slug) => newest.filter((a) => a.section === slug);
  const deskSections = sections.filter((s) => DESKS.includes(s.slug));

  const [lead] = take(inSection("world"), 1);
  const briefs = take(inSection("world"), 4);
  const opinion = take(inSection("opinion"), 4);
  const pictures = take(inSection("in-pictures"), 5);
  const top = [
    ...take(inSection("longform"), 2),
    ...take(
      newest.filter((a) => a.section !== "world"),
      1,
    ),
  ];
  const across = deskSections
    .filter((s) => s.slug !== "world")
    .flatMap((s) => take(inSection(s.slug), 1));
  const desks = deskSections
    .map((section) => {
      const [feature, ...list] = take(inSection(section.slug), 3);
      return { section, feature, list };
    })
    .filter((desk) => desk.feature);
  const mostRead = [...newest]
    .sort((a, b) => b.reads - a.reads)
    .slice(0, 5)
    .map((a) => present(a, names));

  res.json({ lead, briefs, top, across, desks, mostRead, markets, opinion, pictures });
});

app.get("/api/articles", async (req, res) => {
  const section = req.query.section ?? req.query.category;
  const { subsection, q } = req.query;
  const limit = Math.min(Number(req.query.limit) || 20, 50);
  const offset = Math.max(Number(req.query.offset) || 0, 0);

  const filter = visible();
  if (section) filter.section = String(section);
  // A subsection slug narrows the listing to stories filed under it, matched
  // by id for new stories and by slug for records written before ids existed.
  if (subsection) {
    const subSlug = String(subsection);
    const desk = await collections.sections.findOne(
      { slug: subSlug, parent: { $ne: null } },
      { projection: { _id: 1 } },
    );
    if (!desk) return res.status(404).json({ error: "Category not found" });
    filter.$or = [{ subsectionId: desk._id }, { subsection: subSlug }];
  }
  const terms = q ? String(q).split(/\s+/).filter(Boolean) : [];
  // Every term must appear somewhere in the story, matching the old substring search.
  if (terms.length) {
    filter.$and = terms.map((term) => ({
      $or: SEARCH_FIELDS.map((field) => ({ [field]: { $regex: escapeRegex(term), $options: "i" } })),
    }));
  }

  const [names, total, found] = await Promise.all([
    sectionNames(),
    collections.articles.countDocuments(filter),
    collections.articles.find(filter, LIST)
      .sort(req.query.sort === "popular" ? { reads: -1, publishedAt: -1 } : { publishedAt: -1 })
      .skip(offset)
      .limit(limit)
      .toArray(),
  ]);
  res.json({ total, articles: found.map((a) => present(a, names)) });
});

app.get("/api/articles/:slug", async (req, res) => {
  const found = await collections.articles.findOne({ slug: req.params.slug, ...visible() });
  if (!found) return res.status(404).json({ error: "Article not found" });

  // Hand-picked related stories win over the automatic same-desk picks.
  const relatedDocs = found.related?.length
    ? await collections.articles.find({ slug: { $in: found.related }, ...visible() }, LIST).toArray()
    : await collections.articles
        .find({ section: found.section, slug: { $ne: found.slug }, ...visible() }, LIST)
        .sort({ publishedAt: -1 })
        .limit(3)
        .toArray();
  const related = found.related?.length
    ? found.related.map((slug) => relatedDocs.find((doc) => doc.slug === slug)).filter(Boolean)
    : relatedDocs;

  const names = await sectionNames();
  res.json({
    article: present(found, names, { full: true }),
    related: related.map((a) => present(a, names)),
  });
});

const slugify = (title) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const escapeText = (text) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const stripHtml = (html) => html.replace(/<[^>]*>/g, " ");

const ARTICLE_HTML_OPTIONS = {
  allowedTags: [
    "a", "b", "blockquote", "br", "code", "del", "em", "figcaption", "figure", "h2",
    "h3", "h4", "hr", "i", "img", "li", "ol", "p", "pre", "s", "strong", "table",
    "tbody", "td", "th", "thead", "tr", "u", "ul",
  ],
  allowedAttributes: {
    a: ["href", "target", "rel"],
    img: ["src", "alt", "title", "width", "height", "loading"],
    td: ["colspan", "rowspan"],
    th: ["colspan", "rowspan", "scope"],
  },
  allowedSchemes: ["https", "http", "mailto", "tel"],
  allowedSchemesByTag: {
    img: ["https", "http"],
  },
  transformTags: {
    a: sanitizeHtml.simpleTransform("a", { rel: "noopener noreferrer" }),
  },
};

function sanitizeBlock(html) {
  return sanitizeHtml(html, ARTICLE_HTML_OPTIONS);
}

const IMAGE_TYPES = { png: "png", jpeg: "jpg", jpg: "jpg", webp: "webp", gif: "gif" };

async function saveImage(dataUrl) {
  const match = String(dataUrl).match(/^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/i);
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const ext = IMAGE_TYPES[mime];
  if (!ext) return null;
  const encoded = match[2];
  const buffer = Buffer.from(encoded, "base64");
  if (!buffer.length || buffer.length > 8 * 1024 * 1024) return null;
  if (buffer.toString("base64") !== encoded) return null;
  const signatures = {
    png: buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    jpeg: buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff,
    jpg: buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff,
    gif: ["GIF87a", "GIF89a"].includes(buffer.toString("ascii", 0, 6)),
    webp: buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP",
  };
  if (!signatures[mime]) return null;
  await mkdir(UPLOADS_DIR, { recursive: true });
  const name = `${randomUUID()}.${ext}`;
  await writeFile(path.join(UPLOADS_DIR, name), buffer);
  return `/uploads/${name}`;
}

const str = (value, max = Infinity) => String(value ?? "").trim().slice(0, max);

// Direct publishing through this API is reserved for trusted integrations:
// the shared EDITORIAL_API_TOKEN must be configured and sent as a Bearer
// token. Journalists and editors file through the app's review queue.
const EDITORIAL_API_TOKEN = process.env.EDITORIAL_API_TOKEN ?? "";

app.post("/api/articles", async (req, res) => {
  if (
    !EDITORIAL_API_TOKEN ||
    req.headers.authorization !== `Bearer ${EDITORIAL_API_TOKEN}`
  ) {
    return res
      .status(403)
      .json({ error: "Story creation requires editorial API credentials." });
  }
  const input = req.body ?? {};
  const field = (name, max) => str(input[name], max);
  const title = field("title", 200);
  const section = field("section");
  const dek = field("dek", 300);
  const author = field("author", 80);
  const city = field("city", 80);
  const lead = field("lead", 600);
  // The editor sends top-level HTML blocks; the lead is prepended as a plain paragraph.
  const blocks = (Array.isArray(input.body) ? input.body : [])
    .slice(0, 60)
    .map((block) => sanitizeBlock(str(block, 20000)))
    .filter((block) => stripHtml(block).trim());

  if (title.length < 10) {
    return res.status(400).json({ error: "Give the story a headline between 10 and 200 characters." });
  }
  const desk = await collections.sections.findOne(
    { slug: section, parent: null },
    { projection: { _id: 1 } },
  );
  if (!desk) {
    return res.status(400).json({ error: "Choose a desk for the story." });
  }
  // A subsection must belong to the chosen section and be active.
  const subsection = field("subsection");
  let subsectionId;
  if (subsection) {
    const sub = await collections.sections.findOne(
      { parent: desk._id, slug: subsection },
      { projection: { _id: 1 } },
    );
    if (!sub) {
      return res
        .status(400)
        .json({ error: "The chosen subsection doesn't belong to the selected section." });
    }
    subsectionId = sub._id;
  }
  if (dek.length < 10) {
    return res.status(400).json({ error: "Write a standfirst between 10 and 300 characters." });
  }
  if (!author) {
    return res.status(400).json({ error: "Add a byline." });
  }
  if (!city) {
    return res.status(400).json({ error: "Add a dateline city." });
  }
  if (lead.length < 30) {
    return res.status(400).json({
      error:
        "Write a lead paragraph of 30 to 600 characters answering who, what, where, when, why and how.",
    });
  }
  if (!blocks.length) {
    return res.status(400).json({ error: "Add at least one body block after the lead." });
  }

  // A custom slug is honoured but still normalized and de-duplicated.
  const base = slugify(str(input.slug, 200)) || slugify(title) || "story";
  let slug = base;
  for (let n = 2; await collections.articles.findOne({ slug }, { projection: { _id: 1 } }); n += 1) {
    slug = `${base}-${n}`;
  }

  const tags = (Array.isArray(input.tags) ? input.tags : [])
    .map((tag) => str(tag, 40))
    .filter(Boolean)
    .slice(0, 8);

  // Article type — validated against the taxonomy whitelist; bad or missing
  // values fall back to "news".
  const articleType = isArticleType(input.articleType) ? input.articleType : "news";
  const sponsored = Boolean(input.sponsored);

  const topics = (Array.isArray(input.topics) ? input.topics : [])
    .map((topic) => str(topic, 40).toLowerCase().replace(/\s+/g, "-"))
    .filter(Boolean)
    .slice(0, 10);

  // Related sections: sibling desks the story also appears under. The
  // primary desk can't be related, and every entry must be a real section.
  const relatedSlugs = [
    ...new Set(
      (Array.isArray(input.relatedSections) ? input.relatedSections : [])
        .map((slug) => str(slug, 80))
        .filter((slug) => slug && slug !== section),
    ),
  ].slice(0, 6);
  const relatedDocs = relatedSlugs.length
    ? await collections.sections
        .find({ parent: null, slug: { $in: relatedSlugs } })
        .project({ slug: 1 })
        .toArray()
    : [];
  const relatedSections = relatedDocs.map((doc) => doc.slug);
  const relatedSectionIds = relatedDocs.map((doc) => doc._id);

  // Related subsections: {section, slug} pairs — each must live under the
  // declared (related) section.
  const relatedSubPicks = (Array.isArray(input.relatedSubsections) ? input.relatedSubsections : [])
    .map((pick) => ({ section: str(pick?.section, 80), slug: str(pick?.slug, 80) }))
    .filter((pick) => pick.section && pick.slug && relatedSections.includes(pick.section))
    .slice(0, 12);
  const relSubParents = relatedSubPicks.length
    ? await collections.sections
        .find({ parent: null, slug: { $in: relatedSubPicks.map((p) => p.section) } })
        .project({ slug: 1 })
        .toArray()
    : [];
  const relParentIds = new Map(relSubParents.map((doc) => [doc.slug, doc._id]));
  const relSubDocs = relatedSubPicks.length
    ? await collections.sections
        .find({
          parent: { $in: [...relParentIds.values()] },
          slug: { $in: relatedSubPicks.map((p) => p.slug) },
        })
        .project({ parent: 1, slug: 1 })
        .toArray()
    : [];
  const relParentById = new Map([...relParentIds].map(([slug, id]) => [String(id), slug]));
  const relatedSubsections = relSubDocs.map((doc) => ({
    id: doc._id,
    section: relParentById.get(String(doc.parent)) ?? "",
    slug: doc.slug,
  })).filter((pick) => pick.section);
  const relatedSubsectionIds = relatedSubsections.map((pick) => pick.id);

  // Locations: id picks resolved against the static catalogue fields the app
  // validates — the API stores the structured picks as submitted.
  const locations = (Array.isArray(input.locations) ? input.locations : [])
    .map((pick) => {
      const out = {};
      for (const key of ["countryId", "stateId", "cityId", "regionId"]) {
        const value = str(pick?.[key], 80);
        if (value) out[key] = value;
      }
      const district = str(pick?.district, 80);
      if (district) out.district = district;
      return Object.keys(out).length ? out : null;
    })
    .filter(Boolean)
    .slice(0, 10);

  // Optional editorial series.
  const seriesSlug = str(input.series, 80);
  const seriesDoc = seriesSlug
    ? await collections.series.findOne(
        { slug: seriesSlug, active: { $ne: false } },
        { projection: { name: 1 } },
      )
    : null;
  if (seriesSlug && !seriesDoc) {
    return res.status(400).json({ error: "That series doesn't exist." });
  }

  const sources = (Array.isArray(input.sources) ? input.sources : [])
    .map((source) => ({ label: str(source?.label, 120), url: str(source?.url, 500) }))
    .filter((source) => source.label && /^https?:\/\//i.test(source.url))
    .slice(0, 8);

  const picked = (Array.isArray(input.related) ? input.related : []).map((s) => str(s, 200));
  const related = picked.length
    ? (
        await collections.articles
          .find({ slug: { $in: picked } }, { projection: { slug: 1 } })
          .toArray()
      )
        .map((doc) => doc.slug)
        .filter((s) => s !== slug)
        .slice(0, 3)
    : [];

  const seoInput = input.seo ?? {};
  const seo = {
    ...(str(seoInput.title, 70) ? { title: str(seoInput.title, 70) } : {}),
    ...(str(seoInput.description, 160) ? { description: str(seoInput.description, 160) } : {}),
  };

  // A future date schedules the story; anything else publishes immediately.
  const requested = new Date(input.publishAt);
  const publishedAt =
    !Number.isNaN(requested.getTime()) && requested > new Date() ? requested : new Date();
  const status = publishedAt > new Date() ? "scheduled" : "published";

  const image =
    typeof input.image === "string" && /^https?:\/\//i.test(input.image)
      ? str(input.image, 1000)
      : await saveImage(input.image?.data);

  // Breaking stories lead the live ticker, ahead of previously flagged items.
  let tickerOrder;
  if (input.breaking) {
    const [first] = await collections.articles
      .find({ tickerOrder: { $exists: true } }, { projection: { tickerOrder: 1 } })
      .sort({ tickerOrder: 1 })
      .limit(1)
      .toArray();
    tickerOrder = (first?.tickerOrder ?? 1) - 1;
  }

  const words = stripHtml(blocks.join(" ")).split(/\s+/).filter(Boolean).length;
  const body = [`<p>${escapeText(lead)}</p>`, ...blocks];
  const quality = await validateArticleForPublish({
    title,
    body,
    isHumanReviewed: input.isHumanReviewed === true,
  });
  if (!quality.ok) {
    return res.status(422).json({
      error: "Article quality validation failed.",
      errors: quality.errors,
    });
  }
  const inserted = await collections.articles.insertOne({
    slug,
    section,
    sectionId: desk._id,
    ...(subsectionId ? { subsection, subsectionId } : {}),
    title,
    dek,
    author,
    city,
    tags,
    topics,
    sources,
    related,
    articleType,
    sponsored,
    commentsEnabled: input.commentsEnabled !== false,
    commentModeration:
      input.commentModeration === "pre" || input.commentModeration === "post"
        ? input.commentModeration
        : "inherit",
    commentCount: 0,
    relatedSections,
    relatedSectionIds,
    relatedSubsections: relatedSubsections.map(({ section: sec, slug: subSlug }) => ({ section: sec, slug: subSlug })),
    relatedSubsectionIds,
    ...(locations.length ? { locations } : {}),
    ...(seriesDoc
      ? { seriesId: seriesDoc._id, seriesSlug, seriesName: seriesDoc.name }
      : {}),
    seo,
    image,
    sourceType: "staff",
    isHumanReviewed: input.isHumanReviewed === true,
    noindex: false,
    status,
    breaking: Boolean(input.breaking),
    reads: 0,
    readMinutes: Math.max(1, Math.round(words / 60)),
    body,
    publishedAt,
    revisions: [{ savedAt: new Date(), title, dek, lead, body, section, tags, author, city }],
    // Stamped as an approved API publish so the story reads consistently in
    // the editorial dashboards; the event below records the override.
    review: {
      status,
      revision: 1,
      submittedAt: new Date(),
      decidedAt: new Date(),
      decidedBy: "editorial-api",
      publishedAt: publishedAt <= new Date() ? publishedAt : undefined,
      scheduledFor: publishedAt > new Date() ? publishedAt : undefined,
    },
    ...(tickerOrder !== undefined ? { tickerOrder } : {}),
  });
  await collections.approvalEvents.insertOne({
    articleId: inserted.insertedId,
    slug,
    rev: 1,
    prevStatus: "draft",
    newStatus: status,
    action: "publish_now",
    actorId: "editorial-api",
    actorRole: "service",
    actorName: "Editorial API",
    note: "Published via the editorial API (shared-token integration).",
    at: new Date(),
  });
  res.status(201).json({ slug, status });
});

app.post("/api/subscribe", async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: "Enter a valid email address." });
  }

  try {
    await collections.subscribers.updateOne(
      { email },
      { $setOnInsert: { email, subscribedAt: new Date() } },
      { upsert: true },
    );
  } catch (error) {
    // Two simultaneous sign-ups for one address: the other request already saved it.
    if (error.code !== 11000) throw error;
  }
  res.status(201).json({ ok: true });
});

registerPushRoutes(app);
registerDiscoveryRoutes(app);
registerCommentRoutes(app, { collections, db });
registerAiRoutes(app);
app.use("/api/sports/football-videos", footballVideosRouter);
app.use("/api/sports/football", footballVideosRouter);
app.use("/api/sports", sportsRouter);

app.use((req, res) => res.status(404).json({ error: "Not found" }));
app.use((error, req, res, _next) => {
  const status = Number(error?.status) || 500;
  if (status >= 500) console.error("[api]", error);
  res.status(status).json({ error: error?.message || "Request failed" });
});

async function initialiseRuntime() {
  try {
    if (!server) {
      server = app.listen(PORT, () => {
        console.log(`News API listening on http://localhost:${PORT}`);
      });
      server.once("error", (error) => {
        ready = false;
        startupFailed = true;
        server = null;
        console.error("[server] listen failed:", error);
      });
    }

    await connect();
    if ((await collections.articles.estimatedDocumentCount()) === 0) {
      await seed();
      console.log("Empty database: seeded sample sections.");
    }
    // Older databases only carry the original desks; upsert the canonical
    // section/subsection tree so new categories appear without touching
    // stored stories or admin-made edits.
    await seedCategories();
    if (!server) throw new Error("HTTP server failed to start.");
    ready = true;
    startupFailed = false;
  } catch (error) {
    ready = false;
    startupFailed = true;
    console.error("[server] startup failed:", error);
  } finally {
    if (!ready) startupPromise = null;
  }
}

// Idempotent startup: Hostinger's require-based loader, npm start, serverless
// imports and health-check retries all share the same in-flight bootstrap.
export function start() {
  startupPromise ??= initialiseRuntime();
  return startupPromise;
}

export const isReady = () => ready;

void start().catch((error) => {
  console.error("[server] fatal startup error:", error);
  process.exitCode = 1;
});

// Graceful shutdown: stop accepting requests, let in-flight ones finish,
// then close the Mongo pool so Atlas releases the sockets immediately
// instead of holding them until TCP timeout.
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    console.log(`[server] ${signal} received — shutting down`);
    const force = setTimeout(() => process.exit(1), 10_000);
    force.unref();
    const finish = () => {
      clearTimeout(force);
      void Promise.all([closeMongo(), closeSportsConfig()]).finally(() => process.exit(0));
    };
    if (server) server.close(finish);
    else finish();
  });
}

export default app;
