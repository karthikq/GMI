import type { WebStory } from "./webStories";
import {
  resolveStoryRenderModel,
  storyDesignUnitsToVh,
  STORY_CANVAS_HEIGHT,
  STORY_CANVAS_WIDTH,
  STORY_CREDIT_FONT_SIZE,
  storyGoogleFontsUrl,
  storyFontFamiliesForText,
} from "./webStoryRendering.ts";

export const STORY_TEMPLATES = [
  "Breaking News",
  "News Explainer",
  "Top 5 Facts",
  "Timeline",
  "Market Update",
  "Company Announcement",
  "Health and Wellness",
  "Sports Highlights",
  "Entertainment",
  "Science and Technology",
  "Travel",
  "Weather Update",
  "Photo Story",
] as const;

export function templateSlideHeadings(template: string): string[] {
  const headings: Record<string, string[]> = {
    "Breaking News": ["What happened?", "What is confirmed so far?", "What happens next?"],
    "News Explainer": ["The background", "The key facts", "What it means"],
    "Top 5 Facts": ["Fact one", "Fact two", "Fact three", "Fact four", "Fact five"],
    Timeline: ["The beginning", "What changed?", "Where things stand"],
    "Market Update": ["Market snapshot", "What moved prices?", "What to watch"],
    "Company Announcement": ["The announcement", "Key details", "What happens next"],
    "Health and Wellness": ["What to know", "Evidence and context", "Practical takeaways"],
    "Sports Highlights": ["The moment", "Key performances", "What comes next"],
    Entertainment: ["The headline", "The people and details", "What fans should know"],
    "Science and Technology": ["The discovery", "How it works", "Why it matters"],
    Travel: ["The destination", "What to experience", "Plan your visit"],
    "Weather Update": ["The forecast", "Areas affected", "Safety and next updates"],
    "Photo Story": ["The scene", "A closer look", "The wider context"],
  };
  return headings[template] ?? headings["Breaking News"];
}

export function safeStoryUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 2048) return undefined;
  const url = value.trim();
  if (url.startsWith("/") && !url.startsWith("//") && !url.includes("\\") && !/[\u0000-\u001f]/.test(url)) {
    return url;
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function storySlug(value: string): string {
  return value.normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 120);
}

export function storySlugForInput(value: unknown, title: string): string {
  const provided = typeof value === "string" ? value.trim().toLowerCase() : "";
  return provided || storySlug(title);
}

export function prepareStoryPreviewInput(input: unknown): Record<string, unknown> | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  const title = typeof raw.title === "string" && raw.title.trim()
    ? raw.title.trim().slice(0, 110)
    : "Untitled Web Story";
  const deskSlug = typeof raw.deskSlug === "string" && /^[a-z0-9][a-z0-9-]{0,119}$/.test(raw.deskSlug)
    ? raw.deskSlug
    : "preview";
  const posters = raw.posters && typeof raw.posters === "object"
    ? raw.posters as Record<string, unknown>
    : {};

  return {
    ...raw,
    title,
    slug: storySlug(title),
    description: typeof raw.description === "string" && raw.description.trim()
      ? raw.description.trim().slice(0, 300)
      : "Web Story preview",
    deskId: typeof raw.deskId === "string" && raw.deskId.trim() && raw.deskId.length <= 100
      ? raw.deskId
      : "preview",
    deskSlug,
    posters: {
      portrait: safeStoryUrl(posters.portrait) ?? "/logo.png",
      square: safeStoryUrl(posters.square) ?? "/logo.png",
      landscape: safeStoryUrl(posters.landscape) ?? "/logo.png",
    },
    publisherLogo: safeStoryUrl(raw.publisherLogo) ?? "/logo.png",
  };
}

function esc(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]!);
}

function canonical(path: string): string {
  return `${(process.env.SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
}

function ampUrl(value: string): string {
  return value.startsWith("/") ? canonical(value) : value;
}

function cssUrl(value: string): string {
  return `url("${ampUrl(value).replace(/\\/g, "\\\\").replace(/"/g, "\\\"").replace(/[\r\n\f]/g, "")}")`;
}

