import assert from "node:assert/strict";
import test from "node:test";
import amphtmlValidator from "amphtml-validator";
import {
  STORY_TEMPLATES,
  formatAmpValidationErrors,
  prepareStoryPreviewInput,
  renderAmpStory,
  safeStoryUrl,
  storySlugForInput,
  templateSlideHeadings,
} from "../src/lib/webStoryAmp.ts";
import {
  fitStoryCanvasScale,
  resolveStoryRenderModel,
  STORY_CANVAS_HEIGHT,
  STORY_CANVAS_WIDTH,
  storyFontFamiliesForText,
  storyGoogleFontsUrl,
} from "../src/lib/webStoryRendering.ts";
import { canPublishWebStory } from "../src/lib/webStoryPermissions.ts";
import {
  applyTemplateLayout,
  applyTemplateTheme,
  createTemplateSlide,
  createTemplateSlides,
  createTemplateSnapshot,
  STORY_LAYOUTS,
  STORY_TEMPLATE_REGISTRY,
  validateStoryTemplateSnapshot,
} from "../src/lib/webStoryTemplates.ts";

const storyFor = (template) => ({
  id: `test-${template.toLowerCase().replace(/[^a-z]+/g, "-")}`,
  title: `A safe ${template} story`,
  slug: `test-${template.toLowerCase().replace(/[^a-z]+/g, "-")}`,
  description: "A verified, accessible sample.",
  authorId: "test-author",
  authorName: "News Desk",
  deskId: "desk",
  deskSlug: "world",
  tags: [],
  language: "en",
  relatedArticleIds: [],
  posters: {
    portrait: "https://example.com/portrait.jpg",
    square: "https://example.com/square.jpg",
    landscape: "https://example.com/landscape.jpg",
  },
  publisherLogo: "https://example.com/logo.png",
  slides: [
    {
      id: "cover",
      order: 0,
      background: { type: "gradient", gradientStart: "#171717", gradientEnd: "#b5122b" },
      duration: 8,
      elements: [
        {
          id: "headline", type: "text", x: 8, y: 12, width: 84, height: 22, zIndex: 1,
          text: `A safe ${template} story`, fontFamily: "Newsreader", fontSize: 32, fontWeight: "700",
          color: "#ffffff", align: "left", animation: "fade-in", animationDelay: 0, animationDuration: 500,
        },
      ],
    },
    {
      id: "context",
      order: 1,
      background: { type: "color", color: "#171717" },
      duration: 8,
      elements: [{ id: "body", type: "text", x: 8, y: 20, width: 84, height: 30, zIndex: 1, text: "Verified sample context.", fontFamily: "Arial", fontSize: 22, fontWeight: "400", color: "#ffffff", align: "left" }],
    },
  ],
  seo: { title: `A safe ${template} story`, description: "A verified, accessible sample." },
  status: "published",
  featured: false,
  publishedAt: new Date("2026-01-01T00:00:00.000Z"),
  modifiedAt: new Date("2026-01-02T00:00:00.000Z"),
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  createdBy: "test-author",
  reviewComments: [],
  ampValidation: { status: "not-run", errors: [] },
  analytics: { views: 0, slideViews: 0, completions: 0, relatedArticleClicks: 0, slidesViewed: 0 },
});

test("all documented templates provide editable slide structures", () => {
  assert.equal(STORY_TEMPLATES.length, 13);
  for (const template of STORY_TEMPLATES) {
    const headings = templateSlideHeadings(template);
    assert.ok(headings.length >= 3, `${template} should provide multiple slides`);
    assert.ok(headings.every((heading) => heading.length > 0));
  }
});

