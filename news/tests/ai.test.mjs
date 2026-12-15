import assert from "node:assert/strict";
import test from "node:test";
import {
  articleToEditorBlocks,
  articleToTipTap,
  callOpenRouter,
  extractArticleText,
  generationFingerprint,
  isFreeTextModel,
  normalizeGenerationOptions,
  recordUsage,
  reserveAiRequest,
  sanitizeGeneratedArticle,
} from "../../server/src/ai.js";

const today = () => new Date().toISOString().slice(0, 10);

// In-memory stand-in for the aiUsage collection — implements just enough of
// findOneAndUpdate/updateOne semantics to exercise the atomic quota paths.
function fakeUsageCollection() {
  const docs = new Map();
  const apply = (target, update) => {
    for (const [key, value] of Object.entries(update.$inc ?? {})) {
      target[key] = (target[key] ?? 0) + value;
    }
    Object.assign(target, update.$set ?? {});
  };
  return {
    docs,
    async findOneAndUpdate(filter, update, options = {}) {
      const id = filter._id;
      const limit = filter.requests?.$lt ?? Infinity;
      let doc = docs.get(id);
      if (!doc) {
        if (!options.upsert) return null;
        doc = { _id: id, requests: 0, ...(update.$setOnInsert ?? {}) };
        docs.set(id, doc);
      } else if (doc.requests >= limit) {
        return null;
      }
      apply(doc, update);
      return doc;
    },
    async updateOne(filter, update, options = {}) {
      if (!docs.has(filter._id)) {
        if (!options.upsert) return { modifiedCount: 0 };
        docs.set(filter._id, { _id: filter._id });
      }
      apply(docs.get(filter._id), update);
      return { modifiedCount: 1 };
    },
  };
}

const okResponse = (payload, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => payload,
});

const ARTICLE_JSON = JSON.stringify({
  headline: "RBI holds repo rate at 6.5 per cent for the eighth straight review",
  dek: "The Monetary Policy Committee kept the benchmark rate unchanged on Friday.",
  lead: "The Reserve Bank of India on Friday kept the repo rate unchanged at 6.5 per cent, citing persistent food inflation risks.",
  body: [{ type: "paragraph", text: "The six-member panel voted unanimously." }],
});

const STORY = {
  title: "RBI keeps repo rate unchanged at 6.5 per cent",
  sourceName: "RBI",
  url: "https://rbi.org.in/press/123",
  desk: "business",
  subsection: "economy",
};

test("free models need zero pricing, text output and the chat endpoint", () => {
  const base = {
    pricing: { prompt: "0", completion: "0" },
    architecture: { output_modalities: ["text"] },
    endpoints: ["/api/v1/chat/completions"],
  };
  assert.equal(isFreeTextModel(base), true);
  assert.equal(
    isFreeTextModel({ ...base, pricing: { prompt: "0.000001", completion: "0" } }),
    false,
  );
  assert.equal(
    isFreeTextModel({ ...base, architecture: { output_modalities: ["image"] } }),
    false,
  );
  // Mixed-output models (e.g. music generators reporting text+audio) don't qualify.
  assert.equal(
    isFreeTextModel({ ...base, architecture: { output_modalities: ["text", "audio"] } }),
    false,
  );
  assert.equal(isFreeTextModel({ ...base, endpoints: [] }), false);
  assert.equal(isFreeTextModel({ ...base, pricing: {} }), false);
});

test("generation options normalize to the allowed sets", () => {
  assert.deepEqual(normalizeGenerationOptions({}), {
    format: "news-report",
    length: "standard",
    tone: "neutral",
    seo: true,
    tags: true,
    image: true,
    keyTakeaways: true,
  });
  assert.deepEqual(
    normalizeGenerationOptions({ format: "nope", length: "huge", tone: "wild", seo: false }),
    {
      format: "news-report",
      length: "standard",
      tone: "neutral",
      seo: false,
      tags: true,
      image: true,
      keyTakeaways: true,
    },
  );
  assert.equal(normalizeGenerationOptions({ format: "deep-dive" }).format, "deep-dive");
});