const SITE_NAME = "Good Morning Indian";
type AmpValidationIssue = { line: number; col: number; message: string };

export function formatAmpValidationErrors(html: string, issues: AmpValidationIssue[]): string[] {
  const pathsByLine: string[] = [];
  let currentPath = "";
  html.split(/\r?\n/).forEach((line, index) => {
    const marker = line.match(/<!-- AMP_VALIDATION_PATH:([^ ]+) -->/);
    if (marker) currentPath = decodeURIComponent(marker[1]);
    pathsByLine[index + 1] = currentPath;
  });
  return issues.map((issue) => {
    const path = pathsByLine[issue.line];
    return `${path ? `${path} — ` : ""}Line ${issue.line}, column ${issue.col}: ${issue.message}`;
  });
}

export function renderAmpStory(story: WebStory, options: {
  preview?: boolean;
  debug?: boolean;
  validationPaths?: boolean;
  storyAds?: { adClient: string; adSlot: string };
} = {}): string {
  const storyUrl = canonical(`/web-stories/${story.slug}`);
  const poster = ampUrl(story.posters.portrait);
  const logo = ampUrl(story.publisherLogo);
  const debug = options.preview === true && options.debug === true && process.env.NODE_ENV !== "production";
  const validationPath = (path: string) => options.validationPaths
    ? `\n<!-- AMP_VALIDATION_PATH:${encodeURIComponent(path)} -->\n`
    : "";
  const pageHtml = story.slides.map((slide, slideIndex) => {
    const slidePath = `Slide ${slideIndex + 1}`;
    const model = resolveStoryRenderModel(slide);
    const bg = model.background;
    const backgroundStyle = bg.type === "gradient"
      ? `background:linear-gradient(145deg,${esc(bg.gradientStart)},${esc(bg.gradientEnd)})`
      : bg.type === "color" || bg.type === "image" ? `background:${bg.color || "#171717"}` : "";
    const imageBackgroundStyle = bg.type === "image"
      ? `background-image:${cssUrl(bg.src!)};background-size:${bg.fit ?? "cover"};background-position:${bg.positionX ?? 50}% ${bg.positionY ?? 50}%`
      : "";
    const background = bg.type === "video"
      ? `<amp-video src="${esc(ampUrl(bg.src!))}" poster="${esc(ampUrl(bg.poster || poster))}" width="720" height="1280" layout="fill" autoplay loop muted style="object-fit:${bg.fit ?? "cover"};object-position:${bg.positionX ?? 50}% ${bg.positionY ?? 50}%">${bg.captions ? `<track kind="captions" src="${esc(ampUrl(bg.captions))}" srclang="en" label="Captions">` : ""}</amp-video>`
      : "";
    const backgroundAccessibility = bg.type === "image"
      ? bg.alt ? `role="img" aria-label="${esc(bg.alt)}"` : 'aria-hidden="true"'
      : "";
    const elements = model.elements.map((renderElement, elementIndex) => {
      const { source: element, bounds } = renderElement;
      const elementPath = `${slidePath} > ${element.type} layer ${elementIndex + 1} (${element.id})`;
      const located = (markup: string) => `${validationPath(elementPath)}${markup}`;
      const style = `left:${bounds.x}%;top:${bounds.y}%;width:${bounds.width}%;height:${bounds.height}%;z-index:${renderElement.zIndex}`;
      const animation = element.animation
        ? ` animate-in="${element.animation}" animate-in-delay="${element.animationDelay ?? 0}ms" animate-in-duration="${element.animationDuration ?? 500}ms"`
        : "";
      if (element.type === "text") {
        const text = renderElement.text!;
        const backdrop = text.backdropGradient === "bottom"
          ? ";background:linear-gradient(to top,rgba(0,0,0,.78),transparent)"
          : text.backdropGradient === "top"
            ? ";background:linear-gradient(to bottom,rgba(0,0,0,.78),transparent)"
            : "";
        return located(`<div class="story-text" style="${style};font-family:${esc(text.fontStack)};font-size:${text.ampFontSizeVh}vh;font-weight:${text.fontWeight};line-height:${text.lineHeight};letter-spacing:${text.ampLetterSpacingEm}em;padding:${text.ampPaddingEm}em;opacity:${renderElement.opacity};transform:rotate(${renderElement.rotation}deg);color:${esc(text.color)};text-align:${text.align};text-shadow:${text.ampShadow}${backdrop}"${animation}>${esc(text.value)}</div>`);
      }
      if (element.type === "image") {
        const image = renderElement.image!;
        if (image.placeholder) {
          return located(`<div class="story-image-layer story-image-placeholder" style="${style};opacity:${renderElement.opacity};transform:rotate(${renderElement.rotation}deg);border-radius:${image.ampBorderRadiusVh}vh" role="img" aria-label="${esc(image.alt || "Image placeholder — add media in the editor")}">Add image in editor</div>`);
        }
        return located(`<div class="story-image-layer" style="${style};opacity:${renderElement.opacity};transform:rotate(${renderElement.rotation}deg);border-radius:${image.ampBorderRadiusVh}vh" ${animation}><amp-img src="${esc(ampUrl(image.src))}" alt="${esc(image.alt)}" width="720" height="720" layout="fill" style="object-fit:${image.fit};object-position:${image.positionX}% ${image.positionY}%"></amp-img>${image.attribution ? `<span class="story-credit">${esc(image.attribution)}</span>` : ""}</div>`);
      }
      const shape = renderElement.shape!;
      const borderRadius = shape.type === "circle" || shape.type === "ellipse" ? "50%" : shape.type === "line" ? "0" : `${shape.ampBorderRadiusVh}vh`;
      const innerRadius = shape.type === "circle" || shape.type === "ellipse"
        ? "50%"
        : shape.type === "line" ? "0" : `${Math.max(0, shape.ampBorderRadiusVh - shape.ampBorderWidthVh)}vh`;
      const clipPath = shape.clipPath ? `;clip-path:${shape.clipPath}` : "";
      return located(`<div class="story-shape ${shape.type}" style="${style};background:${shape.borderWidth > 0 ? esc(shape.borderColor) : "transparent"};opacity:${renderElement.opacity};transform:rotate(${renderElement.rotation}deg);border-radius:${borderRadius}${clipPath}"${animation} aria-hidden="true"><div style="position:absolute;top:${shape.ampBorderWidthVh}vh;right:${shape.ampBorderWidthVh}vh;bottom:${shape.ampBorderWidthVh}vh;left:${shape.ampBorderWidthVh}vh;background:${esc(shape.fill)};opacity:${shape.fillOpacity};border-radius:${innerRadius}${clipPath}"></div></div>`);
    }).join("");
    const debugBounds = debug ? model.elements.map(({ source, bounds }) =>
      `<div class="story-debug-bounds" style="left:${bounds.x}%;top:${bounds.y}%;width:${bounds.width}%;height:${bounds.height}%"><span>${esc(source.id)} · ${bounds.x},${bounds.y} · ${bounds.width}×${bounds.height}%</span></div>`,
    ).join("") : "";
    const related = slide.relatedArticle
      ? `<amp-story-page-outlink layout="nodisplay"><a href="${esc(canonical(`/article/${slide.relatedArticle}`))}">Read the related article</a></amp-story-page-outlink>`
      : "";
    const pageBackdrop = model.backdrop === "bottom"
      ? '<div class="story-backdrop" style="background:linear-gradient(to top,rgba(0,0,0,.68),transparent)"></div>'
      : model.backdrop === "top"
        ? '<div class="story-backdrop" style="background:linear-gradient(to bottom,rgba(0,0,0,.68),transparent)"></div>'
        : "";
    const attribution = bg.attribution
      ? `<span class="story-credit">${esc(bg.attribution)}</span>`
      : "";
    const debugLabel = debug
      ? `<div class="story-debug-label">Slide ${esc(slide.id)} · ${STORY_CANVAS_WIDTH}×${STORY_CANVAS_HEIGHT}</div>`
      : "";
    return `${validationPath(slidePath)}<amp-story-page id="page-${esc(slide.id)}" aria-label="${esc(slide.accessibility?.label || slide.accessibility?.description || story.title)}" auto-advance-after="${slide.duration}s">${validationPath(`${slidePath} > Background`)}<amp-story-grid-layer template="fill" style="width:100%;margin-left:0"><div class="story-background" style="${bg.type === "image" ? esc(imageBackgroundStyle) : backgroundStyle}" ${backgroundAccessibility}>${background}</div></amp-story-grid-layer>${validationPath(`${slidePath} > Canvas`)}<amp-story-grid-layer template="fill" style="width:100%;margin-left:0"><div class="story-canvas">${pageBackdrop}${elements}${attribution}${debugBounds}${debugLabel}</div></amp-story-grid-layer>${related}</amp-story-page>`;
  }).join("");
  const structured = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Article",
    headline: story.seo.title || story.title,
    description: story.seo.description || story.description,
    image: [poster, ampUrl(story.posters.square), ampUrl(story.posters.landscape)],
    datePublished: story.publishedAt?.toISOString(),
    dateModified: story.modifiedAt.toISOString(),
    author: { "@type": "Person", name: story.authorName },
    publisher: { "@type": "Organization", name: SITE_NAME, logo: { "@type": "ImageObject", url: logo } },
    mainEntityOfPage: storyUrl,
  }).replace(/</g, "\\u003c");
  const analyticsEndpoint = `${canonical("/api/web-stories/analytics")}?slug=${encodeURIComponent(story.slug)}`;
  const canonicalUrl = esc(storyUrl);
  const fontFamilies = new Set(story.slides.flatMap((slide) =>
    slide.elements
      .filter((element) => element.type === "text")
      .flatMap((element) => [
        element.fontFamily ?? "Newsreader",
        ...storyFontFamiliesForText(element.text ?? ""),
      ])
  ));
  const fontStylesheet = storyGoogleFontsUrl(fontFamilies);
  const ampFontStylesheet = fontStylesheet
    ? `<link rel="stylesheet" href="${esc(fontStylesheet)}">`
    : "";
  const storyAds = !options.preview &&
    options.storyAds &&
    /^ca-pub-\d{16}$/.test(options.storyAds.adClient) &&
    /^\d{1,20}$/.test(options.storyAds.adSlot)
    ? options.storyAds
    : null;
  const storyAdsMarkup = storyAds
    ? `<amp-story-auto-ads><script type="application/json">${JSON.stringify({
        "ad-attributes": {
          type: "adsense",
          "data-ad-client": storyAds.adClient,
          "data-ad-slot": storyAds.adSlot,
        },
      })}</script></amp-story-auto-ads>`
    : "";
  const storyAdsScript = storyAds
    ? '<script async custom-element="amp-story-auto-ads" src="https://cdn.ampproject.org/v0/amp-story-auto-ads-0.1.js"></script>'
    : "";
  return `<!doctype html>
<html amp lang="${esc(story.language)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,minimum-scale=1,initial-scale=1">
<link rel="canonical" href="${canonicalUrl}">
${ampFontStylesheet}
<title>${esc(story.seo.title || story.title)}</title>
<meta name="description" content="${esc(story.seo.description || story.description)}">
${options.preview ? '<meta name="robots" content="noindex,nofollow">' : ""}
<meta property="og:type" content="article">
<meta property="og:title" content="${esc(story.seo.title || story.title)}">
<meta property="og:description" content="${esc(story.seo.description || story.description)}">
<meta property="og:url" content="${canonicalUrl}">
<meta property="og:image" content="${esc(poster)}">
<script async src="https://cdn.ampproject.org/v0.js"></script>
<script async custom-element="amp-story" src="https://cdn.ampproject.org/v0/amp-story-1.0.js"></script>
<script async custom-element="amp-video" src="https://cdn.ampproject.org/v0/amp-video-0.1.js"></script>
<script async custom-element="amp-analytics" src="https://cdn.ampproject.org/v0/amp-analytics-0.1.js"></script>
${storyAdsScript}
<script type="application/ld+json">${structured}</script>
<style amp-boilerplate>body{-webkit-animation:-amp-start 8s steps(1,end) 0s 1 normal both;-moz-animation:-amp-start 8s steps(1,end) 0s 1 normal both;-ms-animation:-amp-start 8s steps(1,end) 0s 1 normal both;animation:-amp-start 8s steps(1,end) 0s 1 normal both}@-webkit-keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}@-moz-keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}@-ms-keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}@-o-keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}@keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}</style><noscript><style amp-boilerplate>body{-webkit-animation:none;-moz-animation:none;-ms-animation:none;animation:none}</style></noscript>
<style amp-custom>html,body{margin:0;width:100%;height:100%;font-family:Arial,sans-serif}.story-background{position:absolute;top:0;right:0;bottom:0;left:0;width:100%;height:100%}.story-canvas{position:absolute;top:0;right:0;bottom:0;left:0;width:100%;height:100%}.story-backdrop{position:absolute;top:0;right:0;bottom:0;left:0;width:100%;height:100%;z-index:0;pointer-events:none}.story-text,.story-image-layer,.story-shape{position:absolute;box-sizing:border-box}.story-text{display:flex;align-items:center;margin:0;overflow:hidden;white-space:pre-wrap;overflow-wrap:break-word}.story-image-layer{overflow:hidden}.story-image-layer amp-img{object-fit:cover}.story-image-placeholder{display:grid;place-items:center;border:1px dashed #fff8;background:#606060;color:#fff;font:600 1.2vh Arial,sans-serif}.story-credit{position:absolute;right:2%;bottom:2%;z-index:20;max-width:96%;color:#fff;font-family:Arial,sans-serif;font-size:${storyDesignUnitsToVh(STORY_CREDIT_FONT_SIZE)}vh;line-height:1.2;text-align:right;text-shadow:0 ${1 / STORY_CREDIT_FONT_SIZE}em ${3 / STORY_CREDIT_FONT_SIZE}em #000}.story-debug-bounds{position:absolute;z-index:9998;box-sizing:border-box;border:1px dashed #ff00ff;pointer-events:none}.story-debug-bounds span{position:absolute;top:0;left:0;padding:2px;background:#a000a0;color:#fff;font:10px/1.2 monospace;white-space:nowrap}.story-debug-label{position:absolute;top:1%;left:1%;z-index:9999;padding:2px 4px;background:#000b;color:#fff;font:10px/1.2 monospace;pointer-events:none}.amp-story-page-outlink{font-family:Arial,sans-serif}.story-related{color:#fff}.amp-story-page{background:#171717}</style>
</head>
<body>
<amp-story standalone title="${esc(story.title)}" publisher="${esc(SITE_NAME)}" publisher-logo-src="${esc(logo)}" poster-portrait-src="${esc(poster)}">
${storyAdsMarkup}
${pageHtml}
<amp-analytics>
<script type="application/json">{"requests":{"event":"${esc(analyticsEndpoint)}&event=\${eventName}&slide=\${storyPageId}&source=\${DOCUMENT_REFERRER}"},"triggers":{"storyView":{"on":"story-open","request":"event","vars":{"eventName":"view"}},"slideView":{"on":"story-page-visible","request":"event","vars":{"eventName":"slide"}},"complete":{"on":"story-end","request":"event","vars":{"eventName":"complete"}},"relatedArticleClick":{"on":"story-page-outlink-tap","request":"event","vars":{"eventName":"related-click"}}}}</script>
</amp-analytics>
</amp-story>
</body>
</html>`;
}