test("the built-in template library has 26 unique editable designs and all layout presets", () => {
  assert.equal(STORY_TEMPLATE_REGISTRY.length, 26);
  assert.equal(new Set(STORY_TEMPLATE_REGISTRY.map(({ id }) => id)).size, 26);
  for (const id of [
    "the-editorial", "wanderlust", "breaking-now", "market-pulse", "future-forward", "lifestyle-journal",
    "cinema-noir", "game-day", "the-explainer", "the-archive", "earth-nature", "photo-essay",
    "campaign-tracker", "top-ten-countdown",
  ]) {
    assert.ok(STORY_TEMPLATE_REGISTRY.some((template) => template.id === id), `${id} should remain registered`);
  }
  assert.equal(STORY_LAYOUTS.length, 16);
  for (const template of STORY_TEMPLATE_REGISTRY) {
    const slides = createTemplateSlides(template, "A story headline");
    assert.ok(slides.length >= 3, `${template.name} should create multiple slides`);
    assert.ok(slides.every((slide) => slide.elements.length > 0 && slide.elements.every((element) =>
      ["text", "shape", "image"].includes(element.type),
    )));
    assert.ok(slides[0].elements.some((element) => element.type === "text" && element.text === "A story headline"));
    assert.ok(template.fontSizes.coverTitle <= 72);
    assert.ok(template.fontSizes.coverTitle * 1.5 >= 96);
  }
  assert.ok(new Set(STORY_TEMPLATE_REGISTRY.map(({ defaultSlideLayouts }) => defaultSlideLayouts[0])).size > 8);
});

test("the 12 additive editorial templates contain four editable, sample-marked slides each", () => {
  const expectedIds = [
    "box-office-card", "cast-dossier", "awards-tracker",
    "healthy-swap", "label-decoder", "pantry-prep",
    "mission-brief", "skywatching-window", "telescope-compare",
    "destination-deck", "transit-stay", "hidden-gems",
  ];
  const editorialTemplates = STORY_TEMPLATE_REGISTRY.filter(({ editorial }) => editorial);
  assert.equal(editorialTemplates.length, 12);
  assert.deepEqual(editorialTemplates.map(({ id }) => id), expectedIds);
  assert.deepEqual(
    Object.fromEntries(["Entertainment", "Did You Know", "Top 10 Lists", "Explainers", "Travel"].map((category) => [
      category,
      editorialTemplates.filter((template) => template.category === category).length,
    ])),
    { Entertainment: 3, "Did You Know": 4, "Top 10 Lists": 1, Explainers: 1, Travel: 3 },
  );

  for (const template of editorialTemplates) {
    const slides = createTemplateSlides(template);
    assert.equal(slides.length, 4, `${template.id} should create four real slides`);
    assert.equal(new Set(slides.map(({ id }) => id)).size, 4, `${template.id} slide IDs should be unique`);
    assert.ok(slides.every((slide) => slide.duration === 8 && slide.elements.length > 0));
    const elements = slides.flatMap(({ elements: slideElements }) => slideElements);
    assert.equal(new Set(elements.map(({ id }) => id)).size, elements.length, `${template.id} element IDs should be unique`);
    assert.ok(elements.some(({ type }) => type === "image"), `${template.id} should include editable media`);
    assert.ok(elements.some(({ type }) => type === "shape"), `${template.id} should include editable shapes`);
    assert.ok(slides.every((slide) => slide.elements.some((element) =>
      element.type === "text" && element.text === template.editorial.sampleNotice,
    )), `${template.id} should label each slide as sample content`);
    assert.equal(validateStoryTemplateSnapshot(createTemplateSnapshot(template))?.id, template.id);
  }
});

test("template application preserves slide identity, editorial content and uploaded media", () => {
  const template = STORY_TEMPLATE_REGISTRY.find(({ id }) => id === "wanderlust");
  assert.ok(template);
  const source = storyFor("Existing");
  source.slides[0].background = {
    type: "image", src: "https://example.com/background.jpg", alt: "Source image", attribution: "Photo desk",
  };
  source.slides[0].relatedArticle = "source-article";
  source.slides[0].elements.push({
    id: "inline-image", type: "image", src: "https://example.com/inline.jpg",
    alt: "Inline photograph", attribution: "Photographer", x: 10, y: 55, width: 40, height: 30, zIndex: 2,
  });
  const themed = applyTemplateTheme(source.slides, template);
  assert.equal(themed[0].id, source.slides[0].id);
  assert.equal(themed[0].order, source.slides[0].order);
  assert.equal(themed[0].relatedArticle, "source-article");
  assert.equal(themed[0].background.src, source.slides[0].background.src);
  assert.equal(themed[0].background.attribution, source.slides[0].background.attribution);
  assert.equal(themed[0].elements[0].id, "headline");
  assert.equal(themed[0].elements[0].text, source.slides[0].elements[0].text);
  assert.equal(themed[0].elements[1].src, "https://example.com/inline.jpg");
  assert.equal(themed[0].elements[1].attribution, "Photographer");

  const laidOut = applyTemplateLayout(themed[0], template, "cover");
  assert.equal(laidOut.id, source.slides[0].id);
  assert.ok(laidOut.elements.some((element) => element.id === "inline-image"));
  assert.equal(laidOut.elements.find((element) => element.id === "headline")?.text, source.slides[0].elements[0].text);
});