test("generation fingerprints dedupe identical story+option+model requests", () => {
  const options = normalizeGenerationOptions({});
  const a = generationFingerprint("507f1f77bcf86cd799439011", options, "openrouter/free");
  const b = generationFingerprint("507f1f77bcf86cd799439011", options, "openrouter/free");
  const c = generationFingerprint(
    "507f1f77bcf86cd799439011",
    { ...options, tone: "analytical" },
    "openrouter/free",
  );
  const d = generationFingerprint("507f1f77bcf86cd799439011", options, "other/model");
  const withOneSource = generationFingerprint(
    "507f1f77bcf86cd799439011",
    options,
    "openrouter/free",
    ["507f1f77bcf86cd799439012"],
  );
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.notEqual(a, d);
  assert.notEqual(a, withOneSource);
});

test("daily quota counts every request and refuses over-limit calls", async (t) => {
  process.env.AI_DAILY_GENERATION_LIMIT = "2";
  t.after(() => delete process.env.AI_DAILY_GENERATION_LIMIT);
  const usage = fakeUsageCollection();
  await reserveAiRequest(usage, "2099-01-01");
  await reserveAiRequest(usage, "2099-01-01");
  assert.equal(usage.docs.get("2099-01-01").requests, 2);
  await assert.rejects(
    () => reserveAiRequest(usage, "2099-01-01"),
    /daily free AI generation limit/i,
  );
  assert.equal(usage.docs.get("2099-01-01").requests, 2);
});

test("recordUsage tallies the generation outcome and tokens once", async () => {
  const usage = fakeUsageCollection();
  await recordUsage(
    "success",
    { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
    usage,
    "2099-01-02",
  );
  await recordUsage("failure", {}, usage, "2099-01-02");
  const doc = usage.docs.get("2099-01-02");
  assert.equal(doc.successful, 1);
  assert.equal(doc.failed, 1);
  assert.equal(doc.totalTokens, 15);
});

test("callOpenRouter parses the article JSON and charges one request", async (t) => {
  process.env.AI_DAILY_GENERATION_LIMIT = "5";
  t.after(() => delete process.env.AI_DAILY_GENERATION_LIMIT);
  const usage = fakeUsageCollection();
  const seen = [];
  const result = await callOpenRouter({
    model: "vendor/free-model",
    prompt: { system: "system", user: "user" },
    options: normalizeGenerationOptions({}),
    apiKey: "sk-or-test",
    usageCollection: usage,
    fetchImpl: async (url, init) => {
      seen.push({ url, init });
      return okResponse({
        choices: [{ message: { content: ARTICLE_JSON } }],
        usage: { prompt_tokens: 12, completion_tokens: 30, total_tokens: 42 },
      });
    },
  });
  assert.equal(result.article.headline.startsWith("RBI holds"), true);
  assert.equal(result.usage.total, 42);
  assert.equal(result.attempts, 1);
  assert.equal(seen.length, 1);
  assert.equal(JSON.parse(seen[0].init.body).model, "vendor/free-model");
  assert.equal(seen[0].init.headers.authorization, "Bearer sk-or-test");
  assert.equal(usage.docs.get(today()).requests, 1);
});

test("array-form message content is flattened before parsing", async (t) => {
  process.env.AI_DAILY_GENERATION_LIMIT = "5";
  t.after(() => delete process.env.AI_DAILY_GENERATION_LIMIT);
  const result = await callOpenRouter({
    model: "vendor/free-model",
    prompt: { system: "s", user: "u" },
    options: normalizeGenerationOptions({}),
    apiKey: "sk-or-test",
    usageCollection: fakeUsageCollection(),
    fetchImpl: async () =>
      okResponse({
        choices: [{ message: { content: [{ type: "text", text: ARTICLE_JSON }] } }],
        usage: {},
      }),
  });
  assert.equal(result.article.headline.startsWith("RBI holds"), true);
});

test("malformed article JSON gets one repair attempt", async (t) => {
  process.env.AI_DAILY_GENERATION_LIMIT = "5";
  t.after(() => delete process.env.AI_DAILY_GENERATION_LIMIT);
  const usage = fakeUsageCollection();
  const seen = [];
  const result = await callOpenRouter({
    model: "vendor/free-model",
    prompt: { system: "system", user: "user" },
    options: normalizeGenerationOptions({}),
    apiKey: "sk-or-test",
    usageCollection: usage,
    fetchImpl: async (_url, init) => {
      seen.push(JSON.parse(init.body));
      return okResponse({
        choices: [
          {
            message: {
              content: seen.length === 1 ? '{"body":[{"text":"unfinished"} {"text":"item"}]}' : ARTICLE_JSON,
            },
          },
        ],
        usage: {},
      });
    },
  });
  assert.equal(result.article.headline.startsWith("RBI holds"), true);
  assert.equal(result.attempts, 2);
  assert.equal(seen.length, 2);
  assert.equal(seen[1].messages[2].content.includes("unfinished"), true);
  assert.match(seen[1].messages[3].content, /not valid JSON/i);
  assert.equal(usage.docs.get(today()).requests, 2);
});

test("a retryable provider error consumes a second quota slot", async (t) => {
  process.env.AI_DAILY_GENERATION_LIMIT = "5";
  t.after(() => delete process.env.AI_DAILY_GENERATION_LIMIT);
  const usage = fakeUsageCollection();
  let calls = 0;
  const result = await callOpenRouter({
    model: "vendor/free-model",
    prompt: { system: "s", user: "u" },
    options: normalizeGenerationOptions({}),
    apiKey: "sk-or-test",
    usageCollection: usage,
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) return okResponse({ error: { message: "rate limited" } }, 429);
      return okResponse({ choices: [{ message: { content: ARTICLE_JSON } }], usage: {} });
    },
  });
  assert.equal(result.attempts, 2);
  assert.equal(calls, 2);
  assert.equal(usage.docs.get(today()).requests, 2);
});

