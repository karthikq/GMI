import type { WebStory } from "./webStories";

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
  if (url.startsWith("/") && !url.startsWith("//") && !url.includes("\\")) return url;
  try {
    return new URL(url).protocol === "https:" ? url : undefined;
  } catch {
    return undefined;
  }
}

export function storySlug(value: string): string {
  return value.normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 120);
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

const SITE_NAME = "Good Morning Indian";

export function renderAmpStory(story: WebStory, options: { preview?: boolean } = {}): string {
  const storyUrl = canonical(`/web-stories/${story.slug}`);
  const poster = ampUrl(story.posters.portrait);
  const logo = ampUrl(story.publisherLogo);
  const pageHtml = story.slides.map((slide) => {
    const bg = slide.background;
    const backgroundStyle = bg.type === "gradient"
      ? `background:linear-gradient(145deg,${bg.gradientStart},${bg.gradientEnd})`
      : bg.type === "color" ? `background:${bg.color}` : "";
    const background = bg.type === "image"
      ? `<amp-img src="${esc(ampUrl(bg.src!))}" alt="${esc(bg.alt)}" width="720" height="1280" layout="fill"></amp-img>`
      : bg.type === "video"
        ? `<amp-video src="${esc(ampUrl(bg.src!))}" poster="${esc(ampUrl(bg.poster || poster))}" width="720" height="1280" layout="fill" autoplay loop muted>${bg.captions ? `<track kind="captions" src="${esc(ampUrl(bg.captions))}" srclang="en" label="Captions">` : ""}</amp-video>`
        : "";
    const elements = [...slide.elements].sort((a, b) => a.zIndex - b.zIndex).map((element) => {
      const style = `left:${element.x}%;top:${element.y}%;width:${element.width}%;height:${element.height}%;z-index:${element.zIndex}`;
      const animation = element.animation
        ? ` animate-in="${element.animation}" animate-in-delay="${element.animationDelay ?? 0}ms" animate-in-duration="${element.animationDuration ?? 500}ms"`
        : "";
      if (element.type === "text") {
        const backdrop = element.backdropGradient === "bottom"
          ? ";background:linear-gradient(to top,rgba(0,0,0,.78),transparent)"
          : element.backdropGradient === "top"
            ? ";background:linear-gradient(to bottom,rgba(0,0,0,.78),transparent)"
            : "";
        return `<div class="story-text" style="${style};font-family:${element.fontFamily};font-size:${element.fontSize}px;font-weight:${element.fontWeight};color:${element.color};text-align:${element.align}${backdrop}"${animation}>${esc(element.text).replace(/\n/g, "<br>")}</div>`;
      }
      if (element.type === "image") {
        return `<div class="story-image-layer" style="${style}"${animation}><amp-img src="${esc(ampUrl(element.src!))}" alt="${esc(element.alt)}" width="720" height="720" layout="fill" style="object-position:${element.imagePositionX ?? 50}% ${element.imagePositionY ?? 50}%"></amp-img>${element.attribution ? `<span class="story-credit">${esc(element.attribution)}</span>` : ""}</div>`;
      }
      return `<div class="story-shape ${element.shape}" style="${style};background:${element.fill}"${animation} aria-hidden="true"></div>`;
    }).join("");
    const related = slide.relatedArticle
      ? `<amp-story-page-outlink layout="nodisplay"><a href="${esc(canonical(`/article/${slide.relatedArticle}`))}">Read the related article</a></amp-story-page-outlink>`
      : "";
    const pageBackdrop = slide.backdrop === "bottom"
      ? '<div class="story-backdrop" style="background:linear-gradient(to top,rgba(0,0,0,.68),transparent)"></div>'
      : slide.backdrop === "top"
        ? '<div class="story-backdrop" style="background:linear-gradient(to bottom,rgba(0,0,0,.68),transparent)"></div>'
        : "";
    const attribution = bg.attribution
      ? `<span class="story-credit">${esc(bg.attribution)}</span>`
      : "";
    return `<amp-story-page id="page-${esc(slide.id)}" aria-label="${esc(slide.accessibility?.label || slide.accessibility?.description || story.title)}" auto-advance-after="${slide.duration}s"><amp-story-grid-layer template="fill"><div class="story-background" style="${backgroundStyle}">${background}</div></amp-story-grid-layer><amp-story-grid-layer template="fill"><div class="story-canvas">${pageBackdrop}${elements}${attribution}</div></amp-story-grid-layer>${related}</amp-story-page>`;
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
  const poppinsFont = story.slides.some((slide) =>
    slide.elements.some((element) => element.type === "text" && element.fontFamily === "Poppins"),
  )
    ? '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700;800&amp;display=swap">'
    : "";
  return `<!doctype html>
<html amp lang="${esc(story.language)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,minimum-scale=1,initial-scale=1">
<link rel="canonical" href="${canonicalUrl}">
${poppinsFont}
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
<script type="application/ld+json">${structured}</script>
<style amp-boilerplate>body{-webkit-animation:-amp-start 8s steps(1,end) 0s 1 normal both;-moz-animation:-amp-start 8s steps(1,end) 0s 1 normal both;-ms-animation:-amp-start 8s steps(1,end) 0s 1 normal both;animation:-amp-start 8s steps(1,end) 0s 1 normal both}@-webkit-keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}@-moz-keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}@-ms-keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}@-o-keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}@keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}</style><noscript><style amp-boilerplate>body{-webkit-animation:none;-moz-animation:none;-ms-animation:none;animation:none}</style></noscript>
<style amp-custom>html,body{margin:0;width:100%;height:100%;font-family:Arial,sans-serif}.story-background{position:absolute;inset:0}.story-canvas{position:absolute;inset:0}.story-backdrop{position:absolute;inset:0;z-index:0;pointer-events:none}.story-text,.story-image-layer,.story-shape{position:absolute;box-sizing:border-box}.story-text{display:flex;align-items:center;line-height:1.15;text-shadow:0 2px 6px rgba(0,0,0,.4);overflow-wrap:anywhere}.story-image-layer amp-img{object-fit:cover}.story-shape.rectangle{border-radius:8px}.story-shape.circle{border-radius:50%}.story-shape.line{height:2px}.story-credit{position:absolute;right:2%;bottom:2%;z-index:20;color:#fff;font:10px Arial,sans-serif;text-shadow:0 1px 3px #000}.amp-story-page-outlink{font-family:Arial,sans-serif}.story-related{color:#fff}.amp-story-page{background:#171717}</style>
</head>
<body>
<amp-story standalone title="${esc(story.title)}" publisher="${esc(SITE_NAME)}" publisher-logo-src="${esc(logo)}" poster-portrait-src="${esc(poster)}">
${pageHtml}
<amp-analytics>
<script type="application/json">{"requests":{"event":"${esc(analyticsEndpoint)}&event=\${eventName}&slide=\${storyPageId}&source=\${DOCUMENT_REFERRER}"},"triggers":{"storyView":{"on":"story-open","request":"event","vars":{"eventName":"view"}},"slideView":{"on":"story-page-visible","request":"event","vars":{"eventName":"slide"}},"complete":{"on":"story-end","request":"event","vars":{"eventName":"complete"}},"relatedArticleClick":{"on":"story-page-outlink-tap","request":"event","vars":{"eventName":"related-click"}}}}</script>
</amp-analytics>
</amp-story>
</body>
</html>`;
}