test("template snapshots are versioned and accepted only for registered templates", () => {
  const template = STORY_TEMPLATE_REGISTRY[0];
  const snapshot = createTemplateSnapshot(template);
  assert.equal(validateStoryTemplateSnapshot(snapshot).id, template.id);
  assert.equal(validateStoryTemplateSnapshot(snapshot).version, template.version);
  assert.equal(validateStoryTemplateSnapshot({
    ...snapshot,
    configuration: { ...snapshot.configuration, headingFont: "url(unsafe)" },
  }), null);
  assert.equal(validateStoryTemplateSnapshot({ ...snapshot, id: "unsafe-custom" }), null);
  const editorialTemplate = STORY_TEMPLATE_REGISTRY.find(({ editorial }) => editorial);
  assert.ok(editorialTemplate);
  const editorialSnapshot = createTemplateSnapshot(editorialTemplate);
  editorialSnapshot.configuration.editorial.slides = [];
  assert.equal(validateStoryTemplateSnapshot(editorialSnapshot), null);
});

test("all built-in template slides pass AMP Story validation", async () => {
  const validator = await amphtmlValidator.getInstance();
  for (const template of STORY_TEMPLATE_REGISTRY) {
    const story = storyFor(template.id);
    story.slides = createTemplateSlides(template, story.title);
    const result = validator.validateString(renderAmpStory(story), "AMP4STORY");
    assert.equal(result.status, "PASS", `${template.name}: ${result.errors.map((error) => error.message).join("; ")}`);
  }
  const template = STORY_TEMPLATE_REGISTRY[0];
  for (const layout of STORY_LAYOUTS) {
    const story = storyFor(`layout-${layout.id}`);
    story.slides = [createTemplateSlide(template, layout.id, 0, "A story headline")];
    const result = validator.validateString(renderAmpStory(story), "AMP4STORY");
    assert.equal(result.status, "PASS", `${layout.name}: ${result.errors.map((error) => error.message).join("; ")}`);
  }
});

test("story media URL policy rejects script and external HTTP schemes", () => {
  assert.equal(safeStoryUrl("javascript:alert(1)"), undefined);
  assert.equal(safeStoryUrl("http://example.com/image.jpg"), undefined);
  assert.equal(safeStoryUrl("//evil.example/image.jpg"), undefined);
  assert.equal(safeStoryUrl("https://example.com/image.jpg"), "https://example.com/image.jpg");
  assert.equal(safeStoryUrl("/media/image.jpg"), "/media/image.jpg");
});

test("story preview normalization supplies placeholders for incomplete draft metadata", () => {
  const draft = storyFor("Preview");
  const result = prepareStoryPreviewInput({
    title: "",
    slug: "",
    description: "",
    deskId: "",
    deskSlug: "",
    slides: draft.slides,
    posters: { portrait: "", square: "", landscape: "" },
    publisherLogo: "",
  });

  assert.ok(result);
  assert.equal(result.title, "Untitled Web Story");
  assert.equal(result.description, "Web Story preview");
  assert.equal(result.deskId, "preview");
  assert.equal(result.deskSlug, "preview");
  assert.deepEqual(result.posters, {
    portrait: "/logo.png",
    square: "/logo.png",
    landscape: "/logo.png",
  });
  assert.equal(result.publisherLogo, "/logo.png");
  assert.equal((result.slides).length, draft.slides.length);
});

test("only administrators can directly publish drafts or rejected Web Stories", () => {
  assert.equal(canPublishWebStory("draft", "admin"), true);
  assert.equal(canPublishWebStory("rejected", "admin"), true);
  assert.equal(canPublishWebStory("draft", "editor"), false);
  assert.equal(canPublishWebStory("draft", "journalist"), false);
  assert.equal(canPublishWebStory("pending", "admin"), false);
  assert.equal(canPublishWebStory("approved", "editor"), true);
});