test("non-retryable provider errors fail after a single attempt", async (t) => {
  process.env.AI_DAILY_GENERATION_LIMIT = "5";
  t.after(() => delete process.env.AI_DAILY_GENERATION_LIMIT);
  let calls = 0;
  await assert.rejects(
    () =>
      callOpenRouter({
        model: "vendor/free-model",
        prompt: { system: "s", user: "u" },
        options: normalizeGenerationOptions({}),
        apiKey: "sk-or-test",
        usageCollection: fakeUsageCollection(),
        fetchImpl: async () => {
          calls += 1;
          return okResponse({ error: { message: "bad request" } }, 400);
        },
      }),
    /bad request/i,
  );
  assert.equal(calls, 1);
});

test("exhausted quota rejects before any provider call", async (t) => {
  process.env.AI_DAILY_GENERATION_LIMIT = "1";
  t.after(() => delete process.env.AI_DAILY_GENERATION_LIMIT);
  const usage = fakeUsageCollection();
  usage.docs.set(today(), { _id: today(), requests: 1 });
  let calls = 0;
  await assert.rejects(
    () =>
      callOpenRouter({
        model: "vendor/free-model",
        prompt: { system: "s", user: "u" },
        options: normalizeGenerationOptions({}),
        apiKey: "sk-or-test",
        usageCollection: usage,
        fetchImpl: async () => {
          calls += 1;
          return okResponse({});
        },
      }),
    /daily free AI generation limit/i,
  );
  assert.equal(calls, 0);
});

test("malformed provider output fails without a retry", async (t) => {
  process.env.AI_DAILY_GENERATION_LIMIT = "5";
  t.after(() => delete process.env.AI_DAILY_GENERATION_LIMIT);
  let calls = 0;
  await assert.rejects(
    () =>
      callOpenRouter({
        model: "vendor/free-model",
        prompt: { system: "s", user: "u" },
        options: normalizeGenerationOptions({}),
        apiKey: "sk-or-test",
        usageCollection: fakeUsageCollection(),
        fetchImpl: async () => {
          calls += 1;
          return okResponse({ choices: [{ message: { content: "no json here" } }] });
        },
      }),
    /non-JSON/i,
  );
  assert.equal(calls, 1);
});

test("source pages reduce to bounded article text without scripts", () => {
  const { body, chars } = extractArticleText(`
    <html><head><title>Story</title><script>evil()</script></head>
    <body><article>
      <p>The cabinet approved the proposal on Monday after weeks of discussion.</p>
      <script>alert(1)</script>
      <p>Short.</p>
    </article></body></html>`);
  assert.match(body, /cabinet approved/);
  assert.equal(body.includes("evil"), false);
  assert.equal(body.includes("alert(1)"), false);
  assert.equal(body.includes("Short."), false);
  assert.ok(chars > 40);
});

test("editor blocks emit sanitized HTML with source links", () => {
  const blocks = articleToEditorBlocks({
    body: [
      { type: "paragraph", text: "Rate <held> & **steady**." },
      { type: "subheading", text: "Details" },
      { type: "quote", text: "A quote" },
      { type: "list", items: ["One", "Two"] },
    ],
    sources: [{ label: "RBI", url: "https://rbi.org.in/x" }],
  });
  assert.equal(blocks[0], "<p>Rate &lt;held&gt; &amp; <strong>steady</strong>.</p>");
  assert.equal(blocks[1], "<h3>Details</h3>");
  assert.match(blocks[2], /^<blockquote>/);
  assert.equal(blocks[3], "<ul><li>One</li><li>Two</li></ul>");
  assert.match(blocks.at(-1), /href="https:\/\/rbi\.org\.in\/x"/);
});

