import assert from "node:assert/strict";
import test from "node:test";
import amphtmlValidator from "amphtml-validator";
import {
  STORY_TEMPLATES,
  renderAmpStory,
  safeStoryUrl,
  templateSlideHeadings,
} from "../src/lib/webStoryAmp.ts";
import { canPublishWebStory } from "../src/lib/webStoryPermissions.ts";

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

test("story media URL policy rejects script and external HTTP schemes", () => {
  assert.equal(safeStoryUrl("javascript:alert(1)"), undefined);
  assert.equal(safeStoryUrl("http://example.com/image.jpg"), undefined);
  assert.equal(safeStoryUrl("//evil.example/image.jpg"), undefined);
  assert.equal(safeStoryUrl("https://example.com/image.jpg"), "https://example.com/image.jpg");
  assert.equal(safeStoryUrl("/media/image.jpg"), "/media/image.jpg");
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
    { type: "image", src: "https://example.com/background.jpg", alt: "A background" },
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
    const result = validator.validateString(renderAmpStory(story), "AMP4STORY");
    assert.equal(result.status, "PASS", result.errors.map((error) => error.message).join("; "));
    assert.match(renderAmpStory(story), /object-position:25% 70%/);
  }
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
  assert.match(document, /<div class="story-backdrop" style="background:linear-gradient\(to top,rgba\(0,0,0,\.68\),transparent\)"><\/div><div class="story-text"/);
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