test("every template's representative story renders valid AMP4STORY", async () => {
  const validator = await amphtmlValidator.getInstance();
  for (const template of STORY_TEMPLATES) {
    const document = renderAmpStory(storyFor(template));
    const result = validator.validateString(document, "AMP4STORY");
    assert.equal(result.status, "PASS", `${template}: ${result.errors.map((error) => error.message).join("; ")}`);
    assert.match(document, /<amp-story standalone/);
    assert.match(document, /<link rel="canonical"/);
    assert.match(document, /poster-portrait-src=/);
  }
});

test("AMP renderer validates image and captioned video slide media", async () => {
  const validator = await amphtmlValidator.getInstance();
  for (const background of [
    { type: "image", src: "https://example.com/background.jpg", alt: "A background", fit: "contain", positionX: 35, positionY: 60 },
    {
      type: "video",
      src: "https://example.com/clip.mp4",
      poster: "https://example.com/poster.jpg",
      captions: "https://example.com/captions.vtt",
      alt: "A video background",
    },
  ]) {
    const story = storyFor("Breaking News");
    story.slides[1].background = background;
    story.slides[1].elements.push({
      id: "inline-image", type: "image", src: "https://example.com/inline.jpg",
      alt: "Inline image", x: 8, y: 55, width: 84, height: 25, zIndex: 2,
      imagePositionX: 25, imagePositionY: 70,
    });
    const rendered = renderAmpStory(story);
    const result = validator.validateString(rendered, "AMP4STORY");
    assert.equal(result.status, "PASS", result.errors.map((error) => error.message).join("; "));
    if (background.type === "image") {
      assert.match(rendered, /background-image:url\(&quot;https:\/\/example\.com\/background\.jpg&quot;\);background-size:contain;background-position:35% 60%/);
      assert.match(rendered, /role="img" aria-label="A background"/);
      assert.doesNotMatch(rendered, /<amp-img src="https:\/\/example\.com\/background\.jpg"/);
    } else {
      assert.match(rendered, /object-fit:cover;object-position:50% 50%/);
    }
    assert.match(rendered, /object-position:25% 70%/);
  }
});

test("a missing story slug is generated from the title while explicit slugs are preserved", () => {
  assert.equal(storySlugForInput("", "Morning Report: India & More"), "morning-report-india-more");
  assert.equal(storySlugForInput(" Existing-URL ", "A new headline"), "existing-url");
});

test("AMP output preserves font styling and renders circle geometry", () => {
  const story = storyFor("Breaking News");
  story.slides[0].elements[0].fontFamily = "Manrope";
  story.slides[0].elements[0].lineHeight = 1.4;
  story.slides[0].elements[0].letterSpacing = 1.5;
  story.slides[0].elements.push({
    id: "circle",
    type: "shape",
    shape: "circle",
    fill: "#b5122b",
    x: 20,
    y: 60,
    width: 20,
    height: 20,
    zIndex: 2,
  });
  const document = renderAmpStory(story);
  assert.match(document, /font-family:Manrope,/);
  assert.match(document, /font-size:2\.5vh;font-weight:700;line-height:1\.4;letter-spacing:0\.046875em;padding:0\.09375em/);
  assert.match(document, /<amp-story-grid-layer template="fill" style="width:100%;margin-left:0"><div class="story-canvas"/);
  assert.doesNotMatch(document, /aspect-ratio="9:16"/);
  assert.equal((document.match(/<amp-story-grid-layer template="fill" style="width:100%;margin-left:0">/g) ?? []).length, story.slides.length * 2);
  assert.match(document, /class="story-shape circle"[^>]*border-radius:50%/);
});

test("shared story render model scales saved geometry and typography consistently", () => {
  const slide = storyFor("Breaking News").slides[0];
  slide.elements[0].fontSize = 32;
  slide.elements[0].letterSpacing = 1.5;
  slide.elements[0].padding = 3;
  slide.elements.push({
    id: "rounded-image", type: "image", src: "https://example.com/image.jpg",
    x: 10, y: 50, width: 40, height: 30, zIndex: 2, borderRadius: 8,
  });

  const model = resolveStoryRenderModel(slide);
  const heading = model.elements[0];
  const image = model.elements[1];
  assert.deepEqual(heading.bounds, { x: 8, y: 12, width: 84, height: 22 });
  assert.equal(heading.text.canvasFontSize, 48);
  assert.equal(heading.text.ampFontSizeVh, 2.5);
  assert.equal(heading.text.canvasLetterSpacing, 2.25);
  assert.equal(heading.text.ampLetterSpacingEm, 1.5 / 32);
  assert.equal(heading.text.canvasPadding, 4.5);
  assert.equal(heading.text.ampPaddingEm, 3 / 32);
  assert.equal(image.image.canvasBorderRadius, 12);
  assert.equal(image.image.ampBorderRadiusVh, 8 / 1280 * 100);
});