test("TipTap output produces a doc with headings, lists, bold and link marks", () => {
  const doc = articleToTipTap({
    body: [
      { type: "heading", text: "Backdrop" },
      { type: "paragraph", text: "The **RBI** panel voted." },
      { type: "list", items: ["One", "Two"] },
    ],
    sources: [{ label: "RBI", url: "https://rbi.org.in/x" }],
  });
  assert.equal(doc.type, "doc");
  assert.equal(doc.content[0].type, "heading");
  assert.equal(doc.content[0].attrs.level, 2);
  const bold = doc.content[1].content.find((node) => node.marks?.some((m) => m.type === "bold"));
  assert.equal(bold.text, "RBI");
  assert.equal(doc.content[2].type, "bulletList");
  const link = doc.content
    .at(-1)
    .content.find((node) => node.marks?.some((m) => m.type === "link"));
  assert.equal(link.marks[0].attrs.href, "https://rbi.org.in/x");
});

test("sanitizeGeneratedArticle builds an editor-ready draft", async () => {
  const options = normalizeGenerationOptions({ format: "news-report" });
  const draft = await sanitizeGeneratedArticle(
    {
      headline: "RBI holds repo rate at 6.5 per cent for eighth straight review",
      dek: "The Monetary Policy Committee kept the benchmark rate unchanged on Friday.",
      lead: "The Reserve Bank of India on Friday kept the repo rate unchanged at 6.5 per cent, citing persistent food inflation risks.",
      body: [
        { type: "paragraph", text: "The **six-member** panel voted unanimously." },
        { type: "heading", text: "What the RBI said" },
        { type: "list", items: ["Inflation projection retained at 4.5 per cent"] },
      ],
      seoTitle: "RBI holds repo rate",
      seoDescription: "RBI keeps the repo rate at 6.5 per cent.",
      tags: ["RBI", "repo rate"],
      slug: "rbi-holds-repo-rate",
      dateline: "Mumbai",
      warnings: ["Verify the inflation projection."],
      keyTakeaways: ["Repo rate stays at 6.5 per cent"],
      sources: [{ label: "RBI press release", url: "https://rbi.org.in/press/123" }],
    },
    { story: STORY, options },
  );
  assert.equal(draft.articleType, "news");
  assert.equal(draft.city, "Mumbai");
  assert.equal(draft.section, "business");
  assert.equal(draft.subsection, "economy");
  assert.ok(draft.bodyHtml.some((block) => block.startsWith("<h2>")));
  assert.ok(draft.bodyHtml.some((block) => block.includes("<strong>six-member</strong>")));
  // Non-deep-dive formats fold key takeaways into the body.
  assert.ok(draft.bodyHtml.some((block) => block.includes("Key takeaways")));
  assert.equal(draft.sources[0].url, STORY.url);
  assert.equal(draft.tiptap.type, "doc");
  assert.ok(draft.warnings.includes("Verify the inflation projection."));
});

test("AI source references are limited to the selected source material", async () => {
  const options = normalizeGenerationOptions({ format: "news-report" });
  const selected = {
    ...STORY,
    sourceName: "Independent Desk",
    title: "Independent report on the policy decision",
    url: "https://desk.example.in/policy",
  };
  const draft = await sanitizeGeneratedArticle(
    {
      headline: "RBI holds repo rate at 6.5 per cent for eighth straight review",
      dek: "The Monetary Policy Committee kept the benchmark rate unchanged on Friday.",
      lead: "The Reserve Bank of India on Friday kept the repo rate unchanged at 6.5 per cent, citing persistent food inflation risks.",
      body: [{ type: "paragraph", text: "The panel voted unanimously." }],
      sources: [{ label: "Unselected report", url: "https://invented.example.com/source" }],
    },
    { story: STORY, options, sourceStories: [STORY, selected] },
  );
  assert.deepEqual(
    draft.sources.map((source) => source.url),
    [STORY.url, selected.url],
  );
});

test("incomplete AI output is rejected as a failed generation", async () => {
  const options = normalizeGenerationOptions({});
  await assert.rejects(
    () => sanitizeGeneratedArticle({ headline: "short" }, { story: STORY, options }),
    /complete structured article/i,
  );
});