test("shape presets preserve transparent fills and borders across normalized and AMP rendering", async () => {
  const story = storyFor("Shape rendering");
  story.slides[0].elements.push({
    id: "outlined-star",
    type: "shape",
    shape: "star",
    fill: "#b5122b",
    fillOpacity: 0.35,
    borderColor: "#ffffff",
    borderWidth: 4,
    x: 20,
    y: 60,
    width: 30,
    height: 25,
    zIndex: 2,
  });

  const renderedShape = resolveStoryRenderModel(story.slides[0]).elements[1].shape;
  assert.equal(renderedShape.fillOpacity, 0.35);
  assert.equal(renderedShape.canvasBorderWidth, 6);
  assert.equal(renderedShape.clipPath, "polygon(50% 0, 61% 35%, 98% 35%, 68% 57%, 79% 94%, 50% 72%, 21% 94%, 32% 57%, 2% 35%, 39% 35%)");

  const amp = renderAmpStory(story);
  assert.match(amp, /class="story-shape star"/);
  assert.match(amp, /clip-path:polygon\(50% 0, 61% 35%/);
  assert.match(amp, /opacity:0\.35/);
  const validator = await amphtmlValidator.getInstance();
  const result = validator.validateString(amp, "AMP4STORY");
  assert.equal(result.status, "PASS", result.errors.map((error) => error.message).join("; "));
});

test("Fit uses the measured viewport and 25% zoom keeps the 270×480 canvas", () => {
  assert.equal(fitStoryCanvasScale(0, 0), 0);
  assert.equal(fitStoryCanvasScale(216, 384), 0.2);
  assert.equal(STORY_CANVAS_WIDTH * 0.25, 270);
  assert.equal(STORY_CANVAS_HEIGHT * 0.25, 480);
});

test("AMP text wrapping and attribution use story-relative units", async () => {
  const story = storyFor("Breaking News");
  story.slides[0].background.attribution = "Photo credit";
  story.slides[0].elements[0].text = "First line\nSecond line";
  story.slides[0].elements[0].padding = 6;
  story.slides[0].elements.push({
    id: "photo", type: "image", src: "https://example.com/image.jpg", attribution: "Image credit",
    x: 8, y: 60, width: 84, height: 25, zIndex: 2,
  });
  const document = renderAmpStory(story);
  const validator = await amphtmlValidator.getInstance();
  const result = validator.validateString(document, "AMP4STORY");
  assert.equal(result.status, "PASS", result.errors.map((error) => error.message).join("; "));
  assert.match(document, /text-shadow:none/);
  assert.match(document, /white-space:pre-wrap;overflow-wrap:break-word/);
  assert.match(document, /font-size:0\.78125vh/);
  assert.equal((document.match(/class="story-credit"/g) ?? []).length, 2);
  assert.doesNotMatch(document, /First line<br>Second line/);
});

test("editor and AMP build the same Google font stylesheet URL", () => {
  assert.equal(
    storyGoogleFontsUrl(["Newsreader", "Inter"]),
    "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Newsreader:wght@400;500;600;700;800&display=swap",
  );
});

test("template font families load on demand and detect Indian writing systems", () => {
  assert.match(storyGoogleFontsUrl(["DM Sans", "IBM Plex Mono"]), /family=DM\+Sans:wght@400;500;600;700;800/);
  assert.deepEqual(storyFontFamiliesForText("தமிழ் ಕನ್ನಡ"), ["Noto Sans Tamil", "Noto Sans Kannada"]);
});

test("render diagnostics are available only in development previews", async () => {
  const story = storyFor("Breaking News");
  const previousEnvironment = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = "development";
    const debugDocument = renderAmpStory(story, { preview: true, debug: true });
    assert.match(debugDocument, /class="story-debug-bounds"/);
    assert.match(debugDocument, /story-debug-label">Slide cover · 1080×1920/);
    const validator = await amphtmlValidator.getInstance();
    const result = validator.validateString(debugDocument, "AMP4STORY");
    assert.equal(result.status, "PASS", result.errors.map((error) => error.message).join("; "));

    process.env.NODE_ENV = "production";
    assert.doesNotMatch(renderAmpStory(story, { preview: true, debug: true }), /<div class="story-debug-bounds"/);
  } finally {
    if (previousEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment;
  }
});

test("AMP validation errors identify their slide and element", async () => {
  const story = storyFor("Breaking News");
  story.slides[0].elements[0].animation = "not-a-supported-animation";
  const html = renderAmpStory(story, { validationPaths: true });
  const validator = await amphtmlValidator.getInstance();
  const result = validator.validateString(html, "AMP4STORY");
  const errors = formatAmpValidationErrors(
    html,
    result.errors.filter((error) => error.severity === "ERROR"),
  );
  assert.ok(errors.length > 0);
  assert.match(errors[0], /Slide 1 > text layer 1 \(headline\) — Line \d+, column \d+:/);
});

test("AMP renderer includes the selected text backdrop gradient", async () => {
  const story = storyFor("Breaking News");
  story.slides[0].elements[0].backdropGradient = "bottom";
  const document = renderAmpStory(story);
  const validator = await amphtmlValidator.getInstance();
  const result = validator.validateString(document, "AMP4STORY");
  assert.equal(result.status, "PASS", result.errors.map((error) => error.message).join("; "));
  assert.match(document, /background:linear-gradient\(to top,rgba\(0,0,0,\.78\),transparent\)/);
});

test("AMP renderer includes a full-slide backdrop below slide elements", async () => {
  const story = storyFor("Breaking News");
  story.slides[0].backdrop = "bottom";
  const document = renderAmpStory(story);
  const validator = await amphtmlValidator.getInstance();
  const result = validator.validateString(document, "AMP4STORY");
  assert.equal(result.status, "PASS", result.errors.map((error) => error.message).join("; "));
  assert.match(document, /<div class="story-canvas"><div class="story-backdrop" style="background:linear-gradient\(to top,rgba\(0,0,0,\.68\),transparent\)"><\/div><div class="story-text"/);
});

test("AMP renderer uses the configured element animation duration", async () => {
  const story = storyFor("Breaking News");
  story.slides[0].elements[0].animationDuration = 1800;
  const document = renderAmpStory(story);
  const validator = await amphtmlValidator.getInstance();
  const result = validator.validateString(document, "AMP4STORY");
  assert.equal(result.status, "PASS", result.errors.map((error) => error.message).join("; "));
  assert.match(document, /animate-in-duration="1800ms"/);
});

test("Poppins is accepted in story text and loaded in valid AMP output", async () => {
  const story = storyFor("Breaking News");
  story.slides[0].elements[0].fontFamily = "Poppins";
  const document = renderAmpStory(story);
  assert.match(document, /font-family:Poppins/);
  assert.match(document, /fonts\.googleapis\.com\/css2\?family=Poppins/);
  const validator = await amphtmlValidator.getInstance();
  const result = validator.validateString(document, "AMP4STORY");
  assert.equal(result.status, "PASS", result.errors.map((error) => error.message).join("; "));
});

test("AMP renderer escapes untrusted story text and preview is private", () => {
  const story = storyFor("Breaking News");
  story.title = `Headline </script><script>alert("x")`;
  story.slides[0].elements[0].text = story.title;
  const document = renderAmpStory(story, { preview: true });
  assert.doesNotMatch(document, /<script>alert/);
  assert.match(document, /&lt;\/script&gt;&lt;script&gt;/);
  assert.match(document, /<meta name="robots" content="noindex,nofollow">/);
});

test("AMP story auto ads require a valid placement and are omitted in previews", () => {
  const story = storyFor("Breaking News");
  const storyAds = {
    adClient: "ca-pub-1234567890123456",
    adSlot: "1234567890",
  };
  const document = renderAmpStory(story, { storyAds });
  assert.match(document, /<amp-story standalone[^>]*>\s*<amp-story-auto-ads>/);
  assert.match(document, /"type":"adsense","data-ad-client":"ca-pub-1234567890123456","data-ad-slot":"1234567890"/);
  assert.doesNotMatch(
    renderAmpStory(story, { preview: true, storyAds }),
    /amp-story-auto-ads/,
  );
  assert.doesNotMatch(
    renderAmpStory(story, { storyAds: { ...storyAds, adSlot: "invalid" } }),
    /amp-story-auto-ads/,
  );
});
